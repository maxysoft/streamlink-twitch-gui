use std::path::PathBuf;

use serde::Deserialize;

use super::args::{Subst, substitute, substitute_quoted, tokenize};
use super::resolve::{CHAT, Check, Player, platform_list, which_fallback};
use super::settings::{ChatProvider, ChatProviderData, ChatUrl, PlayerInput, Quality, Streaming};

const MAX_METADATA: usize = 500;

pub fn valid_login(login: &str) -> bool {
    (1..=25).contains(&login.len())
        && login
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct StreamRequest {
    pub channel: String,
    pub quality: Option<Quality>,
    pub low_latency: Option<bool>,
    pub name: Option<String>,
    pub title: Option<String>,
    pub game: Option<String>,
    pub delay: Option<String>,
    pub started_at: Option<String>,
    pub viewers: Option<String>,
}

fn metadata(value: Option<&String>) -> Option<String> {
    value.map(|v| {
        v.chars()
            .filter(|c| c.is_whitespace() || !c.is_control())
            .take(MAX_METADATA)
            .collect()
    })
}

pub fn streamlink_args(
    s: &Streaming,
    custom: Option<&str>,
    player: &Player,
    request: &StreamRequest,
) -> Result<Vec<String>, String> {
    if !valid_login(&request.channel) {
        return Err(format!("invalid channel name: {:?}", request.channel));
    }
    let mut args = Vec::new();
    if s.advanced
        && let Some(custom) = custom
    {
        args.extend(tokenize(custom));
    }
    if request.low_latency.unwrap_or(s.low_latency) {
        args.push("--twitch-low-latency".into());
    }
    args.push(format!("--webbrowser={}", s.webbrowser));
    if s.webbrowser {
        if let Some(exec) = &s.webbrowser_executable {
            args.push(format!("--webbrowser-executable={exec}"));
        }
        args.push(format!("--webbrowser-headless={}", s.webbrowser_headless));
    }
    if let Some(exec) = &player.exec {
        args.push(format!("--player={exec}"));
    }
    if let Some(template) = &player.args {
        let values = [
            &request.name,
            &request.title,
            &request.game,
            &request.delay,
            &request.started_at,
            &request.viewers,
        ]
        .map(|v| metadata(v.as_ref()));
        let names: [&'static [&'static str]; 6] = [
            &["name", "channel", "channelname"],
            &["status", "title"],
            &["game", "gamename"],
            &["delay"],
            &["online", "since", "created"],
            &["viewers", "current"],
        ];
        let substs: Vec<Subst> = names
            .into_iter()
            .zip(&values)
            .map(|(names, value)| Subst {
                names,
                value: value.as_deref(),
            })
            .collect();
        let value = substitute_quoted(&substs, template);
        if !value.is_empty() {
            args.push(format!("--player-args={value}"));
        }
    }
    match s.player_input {
        PlayerInput::Stdin => {}
        PlayerInput::Fifo => args.push("--player-fifo".into()),
        PlayerInput::Http => args.push("--player-continuous-http".into()),
        PlayerInput::Passthrough => args.push("--player-passthrough=hls".into()),
    }
    if s.player_no_close {
        args.push("--player-no-close".into());
    }
    if s.advanced {
        args.push(format!("--hls-live-edge={}", s.hls_live_edge));
        args.push(format!(
            "--stream-segment-threads={}",
            s.stream_segment_threads
        ));
    }
    if s.retry_open > 0 {
        args.push(format!("--retry-open={}", s.retry_open));
    }
    if s.retry_streams > 0 {
        args.push(format!("--retry-streams={}", s.retry_streams));
    }
    let preset = request.quality.unwrap_or(s.quality);
    let (quality, exclude) = preset.preset();
    let custom = s.qualities.get(&preset);
    let quality = custom
        .and_then(|c| c.quality.clone())
        .unwrap_or_else(|| quality.into());
    let exclude = custom
        .and_then(|c| c.exclude.clone())
        .or_else(|| exclude.map(Into::into));
    if let Some(exclude) = exclude {
        args.push(format!("--stream-sorting-excludes={exclude}"));
    }
    args.extend([
        "--".into(),
        format!("https://twitch.tv/{}", request.channel),
        quality,
    ]);
    Ok(args)
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct ChatRequest {
    pub channel: String,
    pub user: Option<String>,
    pub token: Option<String>,
}

#[derive(Debug, PartialEq)]
pub enum ChatLaunch {
    Open(String),
    Spawn { exec: PathBuf, args: Vec<String> },
}

pub fn chat_url(kind: ChatUrl, channel: &str) -> String {
    match kind {
        ChatUrl::Default | ChatUrl::Popout => {
            format!("https://www.twitch.tv/popout/{channel}/chat")
        }
        ChatUrl::Embed => format!("https://www.twitch.tv/embed/{channel}/chat"),
    }
}

pub fn chat_command(
    provider: ChatProvider,
    data: &ChatProviderData,
    request: &ChatRequest,
) -> Result<ChatLaunch, String> {
    let channel = request.channel.as_str();
    if !valid_login(channel) || !request.user.as_deref().is_none_or(valid_login) {
        return Err("invalid channel or user name".into());
    }
    if request.token.as_deref().is_some_and(|t| {
        t.is_empty() || t.len() > 100 || !t.bytes().all(|b| b.is_ascii_alphanumeric())
    }) {
        return Err("invalid access token".into());
    }
    let url = chat_url(
        if provider.has("url") {
            data.url
        } else {
            ChatUrl::Default
        },
        channel,
    );
    if provider == ChatProvider::Browser {
        return Ok(ChatLaunch::Open(url));
    }
    let config = &CHAT[provider.id()];
    let exec = match &data.exec {
        Some(exec) => which_fallback(std::slice::from_ref(exec), &[], Check::Executable, false),
        None => which_fallback(
            &platform_list(&config.exec),
            &platform_list(&config.fallback),
            Check::Executable,
            false,
        ),
    }?;
    let (user, token) = (request.user.as_deref(), request.token.as_deref());
    let substs = [
        Subst {
            names: &["url"],
            value: Some(&url),
        },
        Subst {
            names: &["channel"],
            value: Some(channel),
        },
        Subst {
            names: &["user"],
            value: user,
        },
        Subst {
            names: &["token"],
            value: token,
        },
    ];
    let custom: Vec<String> = data
        .args
        .as_deref()
        .filter(|_| provider.has("args"))
        .map(|args| {
            tokenize(args)
                .iter()
                .map(|t| substitute(&substs, t))
                .collect()
        })
        .unwrap_or_default();
    let mut args = Vec::new();
    let chatty = |args: &mut Vec<String>| {
        if data.instance {
            args.push("-single".into());
        }
        args.extend(["-connect".into(), "-channel".into(), channel.into()]);
        if let (Some(user), Some(token), true) = (user, token, data.auth) {
            args.extend(["-user".into(), user.into(), "-token".into(), token.into()]);
        }
    };
    match provider {
        ChatProvider::Browser => unreachable!(),
        ChatProvider::Chromium | ChatProvider::Chrome => args.push(format!("--app={url}")),
        ChatProvider::Chatterino => args.extend(["--channels".into(), format!("t:{channel}")]),
        ChatProvider::Chatty => {
            let jar = match &data.jar {
                Some(jar) => which_fallback(std::slice::from_ref(jar), &[], Check::File, false),
                None => which_fallback(
                    &platform_list(&config.jar),
                    &platform_list(&config.jarfallback),
                    Check::File,
                    true,
                ),
            }?;
            args.extend(["-jar".into(), jar.to_string_lossy().into_owned()]);
            chatty(&mut args);
        }
        ChatProvider::ChattyStandalone => chatty(&mut args),
        ChatProvider::Custom => {}
    }
    args.extend(custom);
    Ok(ChatLaunch::Spawn { exec, args })
}

pub fn redact_token(args: &[String], token: Option<&str>) -> Vec<String> {
    crate::stream::redact(args)
        .into_iter()
        .map(|arg| match token {
            Some(token) if !token.is_empty() => arg.replace(token, "<redacted>"),
            _ => arg,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::super::args::shlex_split;
    use super::super::settings::{QualityData, Settings};
    use super::*;

    fn streaming() -> Streaming {
        Settings::default().sanitize().streaming
    }

    fn request(channel: &str) -> StreamRequest {
        StreamRequest {
            channel: channel.into(),
            ..StreamRequest::default()
        }
    }

    #[test]
    fn builds_the_default_streamlink_command() {
        assert_eq!(
            streamlink_args(
                &streaming(),
                Some("--foo"),
                &Player::default(),
                &request("foo_1")
            ),
            Ok(vec![
                "--webbrowser=true".into(),
                "--webbrowser-headless=true".into(),
                "--retry-open=1".into(),
                "--retry-streams=1".into(),
                "--".into(),
                "https://twitch.tv/foo_1".into(),
                "best".into(),
            ])
        );
    }

    #[test]
    fn builds_the_full_streamlink_command() {
        let mut s = streaming();
        s.advanced = true;
        s.webbrowser_executable = Some("/usr/bin/chromium".into());
        s.webbrowser_headless = false;
        s.player_input = PlayerInput::Passthrough;
        s.player_no_close = true;
        s.retry_streams = 0;
        s.qualities.insert(
            Quality::Low,
            QualityData {
                quality: Some("360p30,worst".into()),
                exclude: None,
            },
        );
        let player = Player {
            exec: Some("/usr/bin/mpv".into()),
            args: Some("--x \"--title={name} - {title}\"".into()),
        };
        let mut req = request("foo");
        req.quality = Some(Quality::Low);
        req.low_latency = Some(true);
        req.name = Some("Foo".into());
        req.title = Some("hi".into());
        assert_eq!(
            streamlink_args(&s, Some("--http-header \"A=b c\""), &player, &req).unwrap(),
            [
                "--http-header",
                "A=b c",
                "--twitch-low-latency",
                "--webbrowser=true",
                "--webbrowser-executable=/usr/bin/chromium",
                "--webbrowser-headless=false",
                "--player=/usr/bin/mpv",
                "--player-args=--x '--title=Foo - hi'",
                "--player-passthrough=hls",
                "--player-no-close",
                "--hls-live-edge=3",
                "--stream-segment-threads=1",
                "--retry-open=1",
                "--stream-sorting-excludes=>360p30",
                "--",
                "https://twitch.tv/foo",
                "360p30,worst",
            ]
        );
        s.webbrowser = false;
        s.advanced = false;
        s.player_input = PlayerInput::Fifo;
        let args =
            streamlink_args(&s, Some("--evil"), &Player::default(), &request("foo")).unwrap();
        assert!(args.contains(&"--webbrowser=false".into()));
        assert!(args.contains(&"--player-fifo".into()));
        assert!(
            !args
                .iter()
                .any(|a| a.starts_with("--webbrowser-") || a == "--evil")
        );
        s.player_input = PlayerInput::Http;
        let args = streamlink_args(&s, None, &Player::default(), &request("foo")).unwrap();
        assert!(args.contains(&"--player-continuous-http".into()));
    }

    #[test]
    fn twitch_metadata_stays_one_player_argument() {
        let player = Player {
            exec: Some("mpv".into()),
            args: Some("\"--title={title}\" --force-media-title={game} {name} --foo".into()),
        };
        for value in [
            "x\" --script=/tmp/x '; $(touch /tmp/pwned) `id` \\",
            "{filename} {playerinput} { } {{",
            "-v --script=x",
            "/play\n--input-ipc-server=/tmp/x\r\u{0}\u{7}",
            "'\"\\'\"",
        ] {
            let mut req = request("foo");
            (req.title, req.game, req.name) =
                (Some(value.into()), Some(value.into()), Some(value.into()));
            let args = streamlink_args(&streaming(), None, &player, &req).unwrap();
            let player_args = args
                .iter()
                .find_map(|a| a.strip_prefix("--player-args="))
                .unwrap();
            let clean: String = value
                .chars()
                .filter(|c| c.is_whitespace() || !c.is_control())
                .collect();
            let clean = clean.split_whitespace().collect::<Vec<_>>().join(" ");
            let split = shlex_split(&player_args.replace("{{", "{").replace("}}", "}"));
            assert_eq!(split.len(), 4, "{value:?}: {split:?}");
            assert_eq!(split[0], format!("--title={clean}"));
            assert_eq!(split[1], format!("--force-media-title={clean}"));
            assert_eq!(split[2].trim_start(), clean);
            assert!(!split[2].starts_with('-'));
            assert_eq!(split[3], "--foo");
            assert!(
                !player_args
                    .replace("{{", "")
                    .replace("}}", "")
                    .contains(['{', '}'])
            );
        }
    }

    #[test]
    fn rejects_invalid_channel_names() {
        for channel in [
            "",
            "-foo",
            "foo bar",
            "foo/../x",
            "a".repeat(26).as_str(),
            "føø",
            "--player=x",
        ] {
            assert!(
                streamlink_args(&streaming(), None, &Player::default(), &request(channel)).is_err(),
                "{channel}"
            );
        }
        assert!(valid_login(&"a".repeat(25)));
    }

    #[test]
    fn the_page_sends_only_stream_identity() {
        let req: StreamRequest = serde_json::from_value(serde_json::json!({
            "channel": "foo", "quality": "high", "lowLatency": true, "title": "t", "startedAt": "s"
        }))
        .unwrap();
        assert_eq!(req.quality, Some(Quality::High));
        for bad in [
            serde_json::json!({ "channel": "foo", "exec": "/bin/sh" }),
            serde_json::json!({ "channel": "foo", "quality": "--player=x" }),
            serde_json::json!({ "channel": "foo", "args": ["x"] }),
        ] {
            assert!(serde_json::from_value::<StreamRequest>(bad).is_err());
        }
    }

    #[cfg(unix)]
    mod chat {
        use super::*;
        use std::os::unix::fs::PermissionsExt;

        struct Fixture {
            _dir: tempfile::TempDir,
            exec: String,
            jar: String,
        }

        fn fixture() -> Fixture {
            let dir = tempfile::tempdir().unwrap();
            let exec = dir.path().join("chat");
            std::fs::write(&exec, "").unwrap();
            std::fs::set_permissions(&exec, std::fs::Permissions::from_mode(0o755)).unwrap();
            let jar = dir.path().join("Chatty.jar");
            std::fs::write(&jar, "").unwrap();
            let text = |p: PathBuf| p.to_string_lossy().into_owned();
            Fixture {
                exec: text(exec),
                jar: text(jar),
                _dir: dir,
            }
        }

        fn data(f: &Fixture) -> ChatProviderData {
            ChatProviderData {
                exec: Some(f.exec.clone()),
                ..ChatProviderData::default()
            }
        }

        fn session(user: Option<&str>, token: Option<&str>) -> ChatRequest {
            ChatRequest {
                channel: "baz".into(),
                user: user.map(Into::into),
                token: token.map(Into::into),
            }
        }

        fn args(
            provider: ChatProvider,
            data: &ChatProviderData,
            request: &ChatRequest,
        ) -> Vec<String> {
            match chat_command(provider, data, request).unwrap() {
                ChatLaunch::Spawn { args, .. } => args,
                ChatLaunch::Open(url) => panic!("opened {url}"),
            }
        }

        #[test]
        fn the_browser_opens_the_chat_url() {
            let mut data = ChatProviderData::default();
            for (url, expected) in [
                (ChatUrl::Default, "https://www.twitch.tv/popout/foo/chat"),
                (ChatUrl::Popout, "https://www.twitch.tv/popout/foo/chat"),
                (ChatUrl::Embed, "https://www.twitch.tv/embed/foo/chat"),
            ] {
                data.url = url;
                let request = ChatRequest {
                    channel: "foo".into(),
                    ..ChatRequest::default()
                };
                assert_eq!(
                    chat_command(ChatProvider::Browser, &data, &request),
                    Ok(ChatLaunch::Open(expected.into()))
                );
            }
        }

        #[test]
        fn custom_arguments_substitute_without_splitting() {
            let f = fixture();
            let mut data = data(&f);
            data.args = Some(
                "\"--url={url}\" --channel \"{channel}\" --user \"{user}\" --token \"{token}\""
                    .into(),
            );
            data.url = ChatUrl::Embed;
            assert_eq!(
                chat_command(
                    ChatProvider::Custom,
                    &data,
                    &session(Some("user"), Some("token"))
                ),
                Ok(ChatLaunch::Spawn {
                    exec: PathBuf::from(&f.exec),
                    args: [
                        "--url=https://www.twitch.tv/embed/baz/chat",
                        "--channel",
                        "baz",
                        "--user",
                        "user",
                        "--token",
                        "token"
                    ]
                    .map(String::from)
                    .to_vec()
                })
            );
            data.url = ChatUrl::Popout;
            assert_eq!(
                args(ChatProvider::Custom, &data, &session(None, None)),
                [
                    "--url=https://www.twitch.tv/popout/baz/chat",
                    "--channel",
                    "baz",
                    "--user",
                    "{user}",
                    "--token",
                    "{token}"
                ]
            );
        }

        #[test]
        fn chromium_opens_an_app_window() {
            let f = fixture();
            let mut data = data(&f);
            assert_eq!(
                args(ChatProvider::Chromium, &data, &session(None, None)),
                ["--app=https://www.twitch.tv/popout/baz/chat"]
            );
            data.args = Some("\"--user-data-dir=/qux/{channel}\"".into());
            data.url = ChatUrl::Embed;
            assert_eq!(
                args(ChatProvider::Chrome, &data, &session(None, None)),
                [
                    "--app=https://www.twitch.tv/embed/baz/chat",
                    "--user-data-dir=/qux/baz"
                ]
            );
        }

        #[test]
        fn chatterino_joins_the_channel() {
            let f = fixture();
            let mut data = data(&f);
            data.args = Some("--ignored".into());
            assert_eq!(
                args(ChatProvider::Chatterino, &data, &session(None, None)),
                ["--channels", "t:baz"]
            );
        }

        #[test]
        fn chatty_passes_the_login_only_when_enabled() {
            let f = fixture();
            let mut data = data(&f);
            data.jar = Some(f.jar.clone());
            data.args = Some("-cd".into());
            let logged_in = session(Some("user"), Some("token"));
            assert_eq!(
                args(ChatProvider::Chatty, &data, &logged_in),
                [
                    "-jar", &f.jar, "-single", "-connect", "-channel", "baz", "-user", "user",
                    "-token", "token", "-cd"
                ]
            );
            data.instance = false;
            assert_eq!(
                args(ChatProvider::Chatty, &data, &session(None, None)),
                ["-jar", &f.jar, "-connect", "-channel", "baz", "-cd"]
            );
            data.instance = true;
            data.auth = false;
            assert_eq!(
                args(ChatProvider::ChattyStandalone, &data, &logged_in),
                ["-single", "-connect", "-channel", "baz", "-cd"]
            );
            data.auth = true;
            assert_eq!(
                args(ChatProvider::ChattyStandalone, &data, &logged_in),
                [
                    "-single", "-connect", "-channel", "baz", "-user", "user", "-token", "token",
                    "-cd"
                ]
            );
            data.jar = Some(format!("{}.missing", f.jar));
            assert!(chat_command(ChatProvider::Chatty, &data, &logged_in).is_err());
        }

        #[test]
        fn rejects_untrusted_chat_input() {
            let f = fixture();
            let data = data(&f);
            for request in [
                ChatRequest {
                    channel: "--foo".into(),
                    ..ChatRequest::default()
                },
                session(Some("a b"), Some("token")),
                session(Some("user"), Some("tok en")),
                session(Some("user"), Some("")),
            ] {
                assert!(chat_command(ChatProvider::Custom, &data, &request).is_err());
            }
            let missing = ChatProviderData::default();
            assert!(chat_command(ChatProvider::Custom, &missing, &session(None, None)).is_err());
        }

        #[test]
        fn logs_never_show_the_token() {
            let args = ["-p".into(), "oauth:abc123".into(), "--x=abc123".into()];
            assert_eq!(
                redact_token(&args, Some("abc123")),
                ["-p", "oauth:<redacted>", "--x=<redacted>"]
            );
        }
    }
}
