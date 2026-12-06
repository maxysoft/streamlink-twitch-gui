use std::ffi::OsStr;
use std::path::Path;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::launch::Launch;
use crate::lock;

const RELEASES: &str = "https://github.com/maxysoft/streamlink-twitch-gui/releases";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(600);

#[derive(Default)]
pub struct Updater {
    found: Mutex<Option<Update>>,
    installing: AtomicBool,
}

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: Option<String>,
    date: Option<String>,
    installable: bool,
    url: String,
}

fn endpoint(version: &str) -> String {
    let prerelease = version.split('+').next().unwrap_or(version).contains('-');
    let manifest = if prerelease { "beta" } else { "latest" };
    format!("{RELEASES}/download/updater/{manifest}.json")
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
                && dirs
                    .next()
                    .is_some_and(|bundle| bundle.extension() == Some(OsStr::new("app")))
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
    app.state::<Launch>().shutdown();
    tauri_plugin_single_instance::destroy(app);
}

async fn check(app: &AppHandle) -> Result<Option<Update>, String> {
    let version = app.package_info().version.to_string();
    let url = endpoint(&version).parse().map_err(|e| format!("{e}"))?;
    let hook = app.clone();
    let updater = app
        .updater_builder()
        .endpoints(vec![url])
        .map_err(|e| chain(&e))?
        .timeout(REQUEST_TIMEOUT)
        // On Windows the plugin starts the installer and calls std::process::exit: this hook is the only cleanup that runs.
        .on_before_exit(move || stop(&hook))
        .build()
        .map_err(|e| chain(&e))?;
    updater.check().await.map_err(|e| chain(&e))
}

#[tauri::command]
pub async fn update_check(
    app: AppHandle,
    state: State<'_, Updater>,
) -> Result<Option<UpdateInfo>, String> {
    if cfg!(debug_assertions) {
        return Ok(None);
    }
    let update = check(&app)
        .await
        .inspect_err(|e| log::warn!("Update check failed: {e}"))?;
    let info = update.as_ref().map(|update| UpdateInfo {
        version: update.version.clone(),
        notes: update.body.clone(),
        date: update
            .raw_json
            .get("pub_date")
            .and_then(Value::as_str)
            .map(str::to_owned),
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
        update.install(bytes).map_err(|e| chain(&e))?;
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
    if state.installing.swap(true, Ordering::AcqRel) {
        return Err("an update is already being installed".into());
    }
    let result = install(app, update)
        .await
        .inspect_err(|e| log::error!("Update failed: {e}"));
    state.installing.store(false, Ordering::Release);
    result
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
        let macos = |exe: &str| installable("macos", Path::new(exe), None, None);
        assert!(macos(
            "/Applications/Streamlink Twitch GUI.app/Contents/MacOS/streamlink-twitch-gui"
        ));
        assert!(!macos("/usr/local/bin/streamlink-twitch-gui"));
        assert!(!macos("/opt/app/Contents/MacOS/streamlink-twitch-gui"));
        assert!(!macos(
            "/Applications/X.app/Contents/Resources/streamlink-twitch-gui"
        ));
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
