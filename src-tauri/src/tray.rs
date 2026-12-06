use std::sync::Mutex;

use serde::Deserialize;
use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, State, Wry};

use crate::{emit, lock, window};

pub const ID: &str = "main";
const MAX_ITEMS: usize = 16;
const MAX_ID: usize = 32;
const MAX_LABEL: usize = 128;

#[derive(Debug, Deserialize)]
pub struct Item {
    id: String,
    label: String,
    checked: Option<bool>,
}

#[derive(Default)]
pub struct Tray(Mutex<Option<Menu<Wry>>>);

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let menu = menu(app, &[])?;
    let mut tray = TrayIconBuilder::with_id(ID)
        .menu(&menu)
        .tooltip(&app.package_info().name)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                window::toggle(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    *lock(&app.state::<Tray>().0) = Some(menu);
    Ok(())
}

fn menu(app: &AppHandle, items: &[Item]) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::new(app)?;
    for item in items {
        let id = format!("tray:{}", item.id);
        match item.checked {
            Some(checked) => menu.append(&CheckMenuItem::with_id(
                app,
                id,
                &item.label,
                true,
                checked,
                None::<&str>,
            )?)?,
            None => menu.append(&MenuItem::with_id(
                app,
                id,
                &item.label,
                true,
                None::<&str>,
            )?)?,
        }
    }
    for (id, label) in [("toggle", "Show / Hide"), ("quit", "Quit")] {
        if !items.iter().any(|item| item.id == id) {
            menu.append(&MenuItem::with_id(
                app,
                format!("tray:{id}"),
                label,
                true,
                None::<&str>,
            )?)?;
        }
    }
    Ok(menu)
}

fn validate(items: &[Item]) -> Result<(), String> {
    if items.len() > MAX_ITEMS {
        return Err(format!("at most {MAX_ITEMS} tray items are allowed"));
    }
    for Item { id, label, .. } in items {
        if id.is_empty()
            || id.len() > MAX_ID
            || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        {
            return Err(format!("invalid tray item id: {id:?}"));
        }
        if label.trim().is_empty() || label.chars().count() > MAX_LABEL {
            return Err(format!("invalid label of tray item {id}"));
        }
    }
    Ok(())
}

#[tauri::command]
pub fn set_tray_items(
    app: AppHandle,
    tray: State<'_, Tray>,
    items: Vec<Item>,
) -> Result<(), String> {
    validate(&items)?;
    let icon = app.tray_by_id(ID).ok_or("the tray icon is not available")?;
    let menu = menu(&app, &items).map_err(|e| e.to_string())?;
    icon.set_menu(Some(menu.clone()))
        .map_err(|e| e.to_string())?;
    *lock(&tray.0) = Some(menu);
    Ok(())
}

pub fn on_item(app: &AppHandle, id: &str) {
    match id {
        "toggle" => window::toggle(app),
        "quit" => app.exit(0),
        _ => {
            let menu = lock(&app.state::<Tray>().0).clone();
            let checked = menu
                .and_then(|menu| menu.get(format!("tray:{id}").as_str()))
                .and_then(|item| item.as_check_menuitem()?.is_checked().ok());
            emit(
                app,
                "tray:action",
                serde_json::json!({ "id": id, "checked": checked }),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str, label: &str) -> Item {
        Item {
            id: id.into(),
            label: label.into(),
            checked: None,
        }
    }

    #[test]
    fn items_are_validated() {
        assert_eq!(
            validate(&[item("pause", "Pause"), item("quit", "Beenden")]),
            Ok(())
        );
        for bad in [
            item("", "x"),
            item("a b", "x"),
            item("tray:quit", "x"),
            item(&"a".repeat(MAX_ID + 1), "x"),
            item("a", " "),
            item("a", &"x".repeat(MAX_LABEL + 1)),
        ] {
            assert!(validate(&[bad]).is_err());
        }
        let many: Vec<_> = (0..=MAX_ITEMS).map(|i| item(&i.to_string(), "x")).collect();
        assert!(validate(&many).is_err());
    }
}
