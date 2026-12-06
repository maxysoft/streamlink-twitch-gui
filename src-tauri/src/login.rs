use std::io::ErrorKind;
use std::sync::{Arc, Mutex};

use tauri_plugin_oauth::OauthConfig;

use crate::lock;

pub const PORT: u16 = 65432;
const PAGE: &str = include_str!("oauth-redirect.html");

#[derive(Clone, Default)]
pub struct Login(Arc<Mutex<Option<u16>>>);

impl Login {
    pub fn start(&self, on_redirect: impl Fn(String) + Send + 'static) -> Result<(), String> {
        let mut running = lock(&self.0);
        if running.is_some() {
            return Err("An OAuth response server is already running".into());
        }
        let state = self.clone();
        let config = OauthConfig {
            ports: Some(vec![PORT]),
            response: Some(PAGE.into()),
            ..OauthConfig::default()
        };
        let port = tauri_plugin_oauth::start_with_config(config, move |url| {
            *lock(&state.0) = None;
            on_redirect(url);
        })
        .map_err(|e| match e.kind() {
            ErrorKind::AddrInUse => format!("login port {PORT} is in use"),
            _ => format!("cannot start the login server: {e}"),
        })?;
        *running = Some(port);
        Ok(())
    }

    pub fn cancel(&self) {
        if let Some(port) = lock(&self.0).take() {
            let _ = tauri_plugin_oauth::cancel(port);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpStream;
    use std::sync::mpsc;
    use std::time::Duration;

    fn request(raw: &str) -> String {
        let mut conn = TcpStream::connect(("127.0.0.1", PORT)).unwrap();
        conn.write_all(raw.as_bytes()).unwrap();
        let mut response = String::new();
        let _ = conn.read_to_string(&mut response);
        response
    }

    #[test]
    fn the_redirect_url_with_its_fragment_reaches_the_handler() {
        let login = Login::default();
        let (tx, rx) = mpsc::channel();
        login.start(move |url| tx.send(url).unwrap()).unwrap();
        assert_eq!(
            login.start(|_| {}),
            Err("An OAuth response server is already running".into())
        );

        let page = request("GET /redirect HTTP/1.1\r\nHost: localhost:65432\r\n\r\n");
        assert!(page.contains(r#"{"Full-Url":window.location.href}"#));
        assert!(page.contains("Login complete, return to the app."));

        let url = "http://localhost:65432/redirect#access_token=abc&scope=&state=xyz";
        request(&format!(
            "GET /cb HTTP/1.1\r\nHost: localhost:65432\r\nFull-Url: {url}\r\n\r\n"
        ));
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), url);
        assert_eq!(*lock(&login.0), None);
    }
}
