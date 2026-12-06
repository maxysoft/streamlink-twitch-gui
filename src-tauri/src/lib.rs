mod legacy;
mod login;
mod stream;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WindowEvent};

use legacy::LegacyData;
use login::Login;
use stream::{Event, Streams};

#[derive(Default)]
struct Tray {
    created: AtomicBool,
    close_to_tray: AtomicBool,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[tauri::command]
async fn launch_stream(
    app: AppHandle,
    streams: State<'_, Streams>,
    id: u32,
    exec: String,
    args: Vec<String>,
) -> Result<(), String> {
    streams.launch(
        id,
        &exec,
        &args,
        Arc::new(move |event| {
            let name = match &event {
                Event::Output { .. } => "stream:output",
                Event::Exit { .. } => "stream:exit",
            };
            if let Err(e) = app.emit(name, event) {
                log::error!("Cannot emit {name}: {e}");
            }
        }),
    )
}

#[tauri::command]
fn kill_stream(streams: State<'_, Streams>, id: u32) -> Result<(), String> {
    streams.kill(id)
}

#[tauri::command]
fn start_login(app: AppHandle, login: State<'_, Login>, state: String) -> Result<(), String> {
    login.start(state, move |url| {
        if let Err(e) = app.emit("login:redirect", serde_json::json!({ "url": url })) {
            log::error!("Cannot emit login:redirect: {e}");
        }
    })
}

#[tauri::command]
fn cancel_login(login: State<'_, Login>) {
    login.cancel();
}

#[tauri::command]
async fn import_legacy_data(app: AppHandle) -> Result<Option<LegacyData>, String> {
    let profile = match std::env::var_os("STGUI_LEGACY_PROFILE") {
        Some(profile) => PathBuf::from(profile),
        None => legacy_profile(&app).map_err(|e| e.to_string())?,
    };
    std::panic::catch_unwind(|| legacy::read_profile(&profile))
        .unwrap_or_else(|_| Err(format!("cannot read {}: corrupt data", profile.display())))
        .inspect_err(|e| log::warn!("Legacy data import failed: {e}"))
}

fn legacy_profile(app: &AppHandle) -> tauri::Result<PathBuf> {
    let path = app.path();
    Ok(if cfg!(windows) {
        path.local_data_dir()?
            .join("streamlink-twitch-gui")
            .join("User Data")
    } else if cfg!(target_os = "macos") {
        path.data_dir()?.join("streamlink-twitch-gui")
    } else {
        path.config_dir()?.join("streamlink-twitch-gui")
    })
}

#[tauri::command]
fn set_close_to_tray(tray: State<'_, Tray>, enabled: bool) -> Result<(), String> {
    if enabled && !tray.created.load(Ordering::Relaxed) {
        return Err("the tray icon is not available".into());
    }
    tray.close_to_tray.store(enabled, Ordering::Relaxed);
    Ok(())
}

fn toggle_main_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let result = if window.is_visible().unwrap_or(false) {
        window.hide()
    } else {
        window
            .show()
            .and_then(|()| window.unminimize())
            .and_then(|()| window.set_focus())
    };
    if let Err(e) = result {
        log::warn!("Cannot toggle the main window: {e}");
    }
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "Show / Hide", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let mut tray = TrayIconBuilder::with_id("main")
        .menu(&Menu::with_items(app, &[&toggle, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "toggle" => toggle_main_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_log::Builder::new().build())
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Streams::default())
        .manage(Login::default())
        .manage(Tray::default())
        .invoke_handler(tauri::generate_handler![
            launch_stream,
            kill_stream,
            start_login,
            cancel_login,
            import_legacy_data,
            set_close_to_tray
        ])
        .setup(|app| {
            match create_tray(app.handle()) {
                Ok(()) => app.state::<Tray>().created.store(true, Ordering::Relaxed),
                Err(e) => log::warn!("Cannot create the tray icon: {e}"),
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.label() == "main"
                && window.state::<Tray>().close_to_tray.load(Ordering::Relaxed)
            {
                api.prevent_close();
                if let Err(e) = window.hide() {
                    log::warn!("Cannot hide the main window: {e}");
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building the application")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<Streams>().kill_all();
            }
        });
}
