use std::error::Error;
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Duration;

use reqwest::header::CONTENT_TYPE;
use reqwest::redirect::Policy;
use reqwest::{StatusCode, Url};
use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager};
use tokio::sync::Semaphore;

const HOST: &str = "static-cdn.jtvnw.net";
const MAX_SIZE: usize = 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(10);
const MAX_AGE: Duration = Duration::from_secs(7 * 24 * 60 * 60);
const RETRY_DELAYS: [Duration; 2] = [Duration::from_secs(1), Duration::from_secs(2)];
static DOWNLOADS: Semaphore = Semaphore::const_new(4);
const TYPES: [(&str, &str); 4] = [
    ("image/png", "png"),
    ("image/jpeg", "jpg"),
    ("image/gif", "gif"),
    ("image/webp", "webp"),
];

fn allowed(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some(HOST)
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
}

struct Failure {
    message: String,
    transient: bool,
}

impl Failure {
    fn fatal(message: String) -> Self {
        Self {
            message,
            transient: false,
        }
    }
}

impl From<reqwest::Error> for Failure {
    fn from(e: reqwest::Error) -> Self {
        let causes = std::iter::successors(e.source(), |&cause| cause.source());
        Self {
            message: causes.fold(format!("cannot download the icon: {e}"), |text, cause| {
                format!("{text}: {cause}")
            }),
            transient: !e.is_builder(),
        }
    }
}

fn client() -> Result<&'static reqwest::Client, String> {
    static CLIENT: OnceLock<Result<reqwest::Client, String>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            #[allow(deprecated)]
            let _ = rustls::crypto::ring::default_provider().install_default();
            reqwest::Client::builder()
                .redirect(Policy::none())
                .timeout(TIMEOUT)
                .build()
                .map_err(|e| format!("cannot download the icon: {e}"))
        })
        .as_ref()
        .map_err(Clone::clone)
}

async fn fetch(url: &Url) -> Result<(Vec<u8>, &'static str), Failure> {
    let client = client().map_err(Failure::fatal)?;
    let mut response = client.get(url.clone()).send().await?;
    let status = response.status();
    if status != StatusCode::OK {
        return Err(Failure {
            message: format!("cannot download the icon: HTTP {status}"),
            transient: status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS,
        });
    }
    let mime = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next())
        .unwrap_or_default()
        .trim();
    let (_, ext) = TYPES
        .into_iter()
        .find(|(name, _)| name.eq_ignore_ascii_case(mime))
        .ok_or_else(|| Failure::fatal(format!("the icon is not an image: {mime:?}")))?;
    let too_large = || Failure::fatal(format!("the icon is larger than {MAX_SIZE} bytes"));
    if response
        .content_length()
        .is_some_and(|length| length > MAX_SIZE as u64)
    {
        return Err(too_large());
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if body.len() + chunk.len() > MAX_SIZE {
            return Err(too_large());
        }
        body.extend_from_slice(&chunk);
    }
    Ok((body, ext))
}

async fn fetch_retrying(url: &Url) -> Result<(Vec<u8>, &'static str), String> {
    let mut delays = RETRY_DELAYS.into_iter();
    loop {
        let failure = match fetch(url).await {
            Err(failure) if failure.transient => failure,
            result => return result.map_err(|failure| failure.message),
        };
        let Some(delay) = delays.next() else {
            return Err(failure.message);
        };
        log::info!("{}, retrying in {delay:?}", failure.message);
        tokio::time::sleep(delay).await;
    }
}

