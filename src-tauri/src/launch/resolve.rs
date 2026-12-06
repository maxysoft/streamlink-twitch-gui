use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::LazyLock;
use std::time::Duration;

use regex::{Regex, RegexBuilder};
use serde::Deserialize;
use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, BufReader as AsyncBufReader};
use tokio::process::Command;

use super::settings::{PlayerData, Provider, ProviderData};

const MAX_OUTPUT: u64 = 64 * 1024;

pub const PLATFORM: &str = if cfg!(windows) {
    "win32"
} else if cfg!(target_os = "macos") {
    "darwin"
} else {
    "linux"
};

#[derive(Deserialize)]
pub struct StreamingConfig {
    validation: Validation,
    providers: BTreeMap<String, ProviderConfig>,
}

#[derive(Deserialize)]
struct Validation {
    timeout: u64,
    providers: BTreeMap<String, VersionCheck>,
}

#[derive(Deserialize)]
struct VersionCheck {
    version: String,
    regexp: String,
}

#[derive(Deserialize)]
pub struct ProviderConfig {
    #[serde(rename = "type")]
    kind: String,
    exec: Value,
    fallback: Value,
    python: Option<String>,
    #[serde(default)]
    pythonscript: Value,
    #[serde(default)]
    pythonscriptfallback: Value,
}

#[derive(Deserialize)]
pub struct PlayerConfig {
    exec: Value,
    #[serde(default)]
    fallback: Value,
    pub params: Vec<PlayerParam>,
}

#[derive(Deserialize)]
pub struct PlayerParam {
    pub name: String,
    #[serde(rename = "type")]
    kind: String,
    pub default: Value,
    args: Value,
}

#[derive(Deserialize)]
pub struct ChatConfig {
    #[serde(default)]
    pub exec: Value,
    #[serde(default)]
    pub fallback: Value,
    #[serde(default)]
    pub jar: Value,
    #[serde(default)]
    pub jarfallback: Value,
    pub attributes: Vec<ChatAttribute>,
}

#[derive(Deserialize)]
pub struct ChatAttribute {
    pub name: String,
}

pub static STREAMING: LazyLock<StreamingConfig> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../src/config/streaming.json")).unwrap()
});
pub static PLAYERS: LazyLock<BTreeMap<String, PlayerConfig>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../src/config/players.json")).unwrap()
});
pub static CHAT: LazyLock<BTreeMap<String, ChatConfig>> =
    LazyLock::new(|| serde_json::from_str(include_str!("../../../src/config/chat.json")).unwrap());

pub fn platform_list(value: &Value) -> Vec<String> {
    let value = value.get(PLATFORM).unwrap_or(value);
    match value {
        Value::String(s) => vec![s.clone()],
        Value::Array(items) => items
            .iter()
            .filter_map(|s| s.as_str().map(str::to_owned))
            .collect(),
        _ => Vec::new(),
    }
}

#[derive(Clone, Copy, PartialEq)]
pub enum Check {
    Executable,
    File,
}

fn stat(path: &Path, check: Check) -> Option<PathBuf> {
    let meta = std::fs::metadata(path).ok()?;
    #[cfg(unix)]
    let executable = std::os::unix::fs::PermissionsExt::mode(&meta.permissions()) & 0o111 != 0;
    #[cfg(not(unix))]
    let executable = true;
    (meta.is_file() && (check == Check::File || executable))
        .then(|| std::path::absolute(path).ok())
        .flatten()
}

pub fn which(name: &str, check: Check) -> Result<PathBuf, String> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    which_in(
        name,
        &std::env::split_paths(&path).collect::<Vec<_>>(),
        check,
    )
}

fn which_in(name: &str, paths: &[PathBuf], check: Check) -> Result<PathBuf, String> {
    if name.is_empty() {
        return Err("Missing file".into());
    }
    let found = if name.contains('/') || name.contains(std::path::MAIN_SEPARATOR) {
        stat(Path::new(name), check)
    } else {
        paths
            .iter()
            .filter(|dir| dir.is_absolute())
            .find_map(|dir| stat(&dir.join(name), check))
    };
    found.ok_or_else(|| format!("Could not find {name}"))
}

