use std::io::{self, ErrorKind};
use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::async_runtime::JoinHandle;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinSet;
use tokio::time::{sleep, timeout};

use crate::lock;

pub const PORT: u16 = 65432;
const PAGE: &str = include_str!("oauth-redirect.html");
const HEAD_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_HEAD: usize = 8 * 1024;
const MAX_CONNECTIONS: usize = 32;

struct Running {
    state: String,
    on_redirect: Box<dyn FnOnce(String) + Send>,
    tasks: Vec<JoinHandle<()>>,
}

impl Running {
    fn stop(&self) {
        self.tasks.iter().for_each(JoinHandle::abort);
    }
}

#[derive(Clone, Default)]
pub struct Login(Arc<Mutex<Option<Running>>>);

impl Login {
    pub fn start(
        &self,
        state: String,
        on_redirect: impl FnOnce(String) + Send + 'static,
    ) -> Result<(), String> {
        self.start_on(PORT, state, on_redirect)
    }

    fn start_on(
        &self,
        port: u16,
        state: String,
        on_redirect: impl FnOnce(String) + Send + 'static,
    ) -> Result<(), String> {
        let mut running = lock(&self.0);
        if running.is_some() {
            return Err("An OAuth response server is already running".into());
        }
        if state.is_empty() || !state.bytes().all(|b| b.is_ascii_alphanumeric()) {
            return Err("the login state must be alphanumeric".into());
        }
        let failed = |e: io::Error| match e.kind() {
            ErrorKind::AddrInUse => format!("login port {port} is in use"),
            _ => format!("cannot start the login server: {e}"),
        };
        let mut listeners = vec![bind((Ipv4Addr::LOCALHOST, port).into()).map_err(failed)?];
        match bind((Ipv6Addr::LOCALHOST, port).into()) {
            Ok(listener) => listeners.push(listener),
            Err(e) if no_ipv6(&e) => {}
            Err(e) => return Err(failed(e)),
        }
        let tasks = listeners
            .into_iter()
            .map(|listener| tauri::async_runtime::spawn(serve(listener, self.clone())))
            .collect();
        *running = Some(Running {
            state,
            on_redirect: Box::new(on_redirect),
            tasks,
        });
        Ok(())
    }

    pub fn cancel(&self) {
        if let Some(running) = lock(&self.0).take() {
            running.stop();
        }
    }

    fn finish(&self, query: &str) -> Option<Running> {
        let mut running = lock(&self.0);
        let mut states = query.split('&').filter_map(|p| p.strip_prefix("state="));
        let expected = running.as_ref()?.state.as_str();
        let valid = states.next() == Some(expected) && states.next().is_none();
        if valid { running.take() } else { None }
    }
}

fn bind(addr: SocketAddr) -> io::Result<std::net::TcpListener> {
    let listener = std::net::TcpListener::bind(addr)?;
    listener.set_nonblocking(true)?;
    Ok(listener)
}

fn no_ipv6(e: &io::Error) -> bool {
    #[cfg(unix)]
    const EAFNOSUPPORT: i32 = libc::EAFNOSUPPORT;
    #[cfg(windows)]
    const EAFNOSUPPORT: i32 = 10047;
    matches!(
        e.kind(),
        ErrorKind::AddrNotAvailable | ErrorKind::Unsupported
    ) || e.raw_os_error() == Some(EAFNOSUPPORT)
}

async fn serve(listener: std::net::TcpListener, login: Login) {
    let listener = match TcpListener::from_std(listener) {
        Ok(listener) => listener,
        Err(e) => {
            log::error!("Cannot start the login server: {e}");
            return login.cancel();
        }
    };
    let mut connections = JoinSet::new();
    loop {
        tokio::select! {
            accepted = listener.accept() => match accepted {
                Ok((stream, _)) if connections.len() < MAX_CONNECTIONS => {
                    connections.spawn(handle(stream, login.clone()));
                }
                Ok(_) => {}
                Err(_) => sleep(Duration::from_millis(100)).await,
            },
            Some(_) = connections.join_next() => {}
        }
    }
}

async fn handle(mut stream: TcpStream, login: Login) {
    let Ok(Ok(target)) = timeout(HEAD_TIMEOUT, read_target(&mut stream)).await else {
        return;
    };
    let target = target.unwrap_or_default();
    let (path, query) = target.split_once('?').unwrap_or((&target, ""));
    let finished = if path == "/token" {
        login.finish(query)
    } else {
        None
    };
    let (status, body) = match (path, &finished) {
        ("/redirect", _) => ("200 OK", PAGE),
        ("/token", Some(_)) => ("200 OK", ""),
        ("/token", None) | ("", _) => ("400 Bad Request", ""),
        _ => ("404 Not Found", ""),
    };
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes()).await;
    let _ = stream.shutdown().await;
    if let Some(Running {
        on_redirect, tasks, ..
    }) = finished
    {
        on_redirect(format!("http://localhost:{PORT}/token?{query}"));
        tasks.iter().for_each(JoinHandle::abort);
    }
}