async fn download(dir: &Path, url: &str) -> Result<PathBuf, String> {
    let url = Url::parse(url).map_err(|e| format!("invalid icon URL: {e}"))?;
    if !allowed(&url) {
        return Err(format!("icon URL not allowed: {url}"));
    }
    let mut hasher = DefaultHasher::new();
    url.as_str().hash(&mut hasher);
    let name = format!("{:016x}", hasher.finish());
    let file = |ext| dir.join(format!("{name}.{ext}"));
    if let Some(path) = TYPES
        .into_iter()
        .map(|(_, ext)| file(ext))
        .find(|path| path.is_file())
    {
        return Ok(path);
    }
    let _permit = DOWNLOADS.acquire().await.map_err(|e| e.to_string())?;
    let (body, ext) = fetch_retrying(&url).await?;
    let (dir, path) = (dir.to_owned(), file(ext));
    spawn_blocking(move || -> io::Result<PathBuf> {
        fs::create_dir_all(&dir)?;
        let mut temp = tempfile::NamedTempFile::new_in(&dir)?;
        temp.write_all(&body)?;
        temp.persist(&path)?;
        Ok(path)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| format!("cannot save the icon: {e}"))
}

fn clear(dir: &Path, max_age: Duration) -> io::Result<()> {
    let entries = match fs::read_dir(dir) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        entries => entries?,
    };
    for entry in entries.flatten() {
        let old = entry
            .metadata()
            .ok()
            .filter(fs::Metadata::is_file)
            .and_then(|metadata| metadata.modified().ok())
            .and_then(|modified| modified.elapsed().ok())
            .is_some_and(|age| age > max_age);
        if old && let Err(e) = fs::remove_file(entry.path()) {
            log::warn!("Cannot remove {}: {e}", entry.path().display());
        }
    }
    Ok(())
}

fn icon_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_cache_dir()
        .map(|dir| dir.join("icons"))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn download_icon(app: AppHandle, url: String) -> Result<PathBuf, String> {
    download(&icon_dir(&app)?, &url)
        .await
        .inspect_err(|e| log::warn!("Icon download failed: {e}"))
}

