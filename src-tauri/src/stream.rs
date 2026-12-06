use std::collections::HashMap;
use std::process::{ExitStatus, Stdio};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use regex::Regex;
use serde::Serialize;
use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};
use tokio::process::Command;
use tokio::sync::Notify;
use tokio::task::JoinHandle;
use tokio::time::timeout;

use crate::lock;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const KILL_TIMEOUT: Duration = Duration::from_secs(5);
const OUTPUT_GRACE: Duration = Duration::from_millis(500);

const SECRET_WORDS: &str = "header|token|auth|cookie|password|secret|query-param|api-?key";
static SECRET_PARAM: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        r"(?i)^--?[A-Za-z0-9_-]*(?:{SECRET_WORDS})[A-Za-z0-9_-]*$"
    ))
    .unwrap()
});
static SECRET_VALUE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"(?i)(^|=)([^=]*(?:{SECRET_WORDS})[^=]*=)(?s:.*)")).unwrap()
});
static USER_INFO: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"//[^/@\s]*@").unwrap());
static URL_QUERY: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)((?-u:\b)https?://[^?\s]*)\?\S*").unwrap());

pub fn redact(args: &[String]) -> Vec<String> {
    args.iter()
        .enumerate()
        .map(|(index, arg)| {
            if index > 0 && SECRET_PARAM.is_match(&args[index - 1]) {
                return "<redacted>".to_owned();
            }
            let arg = SECRET_VALUE.replace(arg, "${1}${2}<redacted>");
            let arg = USER_INFO.replace_all(&arg, "//***@");
            URL_QUERY.replace_all(&arg, "${1}?<redacted>").into_owned()
        })
        .collect()
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Event {
    Output {
        id: u32,
        stream: &'static str,
        line: String,
    },
    Exit {
        id: u32,
        code: Option<i32>,
        signal: Option<i32>,
    },
}

pub type Sink = Arc<dyn Fn(Event) + Send + Sync>;

struct Running {
    pid: Option<u32>,
    kill: Arc<Notify>,
}

#[derive(Clone, Default)]
pub struct Streams(Arc<Mutex<HashMap<u32, Running>>>);

impl Streams {
    pub fn launch(&self, id: u32, exec: &str, args: &[String], sink: Sink) -> Result<(), String> {
        let mut running = lock(&self.0);
        if running.contains_key(&id) {
            return Err(format!("stream {id} is already running"));
        }
        log::info!("Launching stream {id}: {exec} {:?}", redact(args));
        let mut command = Command::new(exec);
        command
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        command.creation_flags(CREATE_NO_WINDOW);
        let mut child = command
            .spawn()
            .map_err(|e| format!("cannot launch {exec}: {e}"))?;
        let kill = Arc::new(Notify::new());
        running.insert(
            id,
            Running {
                pid: child.id(),
                kill: Arc::clone(&kill),
            },
        );
        drop(running);

        let mut stdout = forward(id, "stdout", child.stdout.take(), Arc::clone(&sink));
        let mut stderr = forward(id, "stderr", child.stderr.take(), Arc::clone(&sink));
        let streams = self.clone();
        tokio::spawn(async move {
            let status = tokio::select! {
                status = child.wait() => status,
                () = kill.notified() => {
                    if let Some(pid) = child.id() {
                        terminate(pid);
                    }
                    match timeout(KILL_TIMEOUT, child.wait()).await {
                        Ok(status) => status,
                        Err(_) => {
                            let _ = child.start_kill();
                            child.wait().await
                        }
                    }
                }
            };
            lock(&streams.0).remove(&id);
            // A player started by streamlink can keep the pipes open after streamlink exits.
            let _ = timeout(OUTPUT_GRACE, async {
                let _ = (&mut stdout).await;
                let _ = (&mut stderr).await;
            })
            .await;
            stdout.abort();
            stderr.abort();
            let (code, signal) = match status {
                Ok(status) => (status.code(), exit_signal(status)),
                Err(e) => {
                    log::error!("Cannot wait for stream {id}: {e}");
                    (None, None)
                }
            };
            log::info!("Stream {id} exited: code {code:?}, signal {signal:?}");
            sink(Event::Exit { id, code, signal });
        });
        Ok(())
    }

    pub fn kill(&self, id: u32) -> Result<(), String> {
        let running = lock(&self.0);
        let stream = running
            .get(&id)
            .ok_or_else(|| format!("stream {id} is not running"))?;
        stream.kill.notify_one();
        Ok(())
    }

    pub fn kill_all(&self) {
        for stream in lock(&self.0).values() {
            if let Some(pid) = stream.pid {
                terminate(pid);
            }
        }
    }
}

fn forward<R>(id: u32, stream: &'static str, pipe: Option<R>, sink: Sink) -> JoinHandle<()>
where
    R: AsyncRead + Unpin + Send + 'static,
{
    tokio::spawn(async move {
        let Some(pipe) = pipe else { return };
        let mut lines = BufReader::new(pipe).split(b'\n');
        while let Ok(Some(line)) = lines.next_segment().await {
            let line = String::from_utf8_lossy(&line);
            let line = line.strip_suffix('\r').unwrap_or(&line).to_owned();
            sink(Event::Output { id, stream, line });
        }
    })
}

#[cfg(unix)]
fn terminate(pid: u32) {
    if let Ok(pid) = libc::pid_t::try_from(pid) {
        // SAFETY: kill(2) takes no pointers, and pid belongs to a child that was not reaped yet.
        unsafe { libc::kill(pid, libc::SIGTERM) };
    }
}

#[cfg(windows)]
fn terminate(pid: u32) {
    use std::os::windows::process::CommandExt;
    let _ = std::process::Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

#[cfg(unix)]
fn exit_signal(status: ExitStatus) -> Option<i32> {
    std::os::unix::process::ExitStatusExt::signal(&status)
}

#[cfg(not(unix))]
fn exit_signal(_: ExitStatus) -> Option<i32> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::sync::mpsc;

    const FAKE: &str = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/fixtures/fake-streamlink"
    );

    fn recorder() -> (Sink, mpsc::UnboundedReceiver<Event>) {
        let (tx, rx) = mpsc::unbounded_channel();
        (
            Arc::new(move |event| {
                let _ = tx.send(event);
            }),
            rx,
        )
    }

    async fn until_exit(rx: &mut mpsc::UnboundedReceiver<Event>) -> Vec<Event> {
        let mut events = Vec::new();
        timeout(Duration::from_secs(3), async {
            while let Some(event) = rx.recv().await {
                let exit = matches!(event, Event::Exit { .. });
                events.push(event);
                if exit {
                    break;
                }
            }
        })
        .await
        .expect("no exit event");
        events
    }

    fn lines(events: &[Event], name: &str) -> Vec<String> {
        events
            .iter()
            .filter_map(|event| match event {
                Event::Output { stream, line, .. } if *stream == name => Some(line.clone()),
                _ => None,
            })
            .collect()
    }

    #[tokio::test]
    async fn streams_output_lines_in_order_and_the_exit_code() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        streams
            .launch(1, FAKE, &["3".into()], sink.clone())
            .unwrap();
        assert_eq!(
            streams.launch(1, FAKE, &["0".into()], sink),
            Err("stream 1 is already running".into())
        );
        let events = until_exit(&mut rx).await;
        assert_eq!(
            lines(&events, "stdout"),
            [
                "[cli][info] Found matching plugin twitch for URL twitch.tv/foo",
                "[cli][info] Starting player: mpv",
                "partial"
            ]
        );
        assert_eq!(lines(&events, "stderr"), ["error: first", "error: second"]);
        assert_eq!(
            events.last(),
            Some(&Event::Exit {
                id: 1,
                code: Some(3),
                signal: None
            })
        );
        assert_eq!(streams.kill(1), Err("stream 1 is not running".into()));
    }

    #[tokio::test]
    async fn kill_terminates_the_child_and_reports_the_signal() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        streams.launch(2, FAKE, &["sleep".into()], sink).unwrap();
        streams.kill(2).unwrap();
        let events = until_exit(&mut rx).await;
        assert_eq!(
            events.last(),
            Some(&Event::Exit {
                id: 2,
                code: None,
                signal: Some(libc::SIGTERM)
            })
        );
    }

    #[tokio::test]
    async fn the_exit_event_does_not_wait_for_pipes_a_grandchild_holds() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        streams.launch(3, FAKE, &["orphan".into()], sink).unwrap();
        assert_eq!(
            until_exit(&mut rx).await,
            [
                Event::Output {
                    id: 3,
                    stream: "stdout",
                    line: "started".into()
                },
                Event::Exit {
                    id: 3,
                    code: Some(0),
                    signal: None
                }
            ]
        );
    }

    #[test]
    fn redacts_secrets_like_the_nwjs_version() {
        let args = [
            "--twitch-api-header",
            "Authorization=OAuth secret1",
            "--twitch-api-header=Authorization=OAuth secret2",
            "--http-cookie",
            "secret3",
            "--twitch-low-latency",
            "--webbrowser-headless",
            "true",
            "--http-query-param",
            "oauth_token=secret4",
            "--http-query-param=client_token=secret5",
            "--http-proxy",
            "http://user:secret6@host:8080",
            "--http-proxy=socks5h://secret7@host",
            "--twitch-proxy-playlist=https://host/live?key=secret8",
            "https://www.twitch.tv/foo?secret9",
            "twitch.tv/foo",
            "--http-query-param",
            "sig=secret11",
            "--http-query-param=sig=secret12",
            "--api-key=secret13",
            "--player-passthrough=hls",
        ]
        .map(String::from);
        assert_eq!(
            redact(&args),
            [
                "--twitch-api-header",
                "<redacted>",
                "--twitch-api-header=<redacted>",
                "--http-cookie",
                "<redacted>",
                "--twitch-low-latency",
                "--webbrowser-headless",
                "true",
                "--http-query-param",
                "<redacted>",
                "--http-query-param=<redacted>",
                "--http-proxy",
                "http://***@host:8080",
                "--http-proxy=socks5h://***@host",
                "--twitch-proxy-playlist=https://host/live?<redacted>",
                "https://www.twitch.tv/foo?<redacted>",
                "twitch.tv/foo",
                "--http-query-param",
                "<redacted>",
                "--http-query-param=<redacted>",
                "--api-key=<redacted>",
                "--player-passthrough=hls",
            ]
        );
        let line = "token ".repeat(1000);
        assert_eq!(
            redact(&[line.clone(), "a=b token=secret".into()]),
            [line, "a=b token=<redacted>".into()]
        );
        assert_eq!(
            redact(&["GET https://host/playlist.m3u8?sig=secret&token=secret".into()]),
            ["GET https://host/playlist.m3u8?<redacted>"]
        );
    }
}