pub fn which_fallback(
    names: &[String],
    fallback: &[String],
    check: Check,
    fallback_only: bool,
) -> Result<PathBuf, String> {
    if names.iter().all(String::is_empty) {
        return Err("Missing executable name".into());
    }
    if !fallback_only && let Some(path) = names.iter().find_map(|name| which(name, check).ok()) {
        return Ok(path);
    }
    fallback
        .iter()
        .filter_map(|dir| resolve_path(dir))
        .flat_map(|dir| names.iter().map(move |name| dir.join(name)))
        .find_map(|path| stat(&path, check))
        .ok_or_else(|| "Executables were not found".into())
}

static ENV_VAR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(if cfg!(windows) {
        "%([^%]+)%"
    } else {
        r"\$([A-Z_]+)"
    })
    .unwrap()
});

fn resolve_path(path: &str) -> Option<PathBuf> {
    let path = PathBuf::from(&*ENV_VAR.replace_all(path, |c: &regex::Captures| {
        std::env::var(&c[1]).unwrap_or_default()
    }));
    path.is_absolute().then_some(path)
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Exec {
    pub exec: Option<PathBuf>,
    pub params: Option<Vec<String>>,
    pub env: Vec<(String, String)>,
}

static SHEBANG_ENV: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"^#!/usr/bin/env\s+(?:-S\s+)?(?:'(\S+)'|"(\S+)"|(\S+))((?:\s+-\S*)*)$"#).unwrap()
});
static SHEBANG: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"^#!(?:'(.+?)'|"(.+?)"|(.+?))((?:\s+-\S*)*)$"#).unwrap());
static BASH_WRAPPER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"^(PYTHONPATH)="([^"]+)"\s+exec\s+"([^"]+)"\s+"\$@"\s*$"#).unwrap()
});

fn parse_shebang(line: &str) -> Option<(String, Vec<String>)> {
    let line = line.trim();
    let c = SHEBANG_ENV
        .captures(line)
        .or_else(|| SHEBANG.captures(line))?;
    let shebang = (1..=3).find_map(|i| c.get(i))?.as_str().trim().to_owned();
    let flags = c[4].split_whitespace().map(str::to_owned).collect();
    (!shebang.is_empty()).then_some((shebang, flags))
}

fn read_lines(file: &Path) -> Vec<String> {
    let Ok(file) = std::fs::File::open(file) else {
        return Vec::new();
    };
    BufReader::new(file.take(64 * 1024))
        .split(b'\n')
        .take(2)
        .map_while(Result::ok)
        .map(|line| String::from_utf8_lossy(&line).into_owned())
        .collect()
}

fn split_last(path: &str, windows: bool) -> (&str, &str) {
    let index = if windows {
        path.rfind(['\\', '/'])
    } else {
        path.rfind('/')
    };
    index.map_or(("", path), |i| (&path[..i], &path[i + 1..]))
}

