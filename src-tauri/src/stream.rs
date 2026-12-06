use std::collections::HashMap;
use std::path::Path;
use std::process::{ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};

use regex::Regex;
use serde::Serialize;
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::process::{Child, Command};
use tokio::sync::{Notify, mpsc};
use tokio::task::JoinHandle;
use tokio::time::{sleep_until, timeout};

use crate::lock;

#[cfg(windows)]
pub(crate) const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const KILL_TIMEOUT: Duration = Duration::from_secs(5);
const SHUTDOWN_TIMEOUT: Duration = Duration::from_secs(3);
const OUTPUT_GRACE: Duration = Duration::from_secs(1);
const MAX_LINE: usize = 4096;
const MAX_LINES_PER_SECOND: u32 = 100;
const SIGINT: i32 = 2;
const SIGTERM: i32 = 15;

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
static LOG_PREFIX: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\[[^\]]+]\[[^\]]+]\s+").unwrap());
static PLAYER_STARTED: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^Starting player: \S+").unwrap());
static ERRORS: LazyLock<[(ErrorKind, Regex); 5]> = LazyLock::new(|| {
    [
        (ErrorKind::Player, r"^error: Failed to start player: "),
        (
            ErrorKind::Player,
            r"^error: The default player \(.+\) does not seem to be installed\.",
        ),
        (ErrorKind::UnableToOpen, r"^error: Unable to open URL: "),
        (
            ErrorKind::NoStreamsFound,
            r"^error: No streams found on this URL: ",
        ),
        (
            ErrorKind::Timeout,
            r"^error: Error when reading from stream: Read timeout, exiting$",
        ),
    ]
    .map(|(kind, regex)| (kind, Regex::new(regex).unwrap()))
});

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

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ErrorKind {
    Player,
    UnableToOpen,
    NoStreamsFound,
    Timeout,
    Output,
    ExitCode,
    ExitSignal,
}

