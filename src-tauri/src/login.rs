use std::io::{self, ErrorKind};
use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::async_runtime::{JoinHandle, spawn};
use tauri::{AppHandle, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinSet;
use tokio::time::{Instant, sleep, timeout};

use crate::{emit, lock};

pub const PORT: u16 = 65432;
const PAGE: &str = include_str!("oauth-redirect.html");
const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const LOGIN_TIMEOUT: Duration = Duration::from_secs(10 * 60);
const BIND_RETRY: Duration = Duration::from_secs(1);
const MAX_HEAD: usize = 8 * 1024;
const MAX_BODY: usize = 4 * 1024;
const MAX_CONNECTIONS: usize = 32;

type OnRedirect = Box<dyn FnOnce(Option<String>) + Send>;

static NEXT_ID: AtomicU64 = AtomicU64::new(0);

struct Running {
    id: u64,
    state: String,
    on_redirect: OnRedirect,
    tasks: Vec<JoinHandle<()>>,
}

impl Running {
    fn stop(&self) {
        self.tasks.iter().for_each(JoinHandle::abort);
    }

    fn finish(self, url: Option<String>) {
        self.stop();
        (self.on_redirect)(url);
    }
}

#[derive(Clone, Default)]
pub struct Login(Arc<Mutex<Option<Running>>>);

impl Login {
    async fn start_on(
        &self,
        port: u16,
        limit: Duration,
        state: String,
        on_redirect: impl FnOnce(Option<String>) + Send + 'static,
    ) -> Result<(), String> {
        let running = || Err("An OAuth response server is already running".into());
        if lock(&self.0).is_some() {
            return running();
        }
        if state.is_empty()
            || state.len() > 128
            || !state.bytes().all(|b| b.is_ascii_alphanumeric())
        {
            return Err("the login state must be alphanumeric".into());
        }
        let failed = |e: io::Error| match e.kind() {
            ErrorKind::AddrInUse => format!("login port {port} is in use"),
            _ => format!("cannot start the login server: {e}"),
        };
        let mut listeners = vec![
            bind((Ipv4Addr::LOCALHOST, port).into())
                .await
                .map_err(failed)?,
        ];
        match bind((Ipv6Addr::LOCALHOST, port).into()).await {
            Ok(listener) => listeners.push(listener),
            Err(e) if no_ipv6(&e) => {}
            Err(e) => return Err(failed(e)),
        }
        let mut current = lock(&self.0);
        if current.is_some() {
            return running();
        }
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let mut tasks: Vec<_> = listeners
            .into_iter()
            .map(|listener| spawn(serve(listener, self.clone(), id)))
            .collect();
        let login = self.clone();
        tasks.push(spawn(async move {
            sleep(limit).await;
            login.end(id, None);
        }));
        *current = Some(Running {
            id,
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

    fn end(&self, id: u64, url: Option<String>) {
        let running = lock(&self.0).take_if(|running| running.id == id);
        if let Some(running) = running {
            running.finish(url);
        }
    }

    fn take(&self, id: u64, form: &str) -> Option<Running> {
        lock(&self.0).take_if(|running| {
            let mut states = form.split('&').filter_map(|p| p.strip_prefix("state="));
            running.id == id
                && states.next() == Some(running.state.as_str())
                && states.next().is_none()
        })
    }
}

#[tauri::command]
pub async fn start_login(
    app: AppHandle,
    login: State<'_, Login>,
    state: String,
) -> Result<(), String> {
    login
        .start_on(PORT, LOGIN_TIMEOUT, state, move |url| {
            emit(&app, "login:redirect", serde_json::json!({ "url": url }));
        })
        .await
}

#[tauri::command]
pub fn cancel_login(login: State<'_, Login>) {
    login.cancel();
}

async fn bind(addr: SocketAddr) -> io::Result<TcpListener> {
    let deadline = Instant::now() + BIND_RETRY;
    loop {
        match TcpListener::bind(addr).await {
            Err(e) if e.kind() == ErrorKind::AddrInUse && Instant::now() < deadline => {
                sleep(Duration::from_millis(20)).await;
            }
            result => return result,
        }
    }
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

async fn serve(listener: TcpListener, login: Login, id: u64) {
    let mut connections = JoinSet::new();
    loop {
        if connections.len() >= MAX_CONNECTIONS {
            connections.join_next().await;
            continue;
        }
        tokio::select! {
            accepted = listener.accept() => match accepted {
                Ok((stream, _)) => {
                    connections.spawn(handle(stream, login.clone(), id));
                }
                Err(_) => sleep(Duration::from_millis(100)).await,
            },
            Some(_) = connections.join_next() => {}
        }
    }
}

async fn handle(mut stream: TcpStream, login: Login, id: u64) {
    let Ok(Ok(request)) = timeout(REQUEST_TIMEOUT, read_request(&mut stream)).await else {
        return;
    };
    let (method, target, body) = request.unwrap_or_default();
    let path = target
        .split_once('?')
        .map_or(target.as_str(), |(path, _)| path);
    let accepted = match (method.as_str(), path) {
        ("POST", "/token") => String::from_utf8(body)
            .ok()
            .and_then(|form| Some((login.take(id, &form)?, form))),
        _ => None,
    };
    let (status, page) = match (method.as_str(), path, &accepted) {
        ("GET", "/redirect", _) => ("200 OK", PAGE),
        (_, "/token", Some(_)) => ("200 OK", ""),
        (_, "/token" | "", _) => ("400 Bad Request", ""),
        _ => ("404 Not Found", ""),
    };
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n{page}",
        page.len()
    );
    let _ = stream.write_all(response.as_bytes()).await;
    let _ = stream.shutdown().await;
    if let Some((running, form)) = accepted {
        running.finish(Some(format!("http://localhost:{PORT}/token?{form}")));
    }
}

async fn read_request(stream: &mut TcpStream) -> io::Result<Option<(String, String, Vec<u8>)>> {
    let mut data = Vec::new();
    let mut chunk = [0; 1024];
    let end = loop {
        if let Some(end) = data.windows(4).position(|w| w == b"\r\n\r\n") {
            break end + 4;
        }
        if data.len() > MAX_HEAD {
            return Ok(None);
        }
        let n = stream.read(&mut chunk).await?;
        if n == 0 {
            return Ok(None);
        }
        data.extend_from_slice(&chunk[..n]);
    };
    let mut body = data.split_off(end);
    let head = String::from_utf8_lossy(&data);
    let mut lines = head.lines();
    let mut parts = lines.next().unwrap_or_default().split(' ');
    let (method, target) = match (parts.next(), parts.next(), parts.next(), parts.next()) {
        (Some(method @ ("GET" | "POST")), Some(target), Some(version), None)
            if version.starts_with("HTTP/1.") =>
        {
            (method.to_owned(), target.to_owned())
        }
        _ => return Ok(None),
    };
    let length = lines
        .filter_map(|line| line.split_once(':'))
        .find(|(name, _)| name.trim().eq_ignore_ascii_case("content-length"))
        .map_or(Some(0), |(_, value)| value.trim().parse().ok());
    let Some(length) = length.filter(|&length| length <= MAX_BODY) else {
        return Ok(None);
    };
    while body.len() < length {
        let n = stream.read(&mut chunk).await?;
        if n == 0 {
            return Ok(None);
        }
        body.extend_from_slice(&chunk[..n]);
    }
    body.truncate(length);
    Ok(Some((method, target, body)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::{TcpListener, TcpStream};
    use std::sync::mpsc;
    use tauri::async_runtime::block_on;

    const FORM: &str = "access_token=abc&scope=&state=xyz";

    fn start_with(limit: Duration) -> (Login, u16, mpsc::Receiver<Option<String>>) {
        let port = TcpListener::bind(("127.0.0.1", 0))
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        let login = Login::default();
        let (tx, rx) = mpsc::channel();
        block_on(login.start_on(port, limit, "xyz".into(), move |url| tx.send(url).unwrap()))
            .unwrap();
        (login, port, rx)
    }

    fn start() -> (Login, u16, mpsc::Receiver<Option<String>>) {
        start_with(LOGIN_TIMEOUT)
    }

    fn send(conn: &mut TcpStream, request: &str) -> String {
        conn.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        conn.write_all(request.as_bytes()).unwrap();
        let mut response = String::new();
        let _ = conn.read_to_string(&mut response);
        response
    }

    fn request(port: u16, request: &str) -> String {
        send(
            &mut TcpStream::connect(("127.0.0.1", port)).unwrap(),
            request,
        )
    }

    fn get(port: u16, target: &str) -> String {
        request(
            port,
            &format!("GET {target} HTTP/1.1\r\nHost: localhost\r\n\r\n"),
        )
    }

    fn post(port: u16, form: &str) -> String {
        request(
            port,
            &format!(
                "POST /token HTTP/1.1\r\nHost: localhost\r\ncontent-length: {}\r\n\r\n{form}",
                form.len()
            ),
        )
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
        for form in [
            "access_token=abc&state=bad",
            "access_token=abc",
            "state=bad&state=xyz",
            "state=xyz&state=xyz",
        ] {
            assert!(post(port, form).starts_with("HTTP/1.1 400 "), "{form}");
        }
        assert!(get(port, &format!("/token?{FORM}")).starts_with("HTTP/1.1 400 "));
        let large = format!(
            "POST /token HTTP/1.1\r\nContent-Length: {}\r\n\r\n",
            MAX_BODY + 1
        );
        assert!(request(port, &large).starts_with("HTTP/1.1 400 "));
        assert!(rx.try_recv().is_err());
        assert!(lock(&login.0).is_some());
        assert!(post(port, FORM).starts_with("HTTP/1.1 200 "));
    }

    #[test]
    fn the_right_state_reaches_the_handler_and_stops_the_listener() {
        let (login, port, rx) = start();
        assert!(post(port, FORM).starts_with("HTTP/1.1 200 "));
        assert_eq!(
            rx.recv_timeout(Duration::from_secs(5)).unwrap(),
            Some(format!("http://localhost:65432/token?{FORM}"))
        );
        assert!(lock(&login.0).is_none());
        assert!(freed(port));
    }

    #[test]
    fn the_login_times_out() {
        let (login, port, rx) = start_with(Duration::from_millis(200));
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), None);
        assert!(lock(&login.0).is_none());
        assert!(freed(port));
    }

    #[test]
    fn an_idle_connection_does_not_block_the_next_request() {
        let (_login, port, rx) = start();
        let _idle = TcpStream::connect(("127.0.0.1", port)).unwrap();
        assert!(post(port, FORM).starts_with("HTTP/1.1 200 "));
        rx.recv_timeout(Duration::from_secs(5)).unwrap();
    }

    #[test]
    fn no_connection_is_accepted_while_the_limit_is_reached() {
        let (_login, port, _rx) = start();
        let idle: Vec<_> = (0..MAX_CONNECTIONS)
            .map(|_| TcpStream::connect(("127.0.0.1", port)).unwrap())
            .collect();
        std::thread::sleep(Duration::from_millis(200));
        let mut waiting = TcpStream::connect(("127.0.0.1", port)).unwrap();
        waiting
            .write_all(b"GET /redirect HTTP/1.1\r\nHost: localhost\r\n\r\n")
            .unwrap();
        waiting
            .set_read_timeout(Some(Duration::from_millis(300)))
            .unwrap();
        assert!(waiting.read(&mut [0; 1]).is_err(), "answered at the limit");
        drop(idle);
        assert!(send(&mut waiting, "").starts_with("HTTP/1.1 200 "));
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
    fn a_restart_right_after_cancel_succeeds() {
        let (login, port, _rx) = start();
        for _ in 0..20 {
            login.cancel();
            block_on(login.start_on(port, LOGIN_TIMEOUT, "xyz".into(), |_| {})).unwrap();
        }
        login.cancel();
    }

    #[test]
    fn an_old_login_does_not_end_a_new_one() {
        let (login, port, _rx) = start();
        let old = lock(&login.0).as_ref().unwrap().id;
        login.cancel();
        let (tx, rx) = mpsc::channel();
        block_on(
            login.start_on(port, LOGIN_TIMEOUT, "xyz".into(), move |url| {
                tx.send(url).unwrap()
            }),
        )
        .unwrap();
        login.end(old, None);
        assert!(login.take(old, FORM).is_none());
        assert!(lock(&login.0).is_some());
        assert!(rx.try_recv().is_err());
        login.cancel();
    }

    #[test]
    fn a_port_in_use_is_reported() {
        let taken = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = taken.local_addr().unwrap().port();
        assert_eq!(
            block_on(Login::default().start_on(port, LOGIN_TIMEOUT, "xyz".into(), |_| {})),
            Err(format!("login port {port} is in use"))
        );
    }

    #[test]
    fn a_second_start_is_refused() {
        let (login, port, _rx) = start();
        assert_eq!(
            block_on(login.start_on(port, LOGIN_TIMEOUT, "xyz".into(), |_| {})),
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
        assert!(page.contains(r#"req.open( "POST", "/token", true );"#));
    }
}
