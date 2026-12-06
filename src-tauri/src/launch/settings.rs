use std::collections::BTreeMap;
use std::io::Write;
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::resolve::{CHAT, PLAYERS};
use crate::lock;

const MAX_VALUE: usize = 4096;
const CANCEL_COOLDOWN: Duration = Duration::from_secs(3);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Provider {
    #[default]
    Streamlink,
    StreamlinkPython,
}

impl Provider {
    pub const ALL: [Self; 2] = [Self::Streamlink, Self::StreamlinkPython];

    pub fn id(self) -> &'static str {
        match self {
            Self::Streamlink => "streamlink",
            Self::StreamlinkPython => "streamlink-python",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Quality {
    #[default]
    Source,
    High,
    Medium,
    Low,
    Audio,
}

impl Quality {
    pub const ALL: [Self; 5] = [
        Self::Source,
        Self::High,
        Self::Medium,
        Self::Low,
        Self::Audio,
    ];

    pub fn preset(self) -> (&'static str, Option<&'static str>) {
        match self {
            Self::Source => ("best", None),
            Self::High => ("high,best,best-unfiltered", Some(">720p30")),
            Self::Medium => ("medium,best,best-unfiltered", Some(">540p30")),
            Self::Low => ("low,best,best-unfiltered", Some(">360p30")),
            Self::Audio => ("audio,audio_only", None),
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlayerInput {
    #[default]
    Stdin,
    Fifo,
    Http,
    Passthrough,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ChatProvider {
    #[default]
    Browser,
    Chromium,
    Chrome,
    Chatterino,
    Chatty,
    ChattyStandalone,
    Custom,
}

impl ChatProvider {
    pub const ALL: [Self; 7] = [
        Self::Browser,
        Self::Chromium,
        Self::Chrome,
        Self::Chatterino,
        Self::Chatty,
        Self::ChattyStandalone,
        Self::Custom,
    ];

    pub fn id(self) -> &'static str {
        match self {
            Self::Browser => "browser",
            Self::Chromium => "chromium",
            Self::Chrome => "chrome",
            Self::Chatterino => "chatterino",
            Self::Chatty => "chatty",
            Self::ChattyStandalone => "chatty-standalone",
            Self::Custom => "custom",
        }
    }

    pub fn has(self, attribute: &str) -> bool {
        CHAT.get(self.id())
            .is_some_and(|c| c.attributes.iter().any(|a| a.name == attribute))
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChatUrl {
    #[default]
    Default,
    Popout,
    Embed,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Settings {
    pub streaming: Streaming,
    pub chat: Chat,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Streaming {
    pub provider: Provider,
    pub providers: BTreeMap<Provider, ProviderData>,
    pub quality: Quality,
    pub qualities: BTreeMap<Quality, QualityData>,
    pub player: String,
    pub players: BTreeMap<String, PlayerData>,
    pub webbrowser: bool,
    pub webbrowser_executable: Option<String>,
    pub webbrowser_headless: bool,
    pub low_latency: bool,
    pub player_input: PlayerInput,
    pub player_no_close: bool,
    pub hls_live_edge: u64,
    pub stream_segment_threads: u64,
    pub retry_open: u64,
    pub retry_streams: u64,
    pub advanced: bool,
}

impl Default for Streaming {
    fn default() -> Self {
        Self {
            provider: Provider::default(),
            providers: BTreeMap::new(),
            quality: Quality::default(),
            qualities: BTreeMap::new(),
            player: "default".into(),
            players: BTreeMap::new(),
            webbrowser: true,
            webbrowser_executable: None,
            webbrowser_headless: true,
            low_latency: false,
            player_input: PlayerInput::default(),
            player_no_close: false,
            hls_live_edge: 3,
            stream_segment_threads: 1,
            retry_open: 1,
            retry_streams: 1,
            advanced: false,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct ProviderData {
    pub exec: Option<String>,
    pub params: Option<String>,
    pub pythonscript: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct QualityData {
    pub quality: Option<String>,
    pub exclude: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct PlayerData {
    pub exec: Option<String>,
    pub args: Option<String>,
    #[serde(flatten)]
    pub params: BTreeMap<String, bool>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Chat {
    pub provider: ChatProvider,
    pub providers: BTreeMap<ChatProvider, ChatProviderData>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct ChatProviderData {
    pub exec: Option<String>,
    pub args: Option<String>,
    pub jar: Option<String>,
    pub url: ChatUrl,
    pub instance: bool,
    pub auth: bool,
}

impl Default for ChatProviderData {
    fn default() -> Self {
        Self {
            exec: None,
            args: None,
            jar: None,
            url: ChatUrl::default(),
            instance: true,
            auth: true,
        }
    }
}

pub fn valid_quality(value: &str) -> bool {
    value.len() <= 200
        && !value.starts_with('-')
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "_,+<>=. -".contains(c))
}

fn clean(value: &mut Option<String>) {
    if value
        .as_ref()
        .is_some_and(|v| v.is_empty() || v.len() > MAX_VALUE || v.contains('\0'))
    {
        *value = None;
    }
}

fn clean_quality(value: &mut Option<String>) {
    if let Some(v) = value {
        *v = v.trim().to_owned();
    }
    if value
        .as_ref()
        .is_some_and(|v| v.is_empty() || !valid_quality(v))
    {
        *value = None;
    }
}

fn in_range(value: &mut u64, min: u64, max: u64, default: u64) {
    if !(min..=max).contains(value) {
        *value = default;
    }
}

impl Settings {
    pub fn sanitize(mut self) -> Self {
        let defaults = Streaming::default();
        let s = &mut self.streaming;
        for provider in Provider::ALL {
            let data = s.providers.entry(provider).or_default();
            clean(&mut data.exec);
            clean(&mut data.params);
            clean(&mut data.pythonscript);
        }
        for data in s.qualities.values_mut() {
            clean_quality(&mut data.quality);
            clean_quality(&mut data.exclude);
        }
        if s.player != "default" && !PLAYERS.contains_key(&s.player) {
            s.player = defaults.player;
        }
        s.players
            .retain(|id, _| id == "default" || PLAYERS.contains_key(id));
        s.players
            .entry("default".into())
            .or_default()
            .params
            .clear();
        for (id, config) in PLAYERS.iter() {
            let data = s.players.entry(id.clone()).or_default();
            data.params
                .retain(|name, _| config.params.iter().any(|p| &p.name == name));
            for param in &config.params {
                let default = param.default.as_bool().unwrap_or(false);
                data.params.entry(param.name.clone()).or_insert(default);
            }
        }
        for data in s.players.values_mut() {
            clean(&mut data.exec);
            clean(&mut data.args);
        }
        clean(&mut s.webbrowser_executable);
        in_range(&mut s.hls_live_edge, 1, 10, defaults.hls_live_edge);
        in_range(
            &mut s.stream_segment_threads,
            1,
            10,
            defaults.stream_segment_threads,
        );
        in_range(&mut s.retry_open, 1, MAX_SAFE_INTEGER, defaults.retry_open);
        in_range(
            &mut s.retry_streams,
            0,
            MAX_SAFE_INTEGER,
            defaults.retry_streams,
        );
        for provider in ChatProvider::ALL {
            let data = self.chat.providers.entry(provider).or_default();
            clean(&mut data.exec);
            clean(&mut data.args);
            clean(&mut data.jar);
        }
        self
    }

    pub fn from_value(v: &Value) -> Self {
        let d = Streaming::default();
        let st = &v["streaming"];
        let mut s = Self {
            streaming: Streaming {
                provider: field(st, "provider").unwrap_or(d.provider),
                providers: entries(st, "providers", |v| ProviderData {
                    exec: field(v, "exec"),
                    params: field(v, "params"),
                    pythonscript: field(v, "pythonscript"),
                }),
                quality: field(st, "quality").unwrap_or(d.quality),
                qualities: entries(st, "qualities", |v| QualityData {
                    quality: field(v, "quality"),
                    exclude: field(v, "exclude"),
                }),
                player: field(st, "player").unwrap_or(d.player),
                players: entries(st, "players", |v| PlayerData {
                    exec: field(v, "exec"),
                    args: field(v, "args"),
                    params: v.as_object().map_or_else(BTreeMap::new, |map| {
                        map.iter()
                            .filter_map(|(k, v)| Some((k.clone(), v.as_bool()?)))
                            .collect()
                    }),
                }),
                webbrowser: field(st, "webbrowser").unwrap_or(d.webbrowser),
                webbrowser_executable: field(st, "webbrowser_executable"),
                webbrowser_headless: field(st, "webbrowser_headless")
                    .unwrap_or(d.webbrowser_headless),
                low_latency: field(st, "low_latency").unwrap_or(d.low_latency),
                player_input: field(st, "player_input").unwrap_or(d.player_input),
                player_no_close: field(st, "player_no_close").unwrap_or(d.player_no_close),
                hls_live_edge: field(st, "hls_live_edge").unwrap_or(d.hls_live_edge),
                stream_segment_threads: field(st, "stream_segment_threads")
                    .unwrap_or(d.stream_segment_threads),
                retry_open: field(st, "retry_open").unwrap_or(d.retry_open),
                retry_streams: field(st, "retry_streams").unwrap_or(d.retry_streams),
                advanced: field(st, "advanced").unwrap_or(d.advanced),
            },
            chat: Chat {
                provider: field(&v["chat"], "provider").unwrap_or_default(),
                providers: entries(&v["chat"], "providers", |v| {
                    let d = ChatProviderData::default();
                    ChatProviderData {
                        exec: field(v, "exec"),
                        args: field(v, "args"),
                        jar: field(v, "jar"),
                        url: field(v, "url").unwrap_or(d.url),
                        instance: field(v, "instance").unwrap_or(d.instance),
                        auth: field(v, "auth").unwrap_or(d.auth),
                    }
                }),
            },
        };
        s.streaming.players.values_mut().for_each(|p| {
            p.params.remove("exec");
            p.params.remove("args");
        });
        s.sanitize()
    }
}

const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;

fn field<T: DeserializeOwned>(v: &Value, key: &str) -> Option<T> {
    v.get(key).and_then(|v| T::deserialize(v).ok())
}

fn entries<K: DeserializeOwned + Ord, T>(
    v: &Value,
    key: &str,
    map: impl Fn(&Value) -> T,
) -> BTreeMap<K, T> {
    v.get(key)
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter_map(|(k, v)| Some((K::deserialize(Value::String(k.clone())).ok()?, map(v))))
        .collect()
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "field", rename_all = "snake_case")]
pub enum RiskyField {
    StreamlinkExec { provider: Provider },
    StreamlinkPythonscript { provider: Provider },
    StreamlinkParams { provider: Provider },
    PlayerExec { player: String },
    PlayerArgs { player: String },
    WebbrowserExecutable,
    ChatExec { provider: ChatProvider },
    ChatArgs { provider: ChatProvider },
    ChatJar { provider: ChatProvider },
}

impl RiskyField {
    fn label(&self) -> String {
        match self {
            Self::StreamlinkExec {
                provider: Provider::Streamlink,
            } => "Streamlink executable".into(),
            Self::StreamlinkExec { .. } => "Python executable for Streamlink".into(),
            Self::StreamlinkPythonscript { .. } => "Streamlink Python script".into(),
            Self::StreamlinkParams { provider } => {
                format!("Custom Streamlink parameters ({})", provider.id())
            }
            Self::PlayerExec { player } => format!("Player executable ({player})"),
            Self::PlayerArgs { player } => format!("Player arguments ({player})"),
            Self::WebbrowserExecutable => "Web browser executable for Streamlink".into(),
            Self::ChatExec { provider } => format!("Chat executable ({})", provider.id()),
            Self::ChatArgs { provider } => format!("Chat arguments ({})", provider.id()),
            Self::ChatJar { provider } => format!("Chat .jar file ({})", provider.id()),
        }
    }

    fn slot<'a>(&self, s: &'a mut Settings) -> &'a mut Option<String> {
        let st = &mut s.streaming;
        match self {
            Self::StreamlinkExec { provider } => {
                &mut st.providers.entry(*provider).or_default().exec
            }
            Self::StreamlinkPythonscript { provider } => {
                &mut st.providers.entry(*provider).or_default().pythonscript
            }
            Self::StreamlinkParams { provider } => {
                &mut st.providers.entry(*provider).or_default().params
            }
            Self::PlayerExec { player } => &mut st.players.entry(player.clone()).or_default().exec,
            Self::PlayerArgs { player } => &mut st.players.entry(player.clone()).or_default().args,
            Self::WebbrowserExecutable => &mut st.webbrowser_executable,
            Self::ChatExec { provider } => &mut s.chat.providers.entry(*provider).or_default().exec,
            Self::ChatArgs { provider } => &mut s.chat.providers.entry(*provider).or_default().args,
            Self::ChatJar { provider } => &mut s.chat.providers.entry(*provider).or_default().jar,
        }
    }

    fn validate(&self, value: Option<&str>) -> Result<(), String> {
        if let Self::PlayerExec { player } | Self::PlayerArgs { player } = self
            && player != "default"
            && !PLAYERS.contains_key(player)
        {
            return Err(format!("unknown player {player}"));
        }
        match value {
            Some(v) if v.len() > MAX_VALUE => {
                Err(format!("the value is longer than {MAX_VALUE} bytes"))
            }
            Some(v) if v.contains('\0') => Err("the value contains a NUL character".into()),
            _ => Ok(()),
        }
    }

    pub fn confirm_text(&self, value: Option<&str>) -> String {
        let label = self.label();
        let mut text = match value {
            Some(value) => format!("{label} will be set to:\n\n{}", escape(value)),
            None => format!("{label} will be reset to the default."),
        };
        match self {
            Self::ChatArgs { .. }
                if value.is_some_and(|v| v.to_lowercase().contains("{token}")) =>
            {
                text.push_str(
                    "\n\nThese arguments pass your Twitch access token on the command line, \
                     where other programs on this computer can read it.",
                );
            }
            Self::ChatExec {
                provider: ChatProvider::Chatty | ChatProvider::ChattyStandalone,
            }
            | Self::ChatJar {
                provider: ChatProvider::Chatty | ChatProvider::ChattyStandalone,
            } if value.is_some() => {
                text.push_str(
                    "\n\nWhen you are logged in, this chat application gets your Twitch access \
                     token on the command line, where other programs on this computer can read it.",
                );
            }
            _ => {}
        }
        text.push_str("\n\nPress OK only if you made this change yourself.");
        text
    }
}

fn escape(value: &str) -> String {
    let mut out = String::new();
    let mut chars = value.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            ' ' => {
                let mut run = 1;
                while chars.next_if_eq(&' ').is_some() {
                    run += 1;
                }
                if run < 3 {
                    out.push_str(&" ".repeat(run));
                } else {
                    out.push_str(&format!("\u{2420}\u{d7}{run}"));
                }
            }
            '\n' => out.push_str(r"\n"),
            '\r' => out.push_str(r"\r"),
            '\t' => out.push_str(r"\t"),
            '\u{ad}'
            | '\u{61c}'
            | '\u{180e}'
            | '\u{200b}'..='\u{200f}'
            | '\u{2028}'..='\u{202f}'
            | '\u{2060}'..='\u{206f}'
            | '\u{feff}'
            | '\u{e0000}'..='\u{e007f}' => out.push_str(&format!("\\u{{{:04x}}}", u32::from(c))),
            c if c.is_control() || c.is_whitespace() => {
                out.push_str(&format!("\\u{{{:04x}}}", u32::from(c)));
            }
            c => out.push(c),
        }
    }
    out
}

fn merge_safe(stored: &Settings, new: Settings) -> Settings {
    let mut new = new.sanitize();
    let st = &stored.streaming;
    for (provider, data) in &mut new.streaming.providers {
        let old = st.providers.get(provider).cloned().unwrap_or_default();
        (data.exec, data.params, data.pythonscript) = (old.exec, old.params, old.pythonscript);
    }
    for (id, data) in &mut new.streaming.players {
        let old = st.players.get(id).cloned().unwrap_or_default();
        (data.exec, data.args) = (old.exec, old.args);
    }
    new.streaming
        .webbrowser_executable
        .clone_from(&st.webbrowser_executable);
    for (provider, data) in &mut new.chat.providers {
        let old = stored
            .chat
            .providers
            .get(provider)
            .cloned()
            .unwrap_or_default();
        (data.exec, data.args, data.jar) = (old.exec, old.args, old.jar);
    }
    new
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "status", rename_all = "lowercase")]
pub enum RiskyOutcome {
    Saved { settings: Settings },
    Cancelled,
}

pub fn load(path: &Path) -> Settings {
    load_strict(path).unwrap_or_else(|e| {
        log::warn!("{e}, using defaults");
        Settings::from_value(&Value::Null)
    })
}

fn load_strict(path: &Path) -> Result<Settings, String> {
    let value = match std::fs::read(path) {
        Ok(data) => serde_json::from_slice(&data)
            .map_err(|e| format!("Cannot parse {}: {e}", path.display()))?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Value::Null,
        Err(e) => return Err(format!("Cannot read {}: {e}", path.display())),
    };
    Ok(Settings::from_value(&value))
}

fn save(path: &Path, settings: &Settings) -> Result<(), String> {
    let error = |e: std::io::Error| format!("cannot write {}: {e}", path.display());
    let dir = path.parent().ok_or("invalid settings path")?;
    std::fs::create_dir_all(dir).map_err(error)?;
    let mut file = tempfile::Builder::new()
        .prefix(".launch.")
        .suffix(".tmp")
        .tempfile_in(dir)
        .map_err(error)?;
    serde_json::to_writer_pretty(&mut file, settings).map_err(|e| e.to_string())?;
    file.write_all(b"\n").map_err(error)?;
    file.as_file().sync_all().map_err(error)?;
    file.persist(path).map_err(|e| error(e.error))?;
    Ok(())
}

#[derive(Default)]
pub struct Store {
    file: Mutex<()>,
    dialog: tokio::sync::Mutex<Option<Instant>>,
}

impl Store {
    fn update(
        &self,
        path: &Path,
        f: impl FnOnce(Settings) -> Settings,
    ) -> Result<Settings, String> {
        let _guard = lock(&self.file);
        let settings = f(load_strict(path)?).sanitize();
        save(path, &settings)?;
        Ok(settings)
    }

    pub fn set_safe(&self, path: &Path, settings: Settings) -> Result<Settings, String> {
        self.update(path, |stored| merge_safe(&stored, settings))
    }

    pub async fn set_risky<F>(
        &self,
        path: &Path,
        field: &RiskyField,
        value: Option<String>,
        confirm: impl FnOnce(String) -> F,
    ) -> Result<RiskyOutcome, String>
    where
        F: Future<Output = bool>,
    {
        let value = value.filter(|v| !v.is_empty());
        field.validate(value.as_deref())?;
        let mut cancelled = self
            .dialog
            .try_lock()
            .map_err(|_| "Another launch setting confirmation is open".to_owned())?;
        if field.slot(&mut load_strict(path)?).as_deref() != value.as_deref() {
            if cancelled.is_some_and(|at| at.elapsed() < CANCEL_COOLDOWN) {
                return Err(
                    "A launch setting change was just cancelled, try again in a few seconds".into(),
                );
            }
            if !confirm(field.confirm_text(value.as_deref())).await {
                *cancelled = Some(Instant::now());
                return Ok(RiskyOutcome::Cancelled);
            }
        }
        log::info!("Launch setting changed: {}", field.label());
        let settings = self.update(path, |mut s| {
            *field.slot(&mut s) = value;
            s
        })?;
        Ok(RiskyOutcome::Saved { settings })
    }

    pub fn import(&self, path: &Path, legacy: &str) -> Result<bool, String> {
        let _guard = lock(&self.file);
        if path.exists() {
            log::info!(
                "Skipping the legacy launch settings import: {} exists",
                path.display()
            );
            return Ok(false);
        }
        let mut value: Value =
            serde_json::from_str(legacy).map_err(|e| format!("invalid legacy settings: {e}"))?;
        let record = value
            .pointer_mut("/settings/records/1")
            .and_then(Value::as_object_mut)
            .ok_or("the legacy settings have no record")?;
        migrate(record);
        let mut launch = Map::new();
        let mut streaming = record.remove("streaming").unwrap_or_default();
        if let (Some(map), Some(advanced)) = (streaming.as_object_mut(), record.get("advanced")) {
            map.insert("advanced".into(), advanced.clone());
        }
        launch.insert("streaming".into(), streaming);
        launch.insert("chat".into(), record.remove("chat").unwrap_or_default());
        save(path, &Settings::from_value(&Value::Object(launch)))?;
        Ok(true)
    }
}

fn object<'a>(map: &'a mut Map<String, Value>, key: &str) -> &'a mut Map<String, Value> {
    let value = map.entry(key).or_insert_with(|| Value::Object(Map::new()));
    if !value.is_object() {
        *value = Value::Object(Map::new());
    }
    value.as_object_mut().unwrap()
}

fn move_into(settings: &mut Map<String, Value>, fragment: &str, attributes: &[(&str, &str)]) {
    for (old, new) in attributes {
        if let Some(value) = settings.remove(*old) {
            object(settings, fragment).insert((*new).into(), value);
        }
    }
}

fn truthy_string(value: Option<&Value>) -> Value {
    match value {
        Some(Value::String(s)) if !s.is_empty() => Value::String(s.clone()),
        _ => Value::Null,
    }
}

fn migrate(settings: &mut Map<String, Value>) {
    if settings
        .get("qualities")
        .and_then(|q| q.get("source"))
        .is_some_and(Value::is_string)
    {
        settings.remove("qualities");
    }
    if let Some(Value::Object(providers)) = settings
        .get_mut("streaming")
        .and_then(|s| s.get_mut("providers"))
    {
        providers.retain(|key, _| !key.starts_with("livestreamer"));
    }
    move_into(
        settings,
        "streaming",
        &[
            ("streamprovider", "provider"),
            ("streamproviders", "providers"),
            ("quality", "quality"),
            ("qualities", "qualities"),
            ("player_no_close", "player_no_close"),
            ("hls_live_edge", "hls_live_edge"),
            ("hls_segment_threads", "hls_segment_threads"),
            ("retry_open", "retry_open"),
            ("retry_streams", "retry_streams"),
        ],
    );
    move_into(settings, "chat", &[("chat_method", "provider")]);
    let player = settings.remove("player");
    let player_params = settings.remove("player_params");
    let player_preset = settings.remove("player_preset");
    let streaming = object(settings, "streaming");
    if streaming
        .get("provider")
        .and_then(Value::as_str)
        .is_some_and(|p| p.starts_with("livestreamer"))
    {
        streaming.insert("provider".into(), "streamlink".into());
    }
    if let Some(quality) = streaming.get("quality") {
        let index = match quality {
            Value::String(_) if Quality::deserialize(quality).is_ok() => None,
            Value::String(id) => Some(id.parse().unwrap_or(0)),
            Value::Number(n) => Some(n.as_u64().map_or(0, |n| usize::try_from(n).unwrap_or(0))),
            _ => Some(0),
        };
        if let Some(index) = index {
            let quality = Quality::ALL.get(index).copied().unwrap_or_default();
            streaming.insert("quality".into(), serde_json::to_value(quality).unwrap());
        }
    }
    if let Some(Value::Object(providers)) = streaming.get_mut("providers")
        && let Some(streamlinkw) = providers.remove("streamlinkw")
    {
        if let Some(old) = providers.remove("streamlink") {
            providers.insert("streamlink-python".into(), old);
        }
        providers.insert("streamlink".into(), streamlinkw);
    }
    if streaming.get("provider").and_then(Value::as_str) == Some("streamlinkw") {
        streaming.insert("provider".into(), "streamlink".into());
    }
    if let Some(threads) = streaming.remove("hls_segment_threads") {
        streaming.insert("stream_segment_threads".into(), threads);
    }
    match player {
        Some(Value::String(exec)) => {
            streaming.insert("player".into(), "default".into());
            let players = object(streaming, "players");
            if !players.contains_key("default") {
                let exec = truthy_string(Some(&Value::String(exec)));
                let args = truthy_string(player_params.as_ref());
                players.insert(
                    "default".into(),
                    serde_json::json!({ "exec": exec, "args": args }),
                );
            }
        }
        Some(Value::Object(presets)) => {
            let players = object(streaming, "players");
            for (name, data) in presets {
                let player = object(players, &name);
                player.insert("exec".into(), truthy_string(data.get("exec")));
                player.insert("args".into(), truthy_string(data.get("args")));
                if let Some(Value::Object(params)) = data.get("params") {
                    player.extend(params.clone());
                }
            }
        }
        _ => {}
    }
    if let Some(Value::String(preset)) = player_preset {
        streaming.insert("player".into(), Value::String(preset));
    }
    let chat = object(settings, "chat");
    if matches!(
        chat.get("provider").and_then(Value::as_str),
        Some("default" | "msie")
    ) {
        chat.insert("provider".into(), "browser".into());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn import(legacy: Value) -> Settings {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("launch.json");
        let record = json!({ "settings": { "records": { "1": legacy } } });
        Store::default().import(&path, &record.to_string()).unwrap();
        load(&path)
    }

    #[test]
    fn defaults_match_the_legacy_settings() {
        let s = Settings::default().sanitize();
        assert_eq!(s.streaming.provider, Provider::Streamlink);
        assert_eq!(s.streaming.quality, Quality::Source);
        assert_eq!(s.streaming.player, "default");
        assert!(s.streaming.webbrowser && s.streaming.webbrowser_headless);
        assert_eq!(
            (
                s.streaming.hls_live_edge,
                s.streaming.stream_segment_threads,
                s.streaming.retry_open,
                s.streaming.retry_streams
            ),
            (3, 1, 1, 1)
        );
        assert!(s.streaming.players["vlc"].params["instance"]);
        assert!(!s.streaming.players["vlc"].params["minimal"]);
        assert_eq!(s.chat.provider, ChatProvider::Browser);
        assert_eq!(s.chat.providers.len(), 7);
        assert_eq!(Settings::from_value(&Value::Null), s);
    }

    #[test]
    fn sanitize_resets_invalid_values() {
        let mut s = Settings::default();
        s.streaming.hls_live_edge = 11;
        s.streaming.stream_segment_threads = 0;
        s.streaming.retry_open = 0;
        s.streaming.player = "foo".into();
        s.streaming.webbrowser_executable = Some("a\0b".into());
        s.streaming.qualities.insert(
            Quality::High,
            QualityData {
                quality: Some(" 720p60,best ".into()),
                exclude: Some("@/etc/passwd".into()),
            },
        );
        s.streaming.qualities.insert(
            Quality::Low,
            QualityData {
                quality: Some("--player=x".into()),
                exclude: Some(">360p30".into()),
            },
        );
        let s = s.sanitize().streaming;
        assert_eq!(
            (s.hls_live_edge, s.stream_segment_threads, s.retry_open),
            (3, 1, 1)
        );
        assert_eq!(s.player, "default");
        assert_eq!(s.webbrowser_executable, None);
        assert_eq!(
            s.qualities[&Quality::High].quality.as_deref(),
            Some("720p60,best")
        );
        assert_eq!(s.qualities[&Quality::High].exclude, None);
        assert_eq!(s.qualities[&Quality::Low].quality, None);
        assert_eq!(
            s.qualities[&Quality::Low].exclude.as_deref(),
            Some(">360p30")
        );
        let value = json!({ "streaming": { "hls_live_edge": "x", "low_latency": true, "players": { "mpv": { "close": 1, "minimal": true, "foo": true } } } });
        let s = Settings::from_value(&value).streaming;
        assert_eq!(s.hls_live_edge, 3);
        assert!(s.low_latency);
        assert!(s.players["mpv"].params["close"]);
        assert!(s.players["mpv"].params["minimal"]);
        assert!(!s.players["mpv"].params.contains_key("foo"));
    }

    fn risky(s: &mut Settings) {
        let st = &mut s.streaming;
        st.providers.entry(Provider::Streamlink).or_default().exec = Some("/evil".into());
        st.providers.entry(Provider::Streamlink).or_default().params = Some("--evil".into());
        st.providers
            .entry(Provider::StreamlinkPython)
            .or_default()
            .pythonscript = Some("/evil.py".into());
        st.players.entry("mpv".into()).or_default().exec = Some("/evil".into());
        st.players.entry("default".into()).or_default().args = Some("--evil".into());
        st.webbrowser_executable = Some("/evil".into());
        let chat = s.chat.providers.entry(ChatProvider::Chatty).or_default();
        (chat.exec, chat.args, chat.jar) = (
            Some("/evil".into()),
            Some("-evil".into()),
            Some("/evil.jar".into()),
        );
    }

    #[test]
    fn safe_set_never_changes_risky_fields() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("launch.json");
        let store = Store::default();
        let mut page = load(&path);
        risky(&mut page);
        page.streaming.low_latency = true;
        page.streaming
            .players
            .get_mut("mpv")
            .unwrap()
            .params
            .insert("close".into(), false);
        let saved = store.set_safe(&path, page).unwrap();
        assert_eq!(saved, load(&path));
        let mut expected = Settings::default().sanitize();
        expected.streaming.low_latency = true;
        expected
            .streaming
            .players
            .get_mut("mpv")
            .unwrap()
            .params
            .insert("close".into(), false);
        assert_eq!(saved, expected);
    }

    #[tokio::test]
    async fn risky_set_needs_the_native_confirmation() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("launch.json");
        let store = Store::default();
        let field = RiskyField::PlayerExec {
            player: "mpv".into(),
        };
        let value = Some("/usr/bin/mpv\n--evil".to_owned());
        let mut shown = None;
        let outcome = store
            .set_risky(&path, &field, value.clone(), |text| {
                shown = Some(text);
                async { false }
            })
            .await;
        assert_eq!(outcome, Ok(RiskyOutcome::Cancelled));
        assert!(!path.exists());
        assert!(
            store
                .set_risky(
                    &path,
                    &field,
                    value.clone(),
                    |_| -> std::future::Ready<bool> { panic!("dialog shown during the cooldown") }
                )
                .await
                .is_err()
        );
        *store.dialog.try_lock().unwrap() = None;
        assert_eq!(
            shown.unwrap(),
            "Player executable (mpv) will be set to:\n\n/usr/bin/mpv\\n--evil\n\n\
             Press OK only if you made this change yourself."
        );
        let mut other = load(&path);
        other.streaming.low_latency = true;
        store.set_safe(&path, other).unwrap();
        let outcome = store
            .set_risky(&path, &field, value.clone(), |_| async { true })
            .await
            .unwrap();
        let RiskyOutcome::Saved { settings } = outcome else {
            panic!("not saved");
        };
        assert_eq!(settings.streaming.players["mpv"].exec, value);
        assert!(settings.streaming.low_latency);
        assert_eq!(settings, load(&path));
        let unchanged = store
            .set_risky(&path, &field, value, |_| -> std::future::Ready<bool> {
                panic!("dialog shown")
            })
            .await;
        assert!(matches!(unchanged, Ok(RiskyOutcome::Saved { .. })));
        let bad = RiskyField::PlayerArgs {
            player: "foo".into(),
        };
        assert!(
            store
                .set_risky(&path, &bad, None, |_| async { true })
                .await
                .is_err()
        );
        assert!(
            store
                .set_risky(&path, &field, Some("a\0b".into()), |_| async { true })
                .await
                .is_err()
        );
        assert_eq!(
            std::fs::read_dir(dir.path()).unwrap().count(),
            1,
            "no temporary files left"
        );
    }

    #[tokio::test]
    async fn a_second_risky_set_fails_while_a_dialog_is_open() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("launch.json");
        let store = Store::default();
        let field = RiskyField::WebbrowserExecutable;
        let value = Some("/usr/bin/chromium".to_owned());
        let (tx, rx) = tokio::sync::oneshot::channel();
        let first = store.set_risky(&path, &field, value.clone(), move |_| async move {
            rx.await.unwrap_or(false)
        });
        let second = async {
            tokio::task::yield_now().await;
            let busy = store
                .set_risky(&path, &field, value.clone(), |_| async { true })
                .await;
            tx.send(false).unwrap();
            busy
        };
        let (first, busy) = tokio::join!(first, second);
        assert_eq!(first, Ok(RiskyOutcome::Cancelled));
        assert!(busy.is_err());
        assert!(!path.exists());
    }

    #[tokio::test]
    async fn a_corrupt_file_is_never_replaced() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("launch.json");
        std::fs::write(&path, "{ not json").unwrap();
        let store = Store::default();
        assert!(store.set_safe(&path, Settings::default()).is_err());
        let field = RiskyField::WebbrowserExecutable;
        assert!(
            store
                .set_risky(&path, &field, Some("/x".into()), |_| async { true })
                .await
                .is_err()
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{ not json");
        assert_eq!(load(&path), Settings::default().sanitize());
    }

    #[test]
    fn unknown_settings_keys_are_rejected() {
        let saved = serde_json::to_value(Settings::default().sanitize()).unwrap();
        assert_eq!(
            serde_json::from_value::<Settings>(saved).unwrap(),
            Settings::default().sanitize()
        );
        for value in [
            json!({ "streaming": { "lowLatency": true } }),
            json!({ "chat": { "providers": { "chatty": { "token": true } } } }),
            json!({ "streaming": { "providers": { "streamlink": { "path": "/x" } } } }),
            json!({ "streaming": { "qualities": { "high": { "q": "720p" } } } }),
            json!({ "chat": { "foo": 1 } }),
            json!({ "foo": {} }),
        ] {
            assert!(
                serde_json::from_value::<Settings>(value.clone()).is_err(),
                "{value}"
            );
        }
    }

    #[test]
    fn confirm_text_escapes_and_warns_about_the_token() {
        let field = RiskyField::ChatArgs {
            provider: ChatProvider::Custom,
        };
        let text = field.confirm_text(Some("--pass {TOKEN}\r\t\u{202e}x\u{7}"));
        assert!(text.starts_with(
            "Chat arguments (custom) will be set to:\n\n--pass {TOKEN}\\r\\t\\u{202e}x\\u{0007}\n\n\
             These arguments pass your Twitch access token"
        ));
        assert!(
            !field
                .confirm_text(Some("--channel {channel}"))
                .contains("token")
        );
        assert_eq!(
            RiskyField::WebbrowserExecutable.confirm_text(None),
            "Web browser executable for Streamlink will be reset to the default.\n\n\
             Press OK only if you made this change yourself."
        );
        let hidden = format!("a\u{2028}b\u{200b}c\u{a0}d\u{e0041}e{}f  g", " ".repeat(40));
        assert!(
            RiskyField::WebbrowserExecutable
                .confirm_text(Some(&hidden))
                .contains("a\\u{2028}b\\u{200b}c\\u{00a0}d\\u{e0041}e\u{2420}\u{d7}40f  g\n")
        );
        for provider in [ChatProvider::Chatty, ChatProvider::ChattyStandalone] {
            for field in [
                RiskyField::ChatExec { provider },
                RiskyField::ChatJar { provider },
            ] {
                assert!(field.confirm_text(Some("/x")).contains("access token"));
            }
        }
        let other = RiskyField::ChatExec {
            provider: ChatProvider::Chatterino,
        };
        assert!(!other.confirm_text(Some("/x")).contains("token"));
    }

    #[test]
    fn the_risky_field_shape_comes_from_the_page() {
        let field: RiskyField = serde_json::from_value(
            json!({ "field": "streamlink_params", "provider": "streamlink-python" }),
        )
        .unwrap();
        assert_eq!(
            field,
            RiskyField::StreamlinkParams {
                provider: Provider::StreamlinkPython
            }
        );
        assert!(serde_json::from_value::<RiskyField>(json!({ "field": "low_latency" })).is_err());
    }

    #[test]
    fn import_writes_only_once() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("launch.json");
        let store = Store::default();
        let record = |provider| {
            json!({ "settings": { "records": { "1": { "streaming": { "provider": provider } } } } })
                .to_string()
        };
        assert_eq!(store.import(&path, &record("streamlink-python")), Ok(true));
        assert_eq!(store.import(&path, &record("streamlink")), Ok(false));
        assert_eq!(load(&path).streaming.provider, Provider::StreamlinkPython);
        let other = dir.path().join("other.json");
        assert!(store.import(&other, "not json").is_err());
        assert!(store.import(&other, "{}").is_err());
        assert!(!other.exists());
    }

    #[test]
    fn imports_current_settings() {
        let s = import(json!({
            "advanced": true,
            "streaming": {
                "provider": "streamlink-python",
                "providers": {
                    "streamlink": { "exec": "/opt/streamlink", "params": "--foo", "pythonscript": null },
                    "streamlink-python": { "exec": null, "params": null, "pythonscript": "/opt/s.py" }
                },
                "quality": "high",
                "qualities": { "high": { "quality": "720p60", "exclude": "" } },
                "player": "mpv",
                "players": {
                    "default": { "exec": "", "args": "" },
                    "mpv": { "type": "settings-streaming-player-mpv", "exec": "/usr/bin/mpv", "args": "--x", "close": false }
                },
                "webbrowser_executable": "/usr/bin/chromium",
                "player_input": "http",
                "hls_live_edge": 5,
                "retry_streams": 0
            },
            "chat": {
                "provider": "chatty",
                "providers": { "chatty": { "type": "settings-chat-provider-chatty", "exec": "/usr/bin/java", "jar": "/opt/Chatty.jar", "instance": false, "url": "embed" } }
            }
        }));
        let st = &s.streaming;
        assert!(st.advanced);
        assert_eq!(st.provider, Provider::StreamlinkPython);
        assert_eq!(
            st.providers[&Provider::Streamlink].params.as_deref(),
            Some("--foo")
        );
        assert_eq!(
            st.providers[&Provider::StreamlinkPython]
                .pythonscript
                .as_deref(),
            Some("/opt/s.py")
        );
        assert_eq!(st.quality, Quality::High);
        assert_eq!(
            st.qualities[&Quality::High].quality.as_deref(),
            Some("720p60")
        );
        assert_eq!(st.qualities[&Quality::High].exclude, None);
        assert_eq!(st.player, "mpv");
        assert_eq!(st.players["default"].exec, None);
        assert_eq!(st.players["mpv"].exec.as_deref(), Some("/usr/bin/mpv"));
        assert!(!st.players["mpv"].params["close"]);
        assert!(!st.players["mpv"].params.contains_key("type"));
        assert_eq!(
            st.webbrowser_executable.as_deref(),
            Some("/usr/bin/chromium")
        );
        assert_eq!(st.player_input, PlayerInput::Http);
        assert_eq!((st.hls_live_edge, st.retry_streams), (5, 0));
        let chatty = &s.chat.providers[&ChatProvider::Chatty];
        assert_eq!(s.chat.provider, ChatProvider::Chatty);
        assert_eq!(chatty.jar.as_deref(), Some("/opt/Chatty.jar"));
        assert!(!chatty.instance && chatty.auth);
        assert_eq!(chatty.url, ChatUrl::Embed);
    }

    #[test]
    fn migrates_old_attributes() {
        let s = import(json!({
            "streamprovider": "streamlink-python",
            "streamproviders": { "streamlink-python": { "pythonscript": "/opt/s.py" } },
            "quality": 1,
            "player_no_close": true,
            "hls_live_edge": 4,
            "hls_segment_threads": 2,
            "retry_open": 10,
            "retry_streams": 3,
            "chat_method": "msie",
            "player": "/usr/bin/vlc",
            "player_params": "--x"
        }));
        let st = &s.streaming;
        assert_eq!(st.provider, Provider::StreamlinkPython);
        assert_eq!(
            st.providers[&Provider::StreamlinkPython]
                .pythonscript
                .as_deref(),
            Some("/opt/s.py")
        );
        assert_eq!(st.quality, Quality::High);
        assert!(st.player_no_close);
        assert_eq!(
            (
                st.hls_live_edge,
                st.stream_segment_threads,
                st.retry_open,
                st.retry_streams
            ),
            (4, 2, 10, 3)
        );
        assert_eq!(st.player, "default");
        assert_eq!(st.players["default"].exec.as_deref(), Some("/usr/bin/vlc"));
        assert_eq!(st.players["default"].args.as_deref(), Some("--x"));
        assert_eq!(s.chat.provider, ChatProvider::Browser);
    }

    #[test]
    fn migrates_old_player_presets_and_providers() {
        let s = import(json!({
            "player": {
                "default": { "exec": "foo", "args": "bar" },
                "mpv": { "params": { "close": false, "minimal": true } }
            },
            "player_preset": "mpv",
            "streaming": {
                "provider": "streamlinkw",
                "quality": "foo",
                "providers": {
                    "streamlink": { "exec": "foo", "params": "bar", "pythonscript": "baz" },
                    "streamlinkw": { "exec": "qux", "params": "quux", "pythonscript": null },
                    "livestreamer": { "exec": "x" }
                }
            },
            "chat": { "provider": "default" }
        }));
        let st = &s.streaming;
        assert_eq!(st.player, "mpv");
        assert_eq!(st.players["default"].exec.as_deref(), Some("foo"));
        assert_eq!(st.players["default"].args.as_deref(), Some("bar"));
        assert_eq!(st.players["mpv"].exec, None);
        assert!(!st.players["mpv"].params["close"]);
        assert!(st.players["mpv"].params["minimal"]);
        assert_eq!(st.provider, Provider::Streamlink);
        assert_eq!(st.quality, Quality::Source);
        let streamlink = &st.providers[&Provider::Streamlink];
        assert_eq!(
            (streamlink.exec.as_deref(), streamlink.params.as_deref()),
            (Some("qux"), Some("quux"))
        );
        let python = &st.providers[&Provider::StreamlinkPython];
        assert_eq!(python.pythonscript.as_deref(), Some("baz"));
        assert_eq!(s.chat.provider, ChatProvider::Browser);
        let s = import(json!({ "streaming": { "provider": "livestreamer" }, "quality": "3" }));
        assert_eq!(s.streaming.provider, Provider::Streamlink);
        assert_eq!(s.streaming.quality, Quality::Low);
    }

    #[test]
    fn a_bad_record_yields_defaults() {
        let s = import(json!({
            "streaming": { "provider": 5, "providers": [], "players": "x", "player": null, "hls_live_edge": -1 },
            "chat": "x",
            "player": null
        }));
        assert_eq!(s, Settings::default().sanitize());
    }
}