pub fn parse_error(line: &str) -> Option<ErrorKind> {
    ERRORS
        .iter()
        .find(|(_, regex)| regex.is_match(line))
        .map(|(kind, _)| *kind)
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct StreamError {
    pub kind: ErrorKind,
    pub message: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Event {
    Output {
        id: u32,
        stream: &'static str,
        line: String,
        started: bool,
    },
    Exit {
        id: u32,
        code: Option<i32>,
        signal: Option<i32>,
        error: Option<StreamError>,
    },
}

pub type Sink = Arc<dyn Fn(Event) + Send + Sync>;

enum Slot {
    Reserved {
        aborted: bool,
    },
    Running {
        group: Option<Group>,
        kill: Arc<Notify>,
        alive: Arc<AtomicBool>,
    },
}

#[derive(Clone, Default)]
pub struct Streams(Arc<Mutex<HashMap<u32, Slot>>>);

impl Streams {
    pub fn reserve(&self, id: u32) -> Result<(), String> {
        let mut slots = lock(&self.0);
        if slots.contains_key(&id) {
            return Err(format!("stream {id} is already running"));
        }
        slots.insert(id, Slot::Reserved { aborted: false });
        Ok(())
    }

    pub fn unreserve(&self, id: u32) {
        let mut slots = lock(&self.0);
        if matches!(slots.get(&id), Some(Slot::Reserved { .. })) {
            slots.remove(&id);
        }
    }

    pub fn launch(
        &self,
        id: u32,
        exec: &Path,
        args: &[String],
        env: &[(String, String)],
        sink: Sink,
    ) -> Result<(), String> {
        let mut slots = lock(&self.0);
        match slots.get(&id) {
            Some(Slot::Running { .. }) => return Err(format!("stream {id} is already running")),
            Some(Slot::Reserved { aborted: true }) => {
                drop(slots);
                log::info!("Stream {id} was killed before it started");
                sink(Event::Exit {
                    id,
                    code: None,
                    signal: None,
                    error: None,
                });
                lock(&self.0).remove(&id);
                return Ok(());
            }
            _ => {}
        }
        log::info!(
            "Launching stream {id}: {} {:?}",
            exec.display(),
            redact(args)
        );
        let mut command = Command::new(exec);
        command
            .args(args)
            .envs(env.iter().map(|(k, v)| (k, v)))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(unix)]
        command.process_group(0);
        #[cfg(windows)]
        command.creation_flags(CREATE_NO_WINDOW);
        let mut child = command.spawn().map_err(|e| {
            slots.remove(&id);
            format!("cannot launch {}: {e}", exec.display())
        })?;
        let group = Group::new(&child);
        let kill = Arc::new(Notify::new());
        let alive = Arc::new(AtomicBool::new(true));
        slots.insert(
            id,
            Slot::Running {
                group: group.clone(),
                kill: Arc::clone(&kill),
                alive: Arc::clone(&alive),
            },
        );
        drop(slots);

        let (tx, rx) = mpsc::channel(64);
        let pipes = [
            forward("stdout", child.stdout.take(), tx.clone()),
            forward("stderr", child.stderr.take(), tx),
        ];
        let run = Run {
            id,
            sink,
            started: false,
            error: None,
            window: (Instant::now(), 0),
        };
        tokio::spawn(run.supervise(child, group, kill, alive, rx, pipes, self.clone()));
        Ok(())
    }

    pub fn kill(&self, id: u32) -> Result<(), String> {
        match lock(&self.0).get_mut(&id) {
            Some(Slot::Reserved { aborted }) => *aborted = true,
            Some(Slot::Running { kill, .. }) => kill.notify_one(),
            None => return Err(format!("stream {id} is not running")),
        }
        Ok(())
    }

    pub fn shutdown(&self) {
        let live =
            |group: &Group, alive: &AtomicBool| alive.load(Ordering::Acquire) || group.alive();
        let groups: Vec<(Group, Arc<AtomicBool>)> = lock(&self.0)
            .values()
            .filter_map(|slot| match slot {
                Slot::Running {
                    group: Some(group),
                    alive,
                    ..
                } if live(group, alive) => Some((group.clone(), Arc::clone(alive))),
                _ => None,
            })
            .collect();
        for (group, _) in &groups {
            group.signal(false);
        }
        let deadline = Instant::now() + SHUTDOWN_TIMEOUT;
        let running = || groups.iter().filter(|(group, alive)| live(group, alive));
        while running().next().is_some() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        for (group, _) in running() {
            group.signal(true);
        }
    }
}

struct Run {
    id: u32,
    sink: Sink,
    started: bool,
    error: Option<StreamError>,
    window: (Instant, u32),
}

enum Kill {
    No,
    Requested(tokio::time::Instant),
    Forced,
}

impl Run {
    #[allow(clippy::too_many_arguments)]
    async fn supervise(
        mut self,
        mut child: Child,
        group: Option<Group>,
        notify: Arc<Notify>,
        alive: Arc<AtomicBool>,
        mut rx: mpsc::Receiver<(&'static str, String)>,
        pipes: [JoinHandle<()>; 2],
        streams: Streams,
    ) {
        let terminate = |child: &mut Child| {
            match &group {
                Some(group) => group.signal(false),
                None => {
                    let _ = child.start_kill();
                }
            }
            Kill::Requested(tokio::time::Instant::now() + KILL_TIMEOUT)
        };
        let mut kill = Kill::No;
        let mut killed = false;
        let mut open = true;
        let status = loop {
            let deadline = match kill {
                Kill::Requested(deadline) => Some(deadline),
                _ => None,
            };
            tokio::select! {
                status = child.wait() => break status,
                () = notify.notified(), if matches!(kill, Kill::No) => {
                    killed = true;
                    kill = terminate(&mut child);
                }
                () = sleep_until(deadline.unwrap_or_else(tokio::time::Instant::now)), if deadline.is_some() => {
                    if let Some(group) = &group {
                        group.signal(true);
                    }
                    let _ = child.start_kill();
                    kill = Kill::Forced;
                }
                output = rx.recv(), if open => match output {
                    Some((pipe, line)) => {
                        if self.line(pipe, &line) && matches!(kill, Kill::No) {
                            kill = terminate(&mut child);
                        }
                    }
                    None => open = false,
                },
            }
        };
        alive.store(false, Ordering::Release);
        if let (Kill::Requested(deadline), Some(group)) = (kill, &group) {
            while group.alive() && tokio::time::Instant::now() < deadline {
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            if group.alive() {
                group.signal(true);
            }
        }
        if let Some(group) = &group {
            group.release();
        }
        let _ = timeout(OUTPUT_GRACE, async {
            while let Some((pipe, line)) = rx.recv().await {
                self.line(pipe, &line);
            }
        })
        .await;
        for pipe in pipes {
            pipe.abort();
        }
        let (code, signal) = match status {
            Ok(status) => (status.code(), exit_signal(status)),
            Err(e) => {
                log::error!("Cannot wait for stream {}: {e}", self.id);
                (None, None)
            }
        };
        let error = self
            .error
            .take()
            .or_else(|| exit_error(code, signal, killed));
        log::info!(
            "Stream {} exited: code {code:?}, signal {signal:?}, error {error:?}",
            self.id
        );
        (self.sink)(Event::Exit {
            id: self.id,
            code,
            signal,
            error,
        });
        lock(&streams.0).remove(&self.id);
    }

    fn line(&mut self, pipe: &'static str, line: &str) -> bool {
        let line = LOG_PREFIX.replace(line, "");
        let parsed = parse_error(&line);
        let now = Instant::now();
        if now.duration_since(self.window.0) >= Duration::from_secs(1) {
            self.window = (now, 0);
        }
        self.window.1 += 1;
        let open = self.window.1 <= MAX_LINES_PER_SECOND;
        if pipe == "stderr" && parsed.is_none() && self.started {
            if open {
                log::debug!("Player output: {}", redact(&[line.into_owned()])[0]);
            }
            return false;
        }
        let kind = parsed.or((pipe == "stderr").then_some(ErrorKind::Output));
        let started = kind.is_none() && !self.started && PLAYER_STARTED.is_match(&line);
        self.started |= started;
        if (kind.is_some() && self.error.is_none()) || started || open {
            (self.sink)(Event::Output {
                id: self.id,
                stream: if kind.is_some() { "stderr" } else { "stdout" },
                line: line.clone().into_owned(),
                started,
            });
        }
        match kind {
            Some(kind) if self.error.is_none() => {
                self.error = Some(StreamError {
                    kind,
                    message: line.into_owned(),
                });
                true
            }
            _ => false,
        }
    }
}

fn exit_error(code: Option<i32>, signal: Option<i32>, killed: bool) -> Option<StreamError> {
    if killed || matches!(code, Some(0 | 130)) || matches!(signal, Some(SIGTERM | SIGINT)) {
        return None;
    }
    Some(match signal {
        Some(signal) => StreamError {
            kind: ErrorKind::ExitSignal,
            message: format!("Process exited with signal {signal}"),
        },
        None => StreamError {
            kind: ErrorKind::ExitCode,
            message: format!(
                "Process exited with code {}",
                code.map_or_else(|| "null".into(), |c| c.to_string())
            ),
        },
    })
}

#[derive(Default)]
struct Lines {
    buffer: Vec<u8>,
    cr: bool,
}

impl Lines {
    fn push(&mut self, data: &[u8], out: &mut Vec<String>) {
        for &byte in data {
            match byte {
                b'\n' if self.cr => self.cr = false,
                b'\r' | b'\n' => {
                    self.cr = byte == b'\r';
                    out.extend(self.take());
                }
                _ => {
                    self.cr = false;
                    if self.buffer.len() < MAX_LINE {
                        self.buffer.push(byte);
                    }
                }
            }
        }
    }

    fn take(&mut self) -> Option<String> {
        let line =
            (!self.buffer.is_empty()).then(|| String::from_utf8_lossy(&self.buffer).into_owned());
        self.buffer.clear();
        line
    }
}

fn forward<R>(
    pipe: &'static str,
    reader: Option<R>,
    tx: mpsc::Sender<(&'static str, String)>,
) -> JoinHandle<()>
where
    R: AsyncRead + Unpin + Send + 'static,
{
    tokio::spawn(async move {
        let Some(mut reader) = reader else { return };
        let mut lines = Lines::default();
        let mut data = [0; 8192];
        let mut out = Vec::new();
        loop {
            let n = reader.read(&mut data).await.unwrap_or(0);
            if n == 0 {
                out.extend(lines.take());
            } else {
                lines.push(&data[..n], &mut out);
            }
            for line in out.drain(..) {
                if tx.send((pipe, line)).await.is_err() {
                    return;
                }
            }
            if n == 0 {
                return;
            }
        }
    })
}

#[cfg(unix)]
#[derive(Clone)]
struct Group(libc::pid_t);

#[cfg(unix)]
impl Group {
    fn new(child: &Child) -> Option<Self> {
        child
            .id()
            .and_then(|pid| libc::pid_t::try_from(pid).ok())
            .map(Self)
    }

    fn signal(&self, force: bool) {
        let signal = if force { libc::SIGKILL } else { libc::SIGTERM };
        // SAFETY: killpg(2) takes no pointers; the group id is not reused while the unreaped leader or any member lives.
        unsafe { libc::killpg(self.0, signal) };
    }

    fn alive(&self) -> bool {
        // SAFETY: killpg(2) takes no pointers; signal 0 only checks whether the group has members.
        unsafe { libc::killpg(self.0, 0) == 0 }
    }

    fn release(&self) {}
}

#[cfg(windows)]
#[derive(Clone)]
struct Group {
    pid: u32,
    job: Option<Arc<job::Job>>,
}

#[cfg(windows)]
impl Group {
    fn new(child: &Child) -> Option<Self> {
        let pid = child.id()?;
        let job = child.raw_handle().and_then(job::Job::assign).map(Arc::new);
        Some(Self { pid, job })
    }

    fn signal(&self, _force: bool) {
        if self.job.as_ref().is_some_and(|job| job.terminate()) {
            return;
        }
        let pid = self.pid.to_string();
        let taskkill =
            Path::new(&std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into()))
                .join("System32")
                .join("taskkill.exe");
        std::thread::spawn(move || {
            use std::os::windows::process::CommandExt;
            let _ = std::process::Command::new(taskkill)
                .args(["/PID", &pid, "/T", "/F"])
                .creation_flags(CREATE_NO_WINDOW)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        });
    }

    fn alive(&self) -> bool {
        false
    }

    fn release(&self) {
        if let Some(job) = &self.job {
            job.release();
        }
    }
}

#[cfg(windows)]
mod job {
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
        SetInformationJobObject, TerminateJobObject,
    };

    pub struct Job(HANDLE);

    // SAFETY: a job object handle is a kernel handle that any thread may use.
    unsafe impl Send for Job {}
    // SAFETY: see Send; the job functions used here are thread safe.
    unsafe impl Sync for Job {}

    impl Job {
        pub fn assign(process: HANDLE) -> Option<Self> {
            // SAFETY: both pointers are null, which CreateJobObjectW accepts.
            let job = Self(unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) });
            (!job.0.is_null() && job.limit(JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE)
                // SAFETY: both handles are valid; process is the handle of a child we did not reap.
                && unsafe { AssignProcessToJobObject(job.0, process) } != 0)
                .then_some(job)
        }

        fn limit(&self, flags: u32) -> bool {
            let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            info.BasicLimitInformation.LimitFlags = flags;
            let size = u32::try_from(size_of_val(&info)).unwrap_or(u32::MAX);
            // SAFETY: info is a valid JOBOBJECT_EXTENDED_LIMIT_INFORMATION of the given size.
            unsafe {
                SetInformationJobObject(
                    self.0,
                    JobObjectExtendedLimitInformation,
                    (&raw const info).cast(),
                    size,
                ) != 0
            }
        }

        pub fn terminate(&self) -> bool {
            // SAFETY: the handle is a valid job object handle.
            unsafe { TerminateJobObject(self.0, 1) != 0 }
        }

        pub fn release(&self) {
            self.limit(0);
        }
    }

    impl Drop for Job {
        fn drop(&mut self) {
            if !self.0.is_null() {
                // SAFETY: the handle came from CreateJobObjectW and is closed only here.
                unsafe { CloseHandle(self.0) };
            }
        }
    }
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

    #[test]
    fn parses_streamlink_errors() {
        for (line, kind) in [
            ("error: Failed to start player: /foo/bar", ErrorKind::Player),
            (
                "error: The default player (VLC) does not seem to be installed.",
                ErrorKind::Player,
            ),
            (
                "error: Unable to open URL: foo/bar",
                ErrorKind::UnableToOpen,
            ),
            (
                "error: No streams found on this URL: twitch.tv/foo",
                ErrorKind::NoStreamsFound,
            ),
            (
                "error: Error when reading from stream: Read timeout, exiting",
                ErrorKind::Timeout,
            ),
        ] {
            assert_eq!(parse_error(line), Some(kind), "{line}");
        }
        assert_eq!(parse_error("error: foo"), None);
    }

    #[test]
    fn splits_lines_on_cr_lf_and_caps_them() {
        let mut lines = Lines::default();
        let mut out = Vec::new();
        lines.push(b"a\r\nb\rc\nd\n\r\ne", &mut out);
        lines.push(b"f\r", &mut out);
        lines.push(b"\ng", &mut out);
        lines.push(&[b'x'; MAX_LINE + 10], &mut out);
        lines.push(b"\n", &mut out);
        assert_eq!(out[..5], ["a", "b", "c", "d", "ef"]);
        assert_eq!(out[5], "g".to_owned() + &"x".repeat(MAX_LINE - 1));
        assert_eq!(out.len(), 6);
        assert_eq!(lines.take(), None);
    }

    #[test]
    fn classifies_exit_codes_like_the_nwjs_version() {
        assert_eq!(exit_error(Some(0), None, false), None);
        assert_eq!(exit_error(Some(130), None, false), None);
        assert_eq!(exit_error(None, Some(SIGTERM), false), None);
        assert_eq!(exit_error(None, Some(SIGINT), false), None);
        assert_eq!(exit_error(None, Some(9), true), None);
        assert_eq!(
            exit_error(Some(1), None, false),
            Some(StreamError {
                kind: ErrorKind::ExitCode,
                message: "Process exited with code 1".into()
            })
        );
        assert_eq!(
            exit_error(None, Some(9), false),
            Some(StreamError {
                kind: ErrorKind::ExitSignal,
                message: "Process exited with signal 9".into()
            })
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

#[cfg(all(test, unix))]
mod process_tests {
    use super::*;
    use tokio::sync::mpsc::UnboundedReceiver;

    const FAKE: &str = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/fixtures/fake-streamlink"
    );

    fn recorder() -> (Sink, UnboundedReceiver<Event>) {
        let (tx, rx) = mpsc::unbounded_channel();
        (
            Arc::new(move |event| {
                let _ = tx.send(event);
            }),
            rx,
        )
    }

    fn launch(streams: &Streams, id: u32, mode: &str, sink: Sink) -> Result<(), String> {
        streams.launch(id, Path::new(FAKE), &[mode.into()], &[], sink)
    }

    async fn until_exit(rx: &mut UnboundedReceiver<Event>, secs: u64) -> Vec<Event> {
        let mut events = Vec::new();
        timeout(Duration::from_secs(secs), async {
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

    fn exit(events: &[Event]) -> (Option<i32>, Option<i32>, Option<StreamError>) {
        match events.last() {
            Some(Event::Exit {
                code,
                signal,
                error,
                ..
            }) => (*code, *signal, error.clone()),
            other => panic!("not an exit: {other:?}"),
        }
    }

    fn gone(pid: i32) -> bool {
        // SAFETY: kill(2) with signal 0 only checks whether the process exists.
        unsafe { libc::kill(pid, 0) != 0 }
    }

    async fn player(rx: &mut UnboundedReceiver<Event>) -> i32 {
        let Some(Event::Output { line, .. }) = rx.recv().await else {
            panic!("no output");
        };
        line.trim_start_matches("player ").parse().unwrap()
    }

    async fn ends(pid: i32) {
        for _ in 0..50 {
            if gone(pid) {
                return;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        panic!("the player {pid} still runs");
    }

    #[tokio::test]
    async fn streams_output_lines_in_order_and_the_exit_code() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        launch(&streams, 1, "3", sink.clone()).unwrap();
        assert_eq!(
            launch(&streams, 1, "0", sink),
            Err("stream 1 is already running".into())
        );
        let events = until_exit(&mut rx, 3).await;
        assert_eq!(
            lines(&events, "stdout"),
            [
                "Found matching plugin twitch for URL twitch.tv/foo",
                "Starting player: mpv",
                "partial"
            ]
        );
        assert!(matches!(&events[1], Event::Output { started: true, .. }));
        assert_eq!(lines(&events, "stderr"), Vec::<String>::new());
        assert_eq!(
            exit(&events),
            (
                Some(3),
                None,
                Some(StreamError {
                    kind: ErrorKind::ExitCode,
                    message: "Process exited with code 3".into()
                })
            )
        );
        assert_eq!(streams.kill(1), Err("stream 1 is not running".into()));
    }

    #[tokio::test]
    async fn stderr_before_the_player_start_is_an_error_and_kills_the_stream() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        launch(&streams, 2, "early-error", sink).unwrap();
        let events = until_exit(&mut rx, 8).await;
        assert_eq!(lines(&events, "stderr"), ["something failed"]);
        let (code, signal, error) = exit(&events);
        assert_eq!((code, signal), (None, Some(libc::SIGTERM)));
        assert_eq!(
            error,
            Some(StreamError {
                kind: ErrorKind::Output,
                message: "something failed".into()
            })
        );
    }

    #[tokio::test]
    async fn known_errors_on_stdout_end_the_stream() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        launch(&streams, 3, "no-streams", sink).unwrap();
        let events = until_exit(&mut rx, 8).await;
        assert_eq!(
            exit(&events).2,
            Some(StreamError {
                kind: ErrorKind::NoStreamsFound,
                message: "error: No streams found on this URL: twitch.tv/foo".into()
            })
        );
    }

    #[tokio::test]
    async fn kill_during_spawn_terminates_the_child() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        launch(&streams, 4, "sleep", sink).unwrap();
        streams.kill(4).unwrap();
        let events = until_exit(&mut rx, 3).await;
        assert_eq!(exit(&events), (None, Some(libc::SIGTERM), None));
    }

    #[tokio::test]
    async fn a_relaunch_waits_for_the_exit_event() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        launch(&streams, 5, "orphan", sink.clone()).unwrap();
        let first = rx.recv().await.unwrap();
        assert!(matches!(first, Event::Output { id: 5, .. }));
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(
            launch(&streams, 5, "0", sink.clone()),
            Err("stream 5 is already running".into())
        );
        let events = until_exit(&mut rx, 3).await;
        assert_eq!(exit(&events), (Some(0), None, None));
        launch(&streams, 5, "0", sink).unwrap();
        until_exit(&mut rx, 3).await;
    }

    #[tokio::test]
    async fn kill_stops_the_whole_process_group() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        launch(&streams, 6, "player", sink).unwrap();
        let player = player(&mut rx).await;
        assert!(!gone(player));
        streams.kill(6).unwrap();
        until_exit(&mut rx, 3).await;
        ends(player).await;
    }

    #[tokio::test]
    async fn kill_reaches_children_that_ignore_sigterm() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        launch(&streams, 10, "stubborn-child", sink).unwrap();
        let player = player(&mut rx).await;
        streams.kill(10).unwrap();
        until_exit(&mut rx, 8).await;
        ends(player).await;
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn shutdown_reaches_children_that_ignore_sigterm() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        launch(&streams, 11, "stubborn-child", sink).unwrap();
        let player = player(&mut rx).await;
        let clone = streams.clone();
        tokio::task::spawn_blocking(move || clone.shutdown())
            .await
            .unwrap();
        ends(player).await;
    }

    #[tokio::test]
    async fn a_kill_before_the_spawn_aborts_the_launch() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        streams.reserve(12).unwrap();
        assert_eq!(
            streams.reserve(12),
            Err("stream 12 is already running".into())
        );
        streams.kill(12).unwrap();
        launch(&streams, 12, "3", sink.clone()).unwrap();
        assert_eq!(
            until_exit(&mut rx, 3).await,
            [Event::Exit {
                id: 12,
                code: None,
                signal: None,
                error: None
            }]
        );
        streams.reserve(12).unwrap();
        let missing = Path::new("/nonexistent/streamlink");
        assert!(streams.launch(12, missing, &[], &[], sink).is_err());
        streams.reserve(12).unwrap();
        streams.unreserve(12);
        assert_eq!(streams.kill(12), Err("stream 12 is not running".into()));
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn shutdown_terminates_then_kills_every_stream() {
        let streams = Streams::default();
        let (sink, mut rx) = recorder();
        launch(&streams, 7, "sleep", sink.clone()).unwrap();
        launch(&streams, 8, "stubborn", sink).unwrap();
        while !matches!(rx.recv().await, Some(Event::Output { id: 8, .. })) {}
        let started = Instant::now();
        let clone = streams.clone();
        tokio::task::spawn_blocking(move || clone.shutdown())
            .await
            .unwrap();
        assert!(started.elapsed() >= SHUTDOWN_TIMEOUT);
        let mut events = until_exit(&mut rx, 3).await;
        events.extend(until_exit(&mut rx, 3).await);
        let signals: Vec<_> = events
            .iter()
            .filter_map(|e| match e {
                Event::Exit { id, signal, .. } => Some((*id, *signal)),
                Event::Output { .. } => None,
            })
            .collect();
        assert!(signals.contains(&(7, Some(libc::SIGTERM))), "{signals:?}");
        assert!(signals.contains(&(8, Some(libc::SIGKILL))), "{signals:?}");
    }

    #[tokio::test]
    async fn caps_the_number_of_output_lines() {
        let streams = Streams::default();
        for (id, mode, pipe) in [(9, "flood", "stdout"), (13, "flood-stderr", "stderr")] {
            let (sink, mut rx) = recorder();
            launch(&streams, id, mode, sink).unwrap();
            let events = until_exit(&mut rx, 3).await;
            assert_eq!(
                lines(&events, pipe).len(),
                MAX_LINES_PER_SECOND as usize,
                "{mode}"
            );
        }
    }
}
