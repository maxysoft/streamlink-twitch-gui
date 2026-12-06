use std::ffi::OsStr;
use std::path::Path;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use tauri_plugin_window_state::AppHandleExt;

use crate::launch::Launch;
use crate::lock;

const RELEASES: &str = "https://github.com/maxysoft/streamlink-twitch-gui/releases";
const CHECK_TIMEOUT: Duration = Duration::from_secs(30);
const STALL_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Default)]
pub struct Updater {
    found: Mutex<Option<Update>>,
    checking: AtomicBool,
    installing: AtomicBool,
    stopped: AtomicBool,
}

struct Busy<'a>(&'a AtomicBool);

impl Drop for Busy<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

fn claim(flag: &AtomicBool) -> Option<Busy<'_>> {
    (!flag.swap(true, Ordering::AcqRel)).then(|| Busy(flag))
}

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: Option<String>,
    installable: bool,
    url: String,
}

fn endpoint(version: &str) -> String {
    let prerelease = version.split('+').next().unwrap_or(version).contains('-');
    let manifest = if prerelease { "beta" } else { "latest" };
    format!("{RELEASES}/download/updater/{manifest}.json")
}

fn trusted(download: &str) -> bool {
    download.starts_with(&format!("{RELEASES}/download/"))
}

#[cfg(unix)]
fn writable(path: &Path) -> bool {
    use std::os::unix::ffi::OsStrExt;

    std::ffi::CString::new(path.as_os_str().as_bytes()).is_ok_and(|path| {
        // SAFETY: `path` is a valid NUL-terminated string that outlives the call.
        unsafe { libc::access(path.as_ptr(), libc::W_OK) == 0 }
    })
}

#[cfg(not(unix))]
fn writable(_: &Path) -> bool {
    true
}

fn installable(os: &str, exe: &Path, appimage: Option<&OsStr>, appdir: Option<&OsStr>) -> bool {
    match os {
        "windows" => exe
            .parent()
            .is_some_and(|dir| matches!(dir.join("portable").try_exists(), Ok(false))),
        "linux" => {
            let mounted = appdir
                .and_then(|dir| Path::new(dir).canonicalize().ok())
                .is_some_and(|dir| exe.starts_with(dir));
            mounted
                && appimage.map(Path::new).is_some_and(|image| {
                    image.is_file() && writable(image) && image.parent().is_some_and(writable)
                })
        }
        "macos" => {
            let mut dirs = exe.ancestors().skip(1);
            let mut named =
                |name: &str| dirs.next().and_then(Path::file_name) == Some(OsStr::new(name));
            named("MacOS")
                && named("Contents")
                && dirs.next().is_some_and(|bundle| {
                    bundle.extension() == Some(OsStr::new("app"))
                        && bundle.parent().is_some_and(writable)
                })
        }
        _ => false,
    }
}

fn can_install() -> bool {
    let env = std::env::var_os;
    std::env::current_exe().is_ok_and(|exe| {
        installable(
            std::env::consts::OS,
            &exe,
            env("APPIMAGE").as_deref(),
            env("APPDIR").as_deref(),
        )
    })
}

fn chain(error: &dyn std::error::Error) -> String {
    let mut text = error.to_string();
    let mut source = error.source();
    while let Some(cause) = source {
        text.push_str(": ");
        text.push_str(&cause.to_string());
        source = cause.source();
    }
    text
}

fn stop(app: &AppHandle) {
    app.state::<Updater>()
        .stopped
        .store(true, Ordering::Release);
    app.state::<Launch>().shutdown();
    if let Err(e) = app.save_window_state(crate::window_state_flags()) {
        log::warn!("Cannot save the window state: {e}");
    }
    app.cleanup_before_exit();
}

async fn check(app: &AppHandle) -> Result<Option<Update>, String> {
    let version = app.package_info().version.to_string();
    let url = endpoint(&version).parse().map_err(|e| format!("{e}"))?;
    let hook = app.clone();
    let updater = app
        .updater_builder()
        .endpoints(vec![url])
        .map_err(|e| chain(&e))?
        .timeout(CHECK_TIMEOUT)
        .configure_client(|client| {
            client
                .connect_timeout(CHECK_TIMEOUT)
                .read_timeout(STALL_TIMEOUT)
        })
        // On Windows the plugin starts the installer and calls std::process::exit: this hook is the only cleanup that runs.
        .on_before_exit(move || stop(&hook))
        .build()
        .map_err(|e| chain(&e))?;
    let mut update = updater.check().await.map_err(|e| chain(&e))?;
    if let Some(update) = &mut update {
        if !trusted(update.download_url.as_str()) {
            return Err(format!(
                "the update points to an untrusted download: {}",
                update.download_url
            ));
        }
        update.timeout = None;
    }
    Ok(update)
}