pub fn pythonscript_interpreter(
    file: &Path,
    config: &ProviderConfig,
    custom_exec: bool,
    recursion: bool,
) -> Result<Exec, String> {
    let lines = read_lines(file);
    let shebang = lines.first().and_then(|line| parse_shebang(line));
    if let Some((shebang, _)) = &shebang
        && shebang.ends_with("bash")
    {
        let wrapper = lines.get(1).and_then(|line| BASH_WRAPPER.captures(line));
        return match wrapper {
            Some(c) if recursion => {
                let script = c[3].to_owned();
                let inner =
                    pythonscript_interpreter(Path::new(&script), config, custom_exec, false)?;
                Ok(Exec {
                    exec: inner.exec,
                    params: inner.params.or_else(|| Some(vec![script])),
                    env: vec![(c[1].to_owned(), c[2].to_owned())],
                })
            }
            _ if custom_exec => Ok(Exec::default()),
            _ => Err("Invalid python script".into()),
        };
    }
    let Some((shebang, flags)) = shebang else {
        return if custom_exec {
            Ok(Exec::default())
        } else {
            Err("Invalid python script".into())
        };
    };
    let fallback = platform_list(&config.fallback);
    let exec = if cfg!(windows) {
        let (dir, name) = split_last(&shebang, true);
        which_fallback(
            &platform_list(&config.exec),
            &[dir.to_owned()],
            Check::Executable,
            true,
        )
        .or_else(|_| which_fallback(&[name.to_owned()], &fallback, Check::Executable, false))
    } else {
        which_fallback(&[shebang], &fallback, Check::Executable, false)
    }?;
    let params = (!flags.is_empty() && !custom_exec).then(|| {
        let mut params = flags;
        params.push(file.to_string_lossy().into_owned());
        params
    });
    Ok(Exec {
        exec: Some(exec),
        params,
        env: Vec::new(),
    })
}

fn non_empty(value: Option<&String>) -> Option<&str> {
    value.map(String::as_str).filter(|s| !s.is_empty())
}

pub fn resolve_provider(provider: Provider, data: &ProviderData) -> Result<Exec, String> {
    let config = &STREAMING.providers[provider.id()];
    let user_exec = non_empty(data.exec.as_ref());
    if user_exec.is_none() && platform_list(&config.exec).is_empty() {
        return Err("Missing executable name for streaming provider".into());
    }
    let mut exec = Exec::default();
    if config.python.is_some() {
        let script = non_empty(data.pythonscript.as_ref())
            .map(str::to_owned)
            .or_else(|| platform_list(&config.pythonscript).into_iter().next())
            .ok_or("Missing python script for streaming provider")?;
        let script = which_fallback(
            &[script],
            &platform_list(&config.pythonscriptfallback),
            Check::File,
            false,
        )
        .map_err(|e| format!("Couldn't find python script: {e}"))?;
        exec.params = Some(vec![script.to_string_lossy().into_owned()]);
        let found = pythonscript_interpreter(&script, config, user_exec.is_some(), true)
            .map_err(|e| format!("Couldn't validate python script: {e}"))?;
        exec.exec = found.exec.or(exec.exec);
        exec.params = found.params.or(exec.params);
        if !found.env.is_empty() {
            exec.env = found.env;
        }
    }
    let found = match user_exec {
        Some(user_exec) => Some(which_fallback(
            &[user_exec.to_owned()],
            &[],
            Check::Executable,
            false,
        )),
        None if exec.exec.is_none() => Some(which_fallback(
            &platform_list(&config.exec),
            &platform_list(&config.fallback),
            Check::Executable,
            false,
        )),
        None => None,
    };
    if let Some(found) = found {
        let python = if config.python.is_some() {
            "python "
        } else {
            ""
        };
        exec.exec = Some(found.map_err(|e| format!("Couldn't find {python}executable: {e}"))?);
    }
    Ok(exec)
}

pub async fn validate_provider(exec: &Exec, provider: Provider) -> Result<String, String> {
    let config = &STREAMING.providers[provider.id()];
    let check = STREAMING
        .validation
        .providers
        .get(&config.kind)
        .ok_or("Missing provider validation data")?;
    let timeout = Duration::from_millis(STREAMING.validation.timeout);
    let version = tokio::time::timeout(timeout, version(exec, &check.regexp))
        .await
        .map_err(|_| "Timeout".to_owned())??;
    if semver(&version) < semver(&check.version) {
        return Err(format!(
            "Streamlink {version} is too old, {} or newer is required",
            check.version
        ));
    }
    Ok(version)
}

fn semver(version: &str) -> Vec<u64> {
    version.split('.').map(|n| n.parse().unwrap_or(0)).collect()
}

