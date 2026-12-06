mod args;
mod command;
mod resolve;
mod settings;

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;

use crate::lock;
use crate::stream::{Event, Sink, Streams};
use command::ChatLaunch;
pub use command::{ChatRequest, StreamRequest};
use resolve::Exec;
use settings::{Provider, ProviderData, Streaming};
pub use settings::{RiskyField, RiskyOutcome, Settings};

#[derive(Default)]
pub struct Launch {
    streams: Streams,
    store: settings::Store,
    provider: Mutex<Option<(Provider, ProviderData, Exec)>>,
}

impl Launch {
    pub fn shutdown(&self) {
        self.streams.shutdown();
    }

    fn forget_provider(&self) {
        *lock(&self.provider) = None;
    }

    async fn provider(&self, s: &Streaming) -> Result<Exec, String> {
        let data = s.providers.get(&s.provider).cloned().unwrap_or_default();
        let cached = lock(&self.provider)
            .as_ref()
            .filter(|(provider, cached, _)| *provider == s.provider && *cached == data)
            .map(|(_, _, exec)| exec.clone());
        if let Some(exec) = cached {
            return Ok(exec);
        }
        let exec = resolve::resolve_provider(s.provider, &data)?;
        resolve::validate_provider(&exec, s.provider).await?;
        *lock(&self.provider) = Some((s.provider, data, exec.clone()));
        Ok(exec)
    }
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("launch.json"))
}

pub fn import_legacy_launch(app: &AppHandle, settings_json: &str) -> Result<bool, String> {
    let launch = app.state::<Launch>();
    launch.forget_provider();
    launch.store.import(&settings_path(app)?, settings_json)
}

#[tauri::command]
pub async fn launch_settings_get(app: AppHandle) -> Result<Settings, String> {
    Ok(settings::load(&settings_path(&app)?))
}

#[tauri::command]
pub async fn launch_settings_set(
    app: AppHandle,
    launch: State<'_, Launch>,
    settings: Settings,
) -> Result<Settings, String> {
    launch.forget_provider();
    launch.store.set_safe(&settings_path(&app)?, settings)
}

#[tauri::command]
pub async fn launch_settings_set_risky(
    app: AppHandle,
    launch: State<'_, Launch>,
    field: RiskyField,
    value: Option<String>,
) -> Result<RiskyOutcome, String> {
    let path = settings_path(&app)?;
    launch.forget_provider();
    launch
        .store
        .set_risky(&path, &field, value, |text| confirm(&app, text))
        .await
}

fn confirm(app: &AppHandle, text: String) -> impl Future<Output = bool> + use<> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let mut dialog = app
        .dialog()
        .message(text)
        .title("Confirm a launch setting")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancel);
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.parent(&window);
    }
    dialog.show(move |ok| {
        let _ = tx.send(ok);
    });
    async move { rx.await.unwrap_or(false) }
}

fn sink(app: AppHandle) -> Sink {
    Arc::new(move |event| {
        let name = match &event {
            Event::Output { .. } => "stream:output",
            Event::Exit { error, .. } => {
                if error.is_some() {
                    app.state::<Launch>().forget_provider();
                }
                "stream:exit"
            }
        };
        if let Err(e) = app.emit(name, event) {
            log::error!("Cannot emit {name}: {e}");
        }
    })
}

#[tauri::command]
pub async fn launch_stream(
    app: AppHandle,
    launch: State<'_, Launch>,
    id: u32,
    request: StreamRequest,
) -> Result<(), String> {
    launch.streams.reserve(id)?;
    let result = prepare(&app, &launch, &request)
        .await
        .and_then(|(program, args, env)| {
            launch
                .streams
                .launch(id, &program, &args, &env, sink(app.clone()))
        });
    if result.is_err() {
        launch.streams.unreserve(id);
        launch.forget_provider();
    }
    result
}

async fn prepare(
    app: &AppHandle,
    launch: &Launch,
    request: &StreamRequest,
) -> Result<(PathBuf, Vec<String>, Vec<(String, String)>), String> {
    let settings = settings::load(&settings_path(app)?);
    let s = &settings.streaming;
    let provider = s.providers.get(&s.provider).cloned().unwrap_or_default();
    let player = resolve::resolve_player(&s.player, &s.players)?;
    let mut args = command::streamlink_args(s, provider.params.as_deref(), &player, request)?;
    let exec = launch.provider(s).await?;
    let program = exec
        .exec
        .ok_or("Missing executable for streaming provider")?;
    args.splice(0..0, exec.params.unwrap_or_default());
    Ok((program, args, exec.env))
}

#[tauri::command]
pub fn kill_stream(launch: State<'_, Launch>, id: u32) -> Result<(), String> {
    launch.streams.kill(id)
}

#[tauri::command]
pub async fn launch_chat(app: AppHandle, request: ChatRequest) -> Result<(), String> {
    let settings = settings::load(&settings_path(&app)?);
    let provider = settings.chat.provider;
    let data = settings
        .chat
        .providers
        .get(&provider)
        .cloned()
        .unwrap_or_default();
    match command::chat_command(provider, &data, &request)? {
        ChatLaunch::Open(url) => app
            .opener()
            .open_url(url, None::<&str>)
            .map_err(|e| e.to_string()),
        ChatLaunch::Spawn { exec, args } => spawn_chat(&exec, &args, request.token.as_deref()),
    }
}

fn spawn_chat(exec: &Path, args: &[String], token: Option<&str>) -> Result<(), String> {
    log::info!(
        "Launching chat: {} {:?}",
        exec.display(),
        command::redact_token(args, token)
    );
    let mut command = tokio::process::Command::new(exec);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(unix)]
    command.process_group(0);
    #[cfg(windows)]
    command.creation_flags(0x0000_0008 | 0x0000_0200);
    command
        .spawn()
        .map(drop)
        .map_err(|e| format!("cannot launch {}: {e}", exec.display()))
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupCheck {
    streamlink: Option<String>,
    streamlink_params: Vec<String>,
    streamlink_version: Option<String>,
    streamlink_error: Option<String>,
    player: Option<String>,
    player_error: Option<String>,
}

#[tauri::command]
pub async fn launch_setup_check(app: AppHandle) -> Result<SetupCheck, String> {
    let settings = settings::load(&settings_path(&app)?);
    let s = &settings.streaming;
    let mut check = SetupCheck::default();
    let provider = s.providers.get(&s.provider).cloned().unwrap_or_default();
    match resolve::resolve_provider(s.provider, &provider) {
        Ok(exec) => {
            match resolve::validate_provider(&exec, s.provider).await {
                Ok(version) => check.streamlink_version = Some(version),
                Err(e) => check.streamlink_error = Some(e),
            }
            check.streamlink = exec.exec.map(|p| p.to_string_lossy().into_owned());
            check.streamlink_params = exec.params.unwrap_or_default();
        }
        Err(e) => check.streamlink_error = Some(e),
    }
    match resolve::resolve_player(&s.player, &s.players) {
        Ok(player) => check.player = player.exec,
        Err(e) => check.player_error = Some(e),
    }
    Ok(check)
}
