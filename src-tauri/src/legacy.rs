use std::fs;
use std::path::Path;

use rusty_leveldb::{DB, LdbIterator, Options};
use serde::Serialize;

const KEYS: [&str; 7] = [
    "auth",
    "channelsettings",
    "search",
    "settings",
    "versioncheck",
    "window",
    "app",
];

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyData {
    pub profile: String,
    pub entries: Vec<Entry>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Entry {
    pub origin: String,
    pub key: String,
    pub value: String,
}

pub fn read_profile(profile: &Path) -> Result<Option<LegacyData>, String> {
    let source = profile
        .join("Default")
        .join("Local Storage")
        .join("leveldb");
    if !source.is_dir() {
        return Ok(None);
    }
    let unreadable = |e: &dyn std::fmt::Display| format!("cannot read {}: {e}", source.display());
    let copy = private_dir().map_err(|e| format!("cannot create a temporary dir: {e}"))?;
    for file in fs::read_dir(&source).map_err(|e| unreadable(&e))? {
        let path = file.map_err(|e| unreadable(&e))?.path();
        let Some(name) = path.file_name() else {
            continue;
        };
        if name == "LOCK" || !path.is_file() {
            continue;
        }
        fs::copy(&path, copy.path().join(name)).map_err(|e| {
            format!(
                "cannot copy {}: {e} (is the old NW.js version still running?)",
                path.display()
            )
        })?;
    }
    let mut db = DB::open(copy.path(), Options::default()).map_err(|e| unreadable(&e))?;
    let mut iter = db.new_iter().map_err(|e| unreadable(&e))?;
    let mut entries = Vec::new();
    while let Some((key, value)) = iter.next() {
        entries.extend(decode(&key, &value));
    }
    Ok(Some(LegacyData {
        profile: profile.display().to_string(),
        entries,
    }))
}

pub fn settings(entries: &[Entry]) -> Option<String> {
    let mut origins: Vec<&str> = Vec::new();
    for entry in entries {
        if !origins.contains(&entry.origin.as_str()) {
            origins.push(&entry.origin);
        }
    }
    origins.into_iter().find_map(|origin| {
        let value = |key| {
            entries
                .iter()
                .find(|entry| entry.origin == origin && entry.key == key)
                .map(|entry| entry.value.as_str())
        };
        let settings = value("app")
            .and_then(|app| serde_json::from_str::<serde_json::Value>(app).ok())
            .and_then(|app| {
                let (_, settings) = app
                    .as_object()?
                    .iter()
                    .find(|(namespace, _)| namespace.to_lowercase() == "settings")?;
                Some(settings.to_string())
            })
            .or_else(|| value("settings").map(str::to_owned))?;
        serde_json::from_str::<serde_json::Value>(&settings)
            .ok()?
            .pointer("/settings/records/1")?
            .is_object()
            .then_some(settings)
    })
}

#[cfg(unix)]
fn private_dir() -> std::io::Result<tempfile::TempDir> {
    tempfile::Builder::new()
        .permissions(std::os::unix::fs::PermissionsExt::from_mode(0o700))
        .tempdir()
}

#[cfg(not(unix))]
fn private_dir() -> std::io::Result<tempfile::TempDir> {
    tempfile::tempdir()
}

fn decode(key: &[u8], value: &[u8]) -> Option<Entry> {
    let rest = key.strip_prefix(b"_")?;
    let split = rest.iter().position(|&byte| byte == 0)?;
    let key = decode_string(&rest[split + 1..])?;
    if !KEYS.contains(&key.as_str()) {
        return None;
    }
    Some(Entry {
        origin: String::from_utf8_lossy(&rest[..split]).into_owned(),
        key,
        value: decode_string(value)?,
    })
}

fn decode_string(bytes: &[u8]) -> Option<String> {
    match bytes.split_first()? {
        (0, utf16) => Some(String::from_utf16_lossy(
            &utf16
                .as_chunks::<2>()
                .0
                .iter()
                .map(|pair| u16::from_le_bytes(*pair))
                .collect::<Vec<_>>(),
        )),
        (1, latin1) => Some(latin1.iter().map(|&byte| char::from(byte)).collect()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusty_leveldb::CompressorId;
    use rusty_leveldb::compressor::SnappyCompressor;

    const ORIGIN: &[u8] = b"_chrome-extension://abc\0";

    fn utf16(text: &str) -> Vec<u8> {
        std::iter::once(0)
            .chain(text.encode_utf16().flat_map(u16::to_le_bytes))
            .collect()
    }

    fn snapshot(dir: &Path) -> Vec<(std::ffi::OsString, Vec<u8>)> {
        let mut files: Vec<_> = fs::read_dir(dir)
            .unwrap()
            .map(|file| {
                let path = file.unwrap().path();
                (
                    path.file_name().unwrap().to_owned(),
                    fs::read(path).unwrap(),
                )
            })
            .collect();
        files.sort();
        files
    }

    #[cfg(unix)]
    #[test]
    fn the_copy_is_readable_by_the_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let dir = private_dir().unwrap();
        let mode = fs::metadata(dir.path()).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700);
    }

    #[test]
    fn reads_the_app_keys_from_a_copy_and_leaves_the_profile_alone() {
        let profile = tempfile::tempdir().unwrap();
        assert_eq!(read_profile(profile.path()), Ok(None));

        let dir = profile.path().join("Default/Local Storage/leveldb");
        fs::create_dir_all(&dir).unwrap();
        let options = Options {
            compressor: SnappyCompressor::ID,
            ..Options::default()
        };
        let mut db = DB::open(&dir, options).unwrap();
        db.put(b"VERSION", b"1").unwrap();
        db.put(b"META:chrome-extension://abc", b"\x08\x01").unwrap();
        db.put(
            &[ORIGIN, b"\x01settings"].concat(),
            &utf16(r#"{"théme":"dark"}"#),
        )
        .unwrap();
        db.put(
            &[ORIGIN, b"\x01auth"].concat(),
            b"\x01{\"token\":\"caf\xe9\"}",
        )
        .unwrap();
        db.put(&[ORIGIN, b"\x01other"].concat(), b"\x011").unwrap();
        db.flush().unwrap();
        db.put(&[ORIGIN, &utf16("window")].concat(), &utf16("{}"))
            .unwrap();
        db.close().unwrap();
        drop(db);
        let before = snapshot(&dir);

        let entry = |key: &str, value: &str| Entry {
            origin: "chrome-extension://abc".into(),
            key: key.into(),
            value: value.into(),
        };
        assert_eq!(
            read_profile(profile.path()),
            Ok(Some(LegacyData {
                profile: profile.path().display().to_string(),
                entries: vec![
                    entry("window", "{}"),
                    entry("auth", r#"{"token":"café"}"#),
                    entry("settings", r#"{"théme":"dark"}"#),
                ],
            }))
        );
        assert_eq!(snapshot(&dir), before);
    }

    #[test]
    fn picks_the_settings_of_the_first_origin_with_a_record() {
        let entry = |origin: &str, key: &str, value: &str| Entry {
            origin: origin.into(),
            key: key.into(),
            value: value.into(),
        };
        let record =
            |theme: &str| format!(r#"{{"settings":{{"records":{{"1":{{"theme":"{theme}"}}}}}}}}"#);
        assert_eq!(settings(&[]), None);
        assert_eq!(settings(&[entry("a", "settings", "{}")]), None);
        assert_eq!(
            settings(&[
                entry("a", "settings", r#"{"settings":{"records":{}}}"#),
                entry("b", "auth", "{}"),
                entry("b", "settings", &record("b")),
                entry("c", "settings", &record("c")),
            ]),
            Some(record("b"))
        );
        let app = format!(r#"{{"Settings":{},"Auth":{{}}}}"#, record("app"));
        assert_eq!(
            settings(&[
                entry("a", "app", &app),
                entry("a", "settings", &record("direct")),
            ]),
            Some(record("app"))
        );
        assert_eq!(
            settings(&[
                entry("a", "app", "not json"),
                entry("a", "settings", &record("direct")),
            ]),
            Some(record("direct"))
        );
    }
}