async fn version(exec: &Exec, regexp: &str) -> Result<String, String> {
    let regexp = RegexBuilder::new(regexp)
        .case_insensitive(true)
        .build()
        .map_err(|e| e.to_string())?;
    let program = exec.exec.as_ref().ok_or("Missing executable")?;
    let mut command = Command::new(program);
    command
        .args(exec.params.iter().flatten())
        .arg("--version")
        .envs(exec.env.iter().map(|(k, v)| (k, v)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(crate::stream::CREATE_NO_WINDOW);
    let mut child = command.spawn().map_err(|e| e.to_string())?;
    let mut stdout = AsyncBufReader::new(child.stdout.take().unwrap().take(MAX_OUTPUT)).lines();
    let mut stderr = AsyncBufReader::new(child.stderr.take().unwrap().take(MAX_OUTPUT)).lines();
    let mut lines = Vec::new();
    let (mut out_open, mut err_open) = (true, true);
    while out_open || err_open {
        let line = tokio::select! {
            line = stdout.next_line(), if out_open => {
                let line = line.unwrap_or(None);
                out_open = line.is_some();
                line
            }
            line = stderr.next_line(), if err_open => {
                let line = line.unwrap_or(None);
                err_open = line.is_some();
                line
            }
        };
        let Some(line) = line else { continue };
        if let Some(version) = regexp.captures(&line).and_then(|c| c.get(1)) {
            return Ok(version.as_str().to_owned());
        }
        if lines.len() < 20 {
            lines.push(line.chars().take(500).collect::<String>());
        }
    }
    let status = child.wait().await.map_err(|e| e.to_string())?;
    match status.code() {
        Some(0) => Err(format!(
            "Invalid version check output: {}",
            lines.join("\n")
        )),
        Some(code) => Err(format!("Exit code {code}")),
        None => Err("Exit code null".into()),
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Player {
    pub exec: Option<String>,
    pub args: Option<String>,
}

pub fn resolve_player(
    player: &str,
    players: &BTreeMap<String, PlayerData>,
) -> Result<Player, String> {
    if player == "default" {
        let data = players.get("default");
        let exec = data
            .and_then(|d| non_empty(d.exec.as_ref()))
            .map(str::to_owned);
        let args = exec
            .as_ref()
            .and(data.and_then(|d| non_empty(d.args.as_ref())))
            .map(str::to_owned);
        return Ok(Player { exec, args });
    }
    let invalid = || format!("Invalid player profile: {player}");
    let config = PLAYERS.get(player).ok_or_else(invalid)?;
    let data = players.get(player).ok_or_else(invalid)?;
    let names = match non_empty(data.exec.as_ref()) {
        Some(exec) => vec![exec.to_owned()],
        None => platform_list(&config.exec),
    };
    if names.is_empty() {
        return Err("Missing player executable name".into());
    }
    let exec = which_fallback(
        &names,
        &platform_list(&config.fallback),
        Check::Executable,
        false,
    )
    .map_err(|_| "Couldn't find player executable".to_owned())?;
    let args = player_args(config, data)
        .ok_or_else(|| "Error while generating player parameters".to_owned())?;
    Ok(Player {
        exec: Some(exec.to_string_lossy().into_owned()),
        args: Some(args),
    })
}

fn player_args(config: &PlayerConfig, data: &PlayerData) -> Option<String> {
    let mut args: Vec<&str> = non_empty(data.args.as_ref()).into_iter().collect();
    for param in &config.params {
        if param.kind != "boolean" {
            return None;
        }
        let value = match &param.args {
            Value::Object(map) => map.get(PLATFORM).and_then(Value::as_str),
            value => value.as_str(),
        };
        if let Some(value) = value
            && data.params.get(&param.name).copied().unwrap_or(false)
        {
            args.push(value);
        }
    }
    Some(args.join(" "))
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn file(dir: &Path, name: &str, content: &str, mode: u32) -> PathBuf {
        let path = dir.join(name);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, content).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(mode)).unwrap();
        path
    }

    fn s(items: &[&str]) -> Vec<String> {
        items.iter().map(|&s| s.to_owned()).collect()
    }

    fn text(path: &Path) -> String {
        path.to_string_lossy().into_owned()
    }

    fn provider_config(dir: &Path) -> ProviderConfig {
        serde_json::from_value(serde_json::json!({
            "type": "streamlink",
            "python": ">=3.6",
            "exec": "python",
            "fallback": text(&dir.join("fallback")),
        }))
        .unwrap()
    }

    #[test]
    fn which_checks_paths_and_names() {
        let dir = tempfile::tempdir().unwrap();
        let (a, b) = (dir.path().join("a"), dir.path().join("b"));
        assert_eq!(which_in("", &[], Check::File), Err("Missing file".into()));
        let paths = [a.clone(), b.clone()];
        assert_eq!(
            which_in("foo", &paths, Check::File),
            Err("Could not find foo".into())
        );
        let in_b = file(&b, "foo", "", 0o644);
        assert_eq!(which_in("foo", &paths, Check::File), Ok(in_b.clone()));
        let in_a = file(&a, "foo", "", 0o644);
        assert_eq!(which_in("foo", &paths, Check::File), Ok(in_a));
        assert_eq!(which_in(&text(&in_b), &[], Check::File), Ok(in_b.clone()));
        assert!(which_in(&text(&in_b), &[], Check::Executable).is_err());
        assert!(which_in("foo", &[dir.path().to_owned()], Check::File).is_err());
    }

    #[test]
    fn which_fallback_tries_names_then_fallback_dirs() {
        let dir = tempfile::tempdir().unwrap();
        let fallback = [text(&dir.path().join("A")), text(&dir.path().join("B"))];
        assert_eq!(
            which_fallback(&[], &fallback, Check::Executable, false),
            Err("Missing executable name".into())
        );
        let missing = s(&["stgui-missing-a", "stgui-missing-b"]);
        assert_eq!(
            which_fallback(&missing, &fallback, Check::Executable, false),
            Err("Executables were not found".into())
        );
        let found = file(&dir.path().join("B"), "stgui-missing-b", "", 0o755);
        file(&dir.path().join("A"), "stgui-missing-a", "", 0o644);
        assert_eq!(
            which_fallback(&missing, &fallback, Check::Executable, true),
            Ok(found)
        );
        let absolute = text(&file(dir.path(), "abs", "", 0o755));
        assert_eq!(
            which_fallback(
                std::slice::from_ref(&absolute),
                &[],
                Check::Executable,
                false
            ),
            Ok(PathBuf::from(&absolute))
        );
        assert!(which_fallback(&[absolute], &[], Check::Executable, true).is_err());
        let sh = which_fallback(&s(&["sh"]), &[], Check::Executable, false).unwrap();
        assert!(sh.is_absolute());
    }

    #[test]
    fn relative_and_empty_search_dirs_are_skipped() {
        assert!(
            Path::new("Cargo.toml").is_file(),
            "cargo runs tests in the crate dir"
        );
        let cwd = [PathBuf::new(), PathBuf::from(".")];
        assert!(which_in("Cargo.toml", &cwd, Check::File).is_err());
        let relative = [PathBuf::from("tests/fixtures")];
        assert!(which_in("fake-streamlink", &relative, Check::Executable).is_err());
        assert!(
            which_fallback(
                &s(&["fake-streamlink"]),
                &s(&["", ".", "tests/fixtures"]),
                Check::Executable,
                true
            )
            .is_err()
        );
        assert!(which_in("tests/fixtures/fake-streamlink", &[], Check::Executable).is_ok());
    }

    type Case = (
        &'static str,
        Option<(&'static str, &'static [&'static str])>,
    );

    #[test]
    fn parses_shebangs() {
        let cases: [Case; 8] = [
            (
                "#!/usr/bin/python3 -sP",
                Some(("/usr/bin/python3", &["-sP"])),
            ),
            (
                "#!/usr/bin/env -S python3 -s -E",
                Some(("python3", &["-s", "-E"])),
            ),
            (
                "#!/usr/bin/python3 -sP \r",
                Some(("/usr/bin/python3", &["-sP"])),
            ),
            ("#!/usr/bin/env foo", Some(("foo", &[]))),
            ("#!\"C:\\foo\\bar\\baz\"", Some(("C:\\foo\\bar\\baz", &[]))),
            ("#!/bin/bash        ", Some(("/bin/bash", &[]))),
            ("foo", None),
            ("", None),
        ];
        for (line, expected) in cases {
            let expected = expected.map(|(shebang, flags)| (shebang.to_owned(), s(flags)));
            assert_eq!(parse_shebang(line), expected, "{line}");
        }
        assert_eq!(split_last(r"C:\foo\bar\baz", true), (r"C:\foo\bar", "baz"));
        assert_eq!(split_last("/foo/bar", false), ("/foo", "bar"));
    }

    #[test]
    fn finds_the_pythonscript_interpreter() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        let config = provider_config(d);
        let python = file(d, "bin/python3", "", 0o755);
        let invalid = Err("Invalid python script".to_owned());
        for content in ["", "foo\n\n\n"] {
            let script = file(d, "script", content, 0o644);
            assert_eq!(
                pythonscript_interpreter(&script, &config, false, true),
                invalid
            );
        }
        assert_eq!(
            pythonscript_interpreter(&d.join("none"), &config, false, true),
            invalid
        );
        let script = file(d, "script", "foo\n", 0o644);
        assert_eq!(
            pythonscript_interpreter(&script, &config, true, true),
            Ok(Exec::default())
        );
        let s1 = file(d, "s1", &format!("#!{} -sP\n", python.display()), 0o644);
        let expected = |params: Option<Vec<String>>, env: Vec<(String, String)>| {
            Ok(Exec {
                exec: Some(python.clone()),
                params,
                env,
            })
        };
        assert_eq!(
            pythonscript_interpreter(&s1, &config, false, true),
            expected(Some(vec!["-sP".into(), text(&s1)]), vec![])
        );
        assert_eq!(
            pythonscript_interpreter(&s1, &config, true, true),
            expected(None, vec![])
        );
        file(d, "fallback/python9", "", 0o755);
        let env_script = file(d, "s2", "#!/usr/bin/env -S python9 -s -E\n", 0o644);
        assert_eq!(
            pythonscript_interpreter(&env_script, &config, false, true)
                .unwrap()
                .params,
            Some(vec!["-s".into(), "-E".into(), text(&env_script)])
        );
        let wrapper = |name, target: &Path, shebang| {
            let content = format!(
                "{shebang}\nPYTHONPATH=\"foobar\" exec \"{}\" \"$@\"\n",
                target.display()
            );
            file(d, name, &content, 0o644)
        };
        let env = vec![("PYTHONPATH".to_owned(), "foobar".to_owned())];
        let w1 = wrapper("w1", &s1, "#!/bin/bash        ");
        assert_eq!(
            pythonscript_interpreter(&w1, &config, false, true),
            expected(Some(vec!["-sP".into(), text(&s1)]), env.clone())
        );
        let plain = file(d, "plain", &format!("#!{}\n", python.display()), 0o644);
        let w2 = wrapper("w2", &plain, "#!/usr/bin/env bash");
        assert_eq!(
            pythonscript_interpreter(&w2, &config, false, true),
            expected(Some(vec![text(&plain)]), env)
        );
        let w3 = wrapper("w3", &w2, "#!/usr/bin/env bash");
        assert_eq!(pythonscript_interpreter(&w3, &config, false, true), invalid);
        let malformed = file(d, "w4", "#!/usr/bin/env bash\nnot a wrapper\n", 0o644);
        assert_eq!(
            pythonscript_interpreter(&malformed, &config, false, true),
            invalid
        );
    }

    #[test]
    fn resolves_the_provider() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        let data = |exec: Option<&Path>, pythonscript: Option<&Path>| ProviderData {
            exec: exec.map(text),
            pythonscript: pythonscript.map(text),
            params: None,
        };
        let none = d.join("none");
        assert_eq!(
            resolve_provider(Provider::Streamlink, &data(Some(&none), None)),
            Err("Couldn't find executable: Executables were not found".into())
        );
        let custom = file(d, "custom/streamlink", "", 0o755);
        assert_eq!(
            resolve_provider(Provider::Streamlink, &data(Some(&custom), None)),
            Ok(Exec {
                exec: Some(custom.clone()),
                ..Exec::default()
            })
        );
        let python = file(d, "bin/python3", "", 0o755);
        let script = file(
            d,
            "bin/streamlink",
            &format!("#!{}\n", python.display()),
            0o644,
        );
        assert_eq!(
            resolve_provider(Provider::StreamlinkPython, &data(None, Some(&script))),
            Ok(Exec {
                exec: Some(python),
                params: Some(vec![text(&script)]),
                env: vec![],
            })
        );
        assert_eq!(
            resolve_provider(
                Provider::StreamlinkPython,
                &data(Some(&custom), Some(&script))
            ),
            Ok(Exec {
                exec: Some(custom.clone()),
                params: Some(vec![text(&script)]),
                env: vec![],
            })
        );
        assert_eq!(
            resolve_provider(
                Provider::StreamlinkPython,
                &data(Some(&none), Some(&script))
            ),
            Err("Couldn't find python executable: Executables were not found".into())
        );
        assert_eq!(
            resolve_provider(Provider::StreamlinkPython, &data(None, Some(&none))),
            Err("Couldn't find python script: Executables were not found".into())
        );
        let invalid = file(d, "invalid", "nothing", 0o644);
        assert_eq!(
            resolve_provider(Provider::StreamlinkPython, &data(None, Some(&invalid))),
            Err("Couldn't validate python script: Invalid python script".into())
        );
    }

    #[test]
    fn resolves_the_default_player_profile() {
        let mut players = BTreeMap::new();
        assert_eq!(resolve_player("default", &players), Ok(Player::default()));
        let mut profile = |exec: Option<&str>, args: Option<&str>| {
            let data = PlayerData {
                exec: exec.map(str::to_owned),
                args: args.map(str::to_owned),
                params: BTreeMap::new(),
            };
            players.insert("default".into(), data);
            resolve_player("default", &players)
        };
        let player = |exec: Option<&str>, args: Option<&str>| {
            Ok(Player {
                exec: exec.map(str::to_owned),
                args: args.map(str::to_owned),
            })
        };
        assert_eq!(profile(Some("foo"), None), player(Some("foo"), None));
        assert_eq!(
            profile(Some("foo"), Some("bar")),
            player(Some("foo"), Some("bar"))
        );
        assert_eq!(profile(None, Some("bar")), player(None, None));
    }

    #[test]
    fn resolves_player_presets() {
        let dir = tempfile::tempdir().unwrap();
        let mut players = BTreeMap::new();
        for id in ["mpv", "foo"] {
            assert_eq!(
                resolve_player(id, &players),
                Err(format!("Invalid player profile: {id}"))
            );
        }
        let mpv = text(&file(dir.path(), "mpv", "", 0o755));
        let mut data = PlayerData {
            exec: Some(text(&dir.path().join("none"))),
            ..PlayerData::default()
        };
        players.insert("mpv".into(), data.clone());
        assert_eq!(
            resolve_player("mpv", &players),
            Err("Couldn't find player executable".into())
        );
        data.exec = Some(mpv.clone());
        players.insert("mpv".into(), data.clone());
        assert_eq!(
            resolve_player("mpv", &players),
            Ok(Player {
                exec: Some(mpv),
                args: Some(String::new())
            })
        );
        data.args = Some("--bar --baz".into());
        data.params.insert("close".into(), true);
        data.params.insert("minimal".into(), false);
        data.params.insert("seeking".into(), true);
        players.insert("mpv".into(), data);
        assert_eq!(
            resolve_player("mpv", &players).unwrap().args.as_deref(),
            Some(
                "--bar --baz --keep-open=no \
                 --force-seekable=yes --hr-seek=yes --hr-seek-framedrop=yes"
            )
        );
    }

    #[test]
    fn player_params_follow_type_and_platform() {
        let config = |args: Value, kind: &str| PlayerConfig {
            exec: Value::Null,
            fallback: Value::Null,
            params: vec![PlayerParam {
                name: "foo".into(),
                kind: kind.into(),
                default: Value::Bool(false),
                args,
            }],
        };
        let mut data = PlayerData::default();
        let flag = Value::String("--foo".into());
        assert_eq!(
            player_args(&config(flag.clone(), "boolean"), &data).as_deref(),
            Some("")
        );
        data.params.insert("foo".into(), true);
        assert_eq!(
            player_args(&config(flag.clone(), "boolean"), &data).as_deref(),
            Some("--foo")
        );
        assert_eq!(player_args(&config(flag, "foo"), &data), None);
        let other = serde_json::json!({ "plan9": "--foo" });
        assert_eq!(
            player_args(&config(other, "boolean"), &data).as_deref(),
            Some("")
        );
        let this = serde_json::json!({ PLATFORM: "--foo" });
        assert_eq!(
            player_args(&config(this, "boolean"), &data).as_deref(),
            Some("--foo")
        );
    }

    const FAKE: &str = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/fixtures/fake-streamlink"
    );

    fn fake(mode: &str) -> Exec {
        Exec {
            exec: Some(FAKE.into()),
            params: Some(vec![mode.into()]),
            env: vec![("FAKE_VERSION".into(), "7.5.0".into())],
        }
    }

    #[tokio::test]
    async fn validates_the_streamlink_version() {
        for (mode, expected) in [
            ("version", Ok("7.5.0".to_owned())),
            ("version-noise", Ok("8.0.0".into())),
            (
                "version-old",
                Err("Streamlink 0.1.0 is too old, 7.5.0 or newer is required".to_owned()),
            ),
            (
                "version-invalid",
                Err("Invalid version check output: foo\nbar".into()),
            ),
            ("version-fail", Err("Exit code 1".into())),
        ] {
            assert_eq!(
                validate_provider(&fake(mode), Provider::Streamlink).await,
                expected,
                "{mode}"
            );
        }
        let missing = Exec {
            exec: Some("/nonexistent/streamlink".into()),
            ..Exec::default()
        };
        assert!(
            validate_provider(&missing, Provider::Streamlink)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn the_version_check_waits_for_output() {
        let result = tokio::time::timeout(
            Duration::from_millis(300),
            version(&fake("sleep"), r"^streamlink (\d+\.\d+\.\d+)"),
        )
        .await;
        assert!(result.is_err());
    }

    #[test]
    fn matches_streamlink_version_strings() {
        let check = &STREAMING.validation.providers["streamlink"];
        let regexp = RegexBuilder::new(&check.regexp)
            .case_insensitive(true)
            .build()
            .unwrap();
        for line in [
            "streamlink {v}",
            "streamlink.exe {v}",
            "streamlink-script.py {v}",
            "streamlink-script.pyw {v}",
            "python-streamlink {v}",
            "python3-streamlink {v}",
            "streamlink {v}-1",
            "streamlink {v}+gdeadbeef",
            "streamlink {v}-1+gdeadbeef",
            "streamlink {v} foobar",
        ] {
            let line = line.replace("{v}", "7.5.0");
            assert_eq!(&regexp.captures(&line).unwrap()[1], "7.5.0", "{line}");
        }
        assert!(semver("7.10.0") > semver("7.5.0"));
    }
}
