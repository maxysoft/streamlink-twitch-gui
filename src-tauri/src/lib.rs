mod cli;
mod icons;
mod legacy;
mod login;
mod secrets;
mod stream;
mod tray;
mod window;

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};
use tauri_plugin_window_state::StateFlags;

use cli::Cli;
use legacy::LegacyData;
use login::Login;
use stream::{Event, Streams};
use tray::Tray;
use window::Gui;

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn emit(app: &AppHandle, event: &str, payload: impl Serialize + Clone) {
    if let Err(e) = app.emit(event, payload) {
        log::error!("Cannot emit {event}: {e}");
    }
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
async fn import_legacy_data(app: AppHandle) -> Result<Option<LegacyData>, String> {
    let profile = match std::env::var_os("STGUI_LEGACY_PROFILE") {
        Some(profile) => PathBuf::from(profile),
        None => legacy_profile(&app).map_err(|e| e.to_string())?,
    };
    let corrupt = format!("cannot read {}: corrupt data", profile.display());
    let data = tauri::async_runtime::spawn_blocking(move || legacy::read_profile(&profile))
        .await
        .unwrap_or(Err(corrupt))
        .inspect_err(|e| log::warn!("Legacy data import failed: {e}"))?;
    Ok(data)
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

fn second_launch(app: &AppHandle, argv: Vec<String>, _cwd: String) {
    let cli = cli::parse(argv).unwrap_or_else(|e| {
        log::warn!("Ignoring the arguments of a second launch: {}", e.kind());
        Cli::default()
    });
    window::show(app, false);
    emit(app, "cli:args", cli);
}

#[cfg(unix)]
async fn exit_on_signal(app: AppHandle) {
    use tokio::signal::unix::{SignalKind, signal};

    let (Ok(mut term), Ok(mut int), Ok(mut hup)) = (
        signal(SignalKind::terminate()),
        signal(SignalKind::interrupt()),
        signal(SignalKind::hangup()),
    ) else {
        log::warn!("Cannot install the signal handlers");
        return;
    };
    tokio::select! {
        _ = term.recv() => {}
        _ = int.recv() => {}
        _ = hup.recv() => {}
    }
    app.exit(0);
}

pub fn run() {
    let cli = cli::parse(std::env::args_os().map(|arg| arg.to_string_lossy().into_owned()))
        .unwrap_or_else(|e| e.exit());
    let mut window_state = tauri_plugin_window_state::Builder::new()
        .with_state_flags(StateFlags::all() - StateFlags::VISIBLE);
    if cli.reset_window {
        window_state = window_state.skip_initial_state("main");
    }
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(second_launch))
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(cli.log_level())
                .build(),
        )
        .plugin(window_state.build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Streams::default())
        .manage(Login::default())
        .manage(Gui::default())
        .manage(Tray::default())
        .manage(cli)
        .invoke_handler(tauri::generate_handler![
            launch_stream,
            kill_stream,
            login::start_login,
            login::cancel_login,
            import_legacy_data,
            cli::get_cli_args,
            window::show_window,
            window::set_gui_integration,
            tray::set_tray_items,
            icons::download_icon,
            icons::clear_icons,
            secrets::token_keyring_get,
            secrets::token_keyring_set,
            secrets::token_keyring_delete
        ])
        .on_menu_event(window::on_menu_event)
        .on_window_event(window::on_window_event)
        .setup(|app| {
            let info = app.package_info();
            let logs = app.path().app_log_dir().unwrap_or_default();
            log::info!(
                "{} {} starting, logs in {}",
                info.name,
                info.version,
                logs.display()
            );
            #[cfg(unix)]
            tauri::async_runtime::spawn(exit_on_signal(app.handle().clone()));
            window::setup(app.handle());
            Ok(())
        });
    #[cfg(target_os = "macos")]
    let builder = builder.menu(window::app_menu);
    builder
        .build(tauri::generate_context!())
        .expect("error while building the application")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let RunEvent::Reopen { .. } = event {
                window::show(app, false);
            }
            if let RunEvent::Exit = event {
                app.state::<Streams>().kill_all();
            }
        });
}