#[tauri::command]
pub async fn update_check(
    app: AppHandle,
    state: State<'_, Updater>,
) -> Result<Option<UpdateInfo>, String> {
    if cfg!(debug_assertions) {
        return Ok(None);
    }
    let _busy = claim(&state.checking).ok_or("an update check is already running")?;
    let update = check(&app)
        .await
        .inspect_err(|e| log::warn!("Update check failed: {e}"))?;
    let info = update.as_ref().map(|update| UpdateInfo {
        version: update.version.clone(),
        notes: update.body.clone(),
        installable: can_install(),
        url: format!("{RELEASES}/tag/v{}", update.version),
    });
    *lock(&state.found) = update;
    Ok(info)
}

async fn install(app: AppHandle, update: Update) -> Result<(), String> {
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|e| chain(&e))?;
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        if let Err(e) = update.install(bytes) {
            let e = chain(&e);
            if app.state::<Updater>().stopped.load(Ordering::Acquire) {
                log::error!("Update failed after the streams were stopped, restarting: {e}");
                app.restart();
            }
            return Err(e);
        }
        app.state::<Launch>().shutdown();
        app.restart()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn update_install(app: AppHandle, state: State<'_, Updater>) -> Result<(), String> {
    if !can_install() {
        return Err("this build cannot update itself".into());
    }
    let update = lock(&state.found).clone().ok_or("no update was found")?;
    let _busy = claim(&state.installing).ok_or("an update is already being installed")?;
    install(app, update)
        .await
        .inspect_err(|e| log::error!("Update failed: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prereleases_follow_the_beta_manifest() {
        let url = |name| format!("{RELEASES}/download/updater/{name}.json");
        assert_eq!(endpoint("3.0.0-alpha.5"), url("beta"));
        assert_eq!(endpoint("3.0.0-rc.1+build"), url("beta"));
        assert_eq!(endpoint("3.0.0"), url("latest"));
        assert_eq!(endpoint("3.0.0+build-1"), url("latest"));
    }

    #[test]
    fn only_downloads_from_the_own_releases_are_trusted() {
        assert!(trusted(&format!("{RELEASES}/download/v3.0.0/app.AppImage")));
        assert!(!trusted(&format!("{RELEASES}/tag/v3.0.0")));
        assert!(!trusted(
            "https://github.com/other/repo/releases/download/v1/app.AppImage"
        ));
        assert!(!trusted("https://example.com/app.AppImage"));
        assert!(!trusted(&RELEASES.replace("https", "http")));
    }

    #[test]
    fn a_claim_is_exclusive_until_dropped() {
        let flag = AtomicBool::new(false);
        let first = claim(&flag);
        assert!(first.is_some());
        assert!(claim(&flag).is_none());
        assert!(claim(&flag).is_none());
        drop(first);
        assert!(claim(&flag).is_some());
    }

    #[test]
    fn windows_updates_unless_the_portable_marker_is_next_to_the_exe() {
        let dir = tempfile::tempdir().unwrap();
        let exe = dir.path().join("app.exe");
        assert!(installable("windows", &exe, None, None));
        std::fs::write(dir.path().join("portable"), "").unwrap();
        assert!(!installable("windows", &exe, None, None));
    }

    #[cfg(unix)]
    #[test]
    fn linux_updates_only_its_own_writable_appimage() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        let image = root.join("app.AppImage");
        std::fs::write(&image, "").unwrap();
        let appdir = root.join("mount");
        let exe = appdir.join("usr/bin/app");
        std::fs::create_dir_all(exe.parent().unwrap()).unwrap();
        let gone = root.join("gone.AppImage");
        let (image, appdir) = (image.as_os_str(), appdir.as_os_str());
        let linux = |exe: &Path, image, appdir| installable("linux", exe, image, appdir);

        assert!(linux(&exe, Some(image), Some(appdir)));
        assert!(!linux(&exe, None, Some(appdir)));
        assert!(!linux(&exe, Some(OsStr::new("")), Some(appdir)));
        assert!(!linux(&exe, Some(gone.as_os_str()), Some(appdir)));
        assert!(!linux(&exe, Some(image), None));
        assert!(!linux(&root.join("bin/app"), Some(image), Some(appdir)));
    }

    #[test]
    fn macos_updates_only_inside_an_app_bundle() {
        let dir = tempfile::tempdir().unwrap();
        let macos = |exe: &str| installable("macos", &dir.path().join(exe), None, None);
        assert!(macos("Streamlink Twitch GUI.app/Contents/MacOS/app"));
        assert!(!macos("bin/app"));
        assert!(!macos("opt/Contents/MacOS/app"));
        assert!(!macos("X.app/Contents/Resources/app"));
        #[cfg(unix)]
        assert!(!macos("read-only-volume/X.app/Contents/MacOS/app"));
    }

    #[test]
    fn other_systems_never_update() {
        assert!(!installable(
            "freebsd",
            Path::new("/usr/bin/app"),
            None,
            None
        ));
    }
}