async fn read_target(stream: &mut TcpStream) -> io::Result<Option<String>> {
    let mut head = Vec::new();
    let mut chunk = [0; 1024];
    while !head.windows(4).any(|w| w == b"\r\n\r\n") {
        let n = stream.read(&mut chunk).await?;
        if n == 0 || head.len() + n > MAX_HEAD {
            return Ok(None);
        }
        head.extend_from_slice(&chunk[..n]);
    }
    let head = String::from_utf8_lossy(&head);
    let mut parts = head.lines().next().unwrap_or_default().split(' ');
    Ok(
        match (parts.next(), parts.next(), parts.next(), parts.next()) {
            (Some("GET"), Some(target), Some(version), None) if version.starts_with("HTTP/1.") => {
                Some(target.to_owned())
            }
            _ => None,
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::{TcpListener, TcpStream};
    use std::sync::mpsc;

    const TOKEN: &str = "/token?access_token=abc&scope=&state=xyz";

    fn start() -> (Login, u16, mpsc::Receiver<String>) {
        let port = TcpListener::bind(("127.0.0.1", 0))
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        let login = Login::default();
        let (tx, rx) = mpsc::channel();
        login
            .start_on(port, "xyz".into(), move |url| tx.send(url).unwrap())
            .unwrap();
        (login, port, rx)
    }

    fn get(port: u16, target: &str) -> String {
        let mut conn = TcpStream::connect(("127.0.0.1", port)).unwrap();
        conn.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
        write!(conn, "GET {target} HTTP/1.1\r\nHost: localhost\r\n\r\n").unwrap();
        let mut response = String::new();
        let _ = conn.read_to_string(&mut response);
        response
    }

    fn freed(port: u16) -> bool {
        (0..100).any(|_| {
            std::thread::sleep(Duration::from_millis(20));
            TcpListener::bind(("127.0.0.1", port)).is_ok()
        })
    }

    #[test]
    fn a_wrong_state_is_rejected_and_the_listener_keeps_serving() {
        let (login, port, rx) = start();
        for target in [
            "/token?access_token=abc&state=bad",
            "/token?access_token=abc",
            "/token?state=bad&state=xyz",
        ] {
            assert!(get(port, target).starts_with("HTTP/1.1 400 "), "{target}");
        }
        assert!(rx.try_recv().is_err());
        assert!(lock(&login.0).is_some());
        assert!(get(port, TOKEN).starts_with("HTTP/1.1 200 "));
    }

    #[test]
    fn the_right_state_reaches_the_handler_and_stops_the_listener() {
        let (login, port, rx) = start();
        assert!(get(port, TOKEN).starts_with("HTTP/1.1 200 "));
        assert_eq!(
            rx.recv_timeout(Duration::from_secs(5)).unwrap(),
            format!("http://localhost:65432{TOKEN}")
        );
        assert!(lock(&login.0).is_none());
        assert!(freed(port));
    }

    #[test]
    fn an_idle_connection_does_not_block_the_next_request() {
        let (_login, port, rx) = start();
        let _idle = TcpStream::connect(("127.0.0.1", port)).unwrap();
        assert!(get(port, TOKEN).starts_with("HTTP/1.1 200 "));
        rx.recv_timeout(Duration::from_secs(5)).unwrap();
    }

    #[test]
    fn exit_is_not_found_and_the_listener_keeps_serving() {
        let (login, port, _rx) = start();
        assert!(get(port, "/exit").starts_with("HTTP/1.1 404 "));
        assert!(lock(&login.0).is_some());
        assert!(get(port, "/redirect").starts_with("HTTP/1.1 200 "));
    }

    #[test]
    fn cancel_frees_the_port() {
        let (login, port, _rx) = start();
        login.cancel();
        assert!(lock(&login.0).is_none());
        assert!(freed(port));
        login.cancel();
    }

    #[test]
    fn a_port_in_use_is_reported() {
        let taken = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = taken.local_addr().unwrap().port();
        assert_eq!(
            Login::default().start_on(port, "xyz".into(), |_| {}),
            Err(format!("login port {port} is in use"))
        );
    }

    #[test]
    fn a_second_start_is_refused() {
        let (login, port, _rx) = start();
        assert_eq!(
            login.start_on(port, "xyz".into(), |_| {}),
            Err("An OAuth response server is already running".into())
        );
    }

    #[test]
    fn redirect_serves_the_page() {
        let (_login, port, _rx) = start();
        let page = get(port, "/redirect?error=access_denied&state=xyz");
        assert!(page.starts_with("HTTP/1.1 200 "));
        assert!(page.contains("Content-Type: text/html; charset=utf-8\r\n"));
        assert!(page.contains("Cache-Control: no-store\r\n"));
        assert!(page.contains(r#""/token?" + params"#));
    }
}
