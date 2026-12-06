use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::Value;
use tauri::{AppHandle, Manager, State};

use crate::{atomic, lock};

const MAX_SIZE: usize = 1024 * 1024;

#[derive(Default)]
pub struct SettingsFile(Mutex<()>);

fn path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

fn read(path: &Path) -> Result<Option<Result<Value, String>>, String> {
    let data = match std::fs::read(path) {
        Ok(data) => data,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("cannot read {}: {e}", path.display())),
    };
    Ok(Some(match serde_json::from_slice::<Value>(&data) {
        Ok(value) if value.is_object() => Ok(value),
        Ok(_) => Err("not a JSON object".into()),
        Err(e) => Err(e.to_string()),
    }))
}

fn backup(path: &Path) -> Result<PathBuf, String> {
    let copy = path.with_extension("json.corrupt");
    std::fs::copy(path, &copy)
        .map_err(|e| format!("cannot copy {} to {}: {e}", path.display(), copy.display()))?;
    Ok(copy)
}

fn load(path: &Path) -> Result<Option<Value>, String> {
    match read(path)? {
        None => Ok(None),
        Some(Ok(value)) => Ok(Some(value)),
        Some(Err(reason)) => {
            let corrupt = format!("{} is corrupt ({reason})", path.display());
            let copy = backup(path).map_err(|e| format!("{corrupt}, {e}"))?;
            log::warn!("{corrupt}, copied to {}", copy.display());
            Ok(Some(serde_json::json!({})))
        }
    }
}

fn save(path: &Path, value: &Value) -> Result<(), String> {
    if !value.is_object() {
        return Err("the settings must be a JSON object".into());
    }
    let size = serde_json::to_vec(value).map_err(|e| e.to_string())?.len();
    if size > MAX_SIZE {
        return Err(format!("the settings are too large ({size} bytes)"));
    }
    if let Some(Err(_)) = read(path)? {
        backup(path)?;
    }
    atomic::write_json(path, ".settings.", value)
}

#[tauri::command]
pub async fn settings_load(
    app: AppHandle,
    file: State<'_, SettingsFile>,
) -> Result<Option<Value>, String> {
    let path = path(&app)?;
    let _guard = lock(&file.0);
    load(&path)
}

#[tauri::command]
pub async fn settings_save(
    app: AppHandle,
    file: State<'_, SettingsFile>,
    value: Value,
) -> Result<(), String> {
    let path = path(&app)?;
    let _guard = lock(&file.0);
    save(&path, &value)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn file() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        (dir, path)
    }

    #[test]
    fn a_missing_file_loads_as_none() {
        let (_dir, path) = file();
        assert_eq!(load(&path), Ok(None));
    }

    #[test]
    fn a_saved_object_loads_again() {
        let (_dir, path) = file();
        let value = json!({ "version": 1, "settings": { "advanced": true } });
        save(&path, &value).unwrap();
        assert_eq!(load(&path), Ok(Some(value)));
    }

    #[test]
    fn save_rejects_non_objects() {
        let (_dir, path) = file();
        for value in [json!(null), json!([1]), json!("text"), json!(1)] {
            assert_eq!(
                save(&path, &value),
                Err("the settings must be a JSON object".into())
            );
        }
        assert!(!path.exists());
    }

    #[test]
    fn save_rejects_more_than_one_mebibyte() {
        let (_dir, path) = file();
        let fits = json!({ "a": "x".repeat(MAX_SIZE - 8) });
        assert_eq!(save(&path, &fits), Ok(()));
        let large = json!({ "a": "x".repeat(MAX_SIZE - 7) });
        let error = save(&path, &large).unwrap_err();
        assert!(error.starts_with("the settings are too large"), "{error}");
        assert_eq!(load(&path), Ok(Some(fits)));
    }

    #[test]
    fn a_corrupt_file_loads_as_empty_after_it_is_copied() {
        for corrupt in ["{\"version\": 1", "[1, 2]"] {
            let (_dir, path) = file();
            let copy = path.with_extension("json.corrupt");
            std::fs::write(&path, corrupt).unwrap();

            assert_eq!(load(&path), Ok(Some(json!({}))));
            assert_eq!(std::fs::read_to_string(&copy).unwrap(), corrupt);
            assert_eq!(std::fs::read_to_string(&path).unwrap(), corrupt);

            std::fs::remove_file(&copy).unwrap();
            save(&path, &json!({ "version": 1 })).unwrap();
            assert_eq!(std::fs::read_to_string(&copy).unwrap(), corrupt);
            assert_eq!(load(&path), Ok(Some(json!({ "version": 1 }))));
        }
    }

    #[test]
    fn a_corrupt_file_that_cannot_be_copied_fails_to_load() {
        let (_dir, path) = file();
        std::fs::write(&path, "[1, 2]").unwrap();
        std::fs::create_dir(path.with_extension("json.corrupt")).unwrap();

        let error = load(&path).unwrap_err();
        assert!(error.contains("is corrupt"), "{error}");
        assert!(error.contains("cannot copy"), "{error}");
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "[1, 2]");
    }
}