#[tauri::command]
pub async fn clear_icons(app: AppHandle) -> Result<(), String> {
    let dir = icon_dir(&app)?;
    spawn_blocking(move || clear(&dir, MAX_AGE))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("cannot clear the icon cache: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;
    use std::time::SystemTime;

    fn serve(responses: Vec<Vec<u8>>) -> Url {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let url = format!("http://{}/icon.png", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for response in responses {
                let (mut conn, _) = listener.accept().unwrap();
                let mut reader = BufReader::new(conn.try_clone().unwrap());
                let mut line = String::new();
                while reader.read_line(&mut line).is_ok_and(|n| n > 2) {
                    line.clear();
                }
                let _ = conn.write_all(&response);
            }
        });
        Url::parse(&url).unwrap()
    }

    fn reply(head: &str, body: &[u8]) -> Vec<u8> {
        [
            format!("HTTP/1.1 {head}\r\nConnection: close\r\n\r\n").as_bytes(),
            body,
        ]
        .concat()
    }

    fn get(head: &str, body: &[u8]) -> Result<(Vec<u8>, &'static str), String> {
        let url = serve(vec![reply(head, body)]);
        tauri::async_runtime::block_on(fetch(&url)).map_err(|failure| failure.message)
    }

    #[test]
    fn only_the_twitch_image_cdn_over_https_is_allowed() {
        let ok = |url: &str| allowed(&Url::parse(url).unwrap());
        assert!(ok(
            "https://static-cdn.jtvnw.net/jtv_user_pictures/a-profile_image-300x300.png"
        ));
        assert!(ok("https://STATIC-CDN.jtvnw.net:443/a.png"));
        for url in [
            "http://static-cdn.jtvnw.net/a.png",
            "https://static-cdn.jtvnw.net.example.com/a.png",
            "https://example.com/static-cdn.jtvnw.net/a.png",
            "https://static-cdn.jtvnw.net@example.com/a.png",
            "https://user@static-cdn.jtvnw.net/a.png",
            "https://static-cdn.jtvnw.net:8443/a.png",
            "file:///static-cdn.jtvnw.net/a.png",
            "https://static-cdn.jtvnw.net/a.png?x=1",
            "https://static-cdn.jtvnw.net/a.png?",
            "https://static-cdn.jtvnw.net/a.png#x",
        ] {
            assert!(!ok(url), "{url}");
        }
        let dir = tempfile::tempdir().unwrap();
        let result = tauri::async_runtime::block_on(download(
            dir.path(),
            "http://static-cdn.jtvnw.net/a.png",
        ));
        assert!(result.unwrap_err().starts_with("icon URL not allowed"));
    }

    #[test]
    fn an_image_is_fetched() {
        assert_eq!(
            get("200 OK\r\nContent-Type: image/png", b"png"),
            Ok((b"png".to_vec(), "png"))
        );
        assert_eq!(
            get("200 OK\r\nContent-Type: Image/JPEG; charset=binary", b"jpg"),
            Ok((b"jpg".to_vec(), "jpg"))
        );
    }

    #[test]
    fn redirects_are_not_followed() {
        let target = serve(vec![reply("200 OK\r\nContent-Type: image/png", b"png")]);
        let result = get(&format!("302 Found\r\nLocation: {target}"), b"");
        assert_eq!(
            result,
            Err("cannot download the icon: HTTP 302 Found".into())
        );
    }

    #[test]
    fn other_content_types_are_refused() {
        for head in [
            "200 OK\r\nContent-Type: text/html",
            "200 OK",
            "404 Not Found\r\nContent-Type: image/png",
        ] {
            assert!(get(head, b"x").is_err(), "{head}");
        }
    }

    #[test]
    fn the_size_is_capped() {
        let big = vec![0; MAX_SIZE + 1];
        let too_large = Err(format!("the icon is larger than {MAX_SIZE} bytes"));
        assert_eq!(get("200 OK\r\nContent-Type: image/png", &big), too_large);
        let length = format!(
            "200 OK\r\nContent-Type: image/png\r\nContent-Length: {}",
            big.len()
        );
        assert_eq!(get(&length, &big), too_large);
        assert!(get("200 OK\r\nContent-Type: image/png", &big[1..]).is_ok());
    }

    #[test]
    fn only_transient_failures_are_retried() {
        let png = || reply("200 OK\r\nContent-Type: image/png", b"png");
        for head in ["503 Service Unavailable", "429 Too Many Requests"] {
            let url = serve(vec![reply(head, b""), png()]);
            let result = tauri::async_runtime::block_on(fetch_retrying(&url));
            assert_eq!(result, Ok((b"png".to_vec(), "png")), "{head}");
        }
        let url = serve(vec![reply("404 Not Found", b""), png()]);
        let result = tauri::async_runtime::block_on(fetch_retrying(&url));
        assert_eq!(
            result,
            Err("cannot download the icon: HTTP 404 Not Found".into())
        );
    }

    #[test]
    fn a_connection_error_names_its_cause_and_is_transient() {
        let url = Url::parse("http://127.0.0.1:1/a.png").unwrap();
        let Err(failure) = tauri::async_runtime::block_on(fetch(&url)) else {
            panic!("connected to a closed port");
        };
        assert!(failure.transient);
        assert!(
            failure.message.contains("tcp connect error"),
            "{}",
            failure.message
        );
    }

    #[test]
    fn a_cached_icon_is_named_by_a_hash_of_the_url() {
        let dir = tempfile::tempdir().unwrap();
        let url = "https://static-cdn.jtvnw.net/../../etc/passwd/a.png";
        let mut hasher = DefaultHasher::new();
        Url::parse(url).unwrap().as_str().hash(&mut hasher);
        let cached = dir.path().join(format!("{:016x}.png", hasher.finish()));
        fs::write(&cached, b"png").unwrap();
        let path = tauri::async_runtime::block_on(download(dir.path(), url)).unwrap();
        assert_eq!(path, cached);
    }

    #[test]
    fn clear_removes_only_old_files() {
        let dir = tempfile::tempdir().unwrap();
        let (old, new, sub) = (
            dir.path().join("old.png"),
            dir.path().join("new.png"),
            dir.path().join("sub"),
        );
        fs::write(&old, b"").unwrap();
        fs::write(&new, b"").unwrap();
        fs::create_dir(&sub).unwrap();
        fs::File::options()
            .write(true)
            .open(&old)
            .unwrap()
            .set_modified(SystemTime::now() - MAX_AGE - Duration::from_secs(60))
            .unwrap();
        clear(dir.path(), MAX_AGE).unwrap();
        assert!(!old.exists() && new.exists() && sub.exists());
        clear(&dir.path().join("missing"), MAX_AGE).unwrap();
    }
}
