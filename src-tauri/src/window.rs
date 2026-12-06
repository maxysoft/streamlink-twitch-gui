use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::Mutex;

use serde::Deserialize;
use tauri::menu::MenuEvent;
use tauri::{AppHandle, Manager, State, WebviewWindow, Window, WindowEvent};

use crate::cli::Cli;
use crate::{emit, lock, tray};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Integration {
    Taskbar,
    Tray,
    #[default]
    Both,
}

impl Integration {
    fn taskbar(self) -> bool {
        self != Self::Tray
    }

    fn tray(self) -> bool {
        self != Self::Taskbar
    }
}

#[derive(Clone, Copy, Default)]
struct GuiState {
    integration: Integration,
    close_to_tray: bool,
    minimize_to_tray: bool,
    keep_tray: bool,
    shown: bool,
}

#[derive(Default)]
pub struct Gui(Mutex<GuiState>);

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

pub fn setup(app: &AppHandle) {
    let cli = app.state::<Cli>();
    lock(&app.state::<Gui>().0).keep_tray = cli.tray;
    let created = catch_unwind(AssertUnwindSafe(|| {
        tray::create(app).map_err(|e| e.to_string())
    }))
    .unwrap_or_else(|_| Err("the tray library panicked".into()));
    if let Err(e) = created {
        log::warn!("Cannot create the tray icon: {e}");
        if cli.tray {
            show(app, false);
        }
    }
    if cli.max
        && let Some(window) = main_window(app)
        && let Err(e) = window.maximize()
    {
        log::warn!("Cannot maximize the main window: {e}");
    }
}

fn apply(app: &AppHandle) {
    let state = *lock(&app.state::<Gui>().0);
    if let Some(tray) = app.tray_by_id(tray::ID)
        && let Err(e) = tray.set_visible(state.integration.tray() || state.keep_tray)
    {
        log::warn!("Cannot change the tray icon visibility: {e}");
    }
    if let Some(window) = main_window(app)
        && let Err(e) = window.set_skip_taskbar(!state.integration.taskbar())
    {
        log::warn!("Cannot change the taskbar visibility: {e}");
    }
}

pub fn show(app: &AppHandle, minimize_first: bool) {
    let gui = app.state::<Gui>();
    let first = {
        let mut state = lock(&gui.0);
        state.keep_tray = false;
        !std::mem::replace(&mut state.shown, true)
    };
    if let Some(window) = main_window(app) {
        let result = window.show().and_then(|()| {
            if minimize_first && first {
                window.minimize()
            } else {
                window.unminimize().and_then(|()| window.set_focus())
            }
        });
        if let Err(e) = result {
            log::warn!("Cannot show the main window: {e}");
        }
    }
    apply(app);
}

pub fn toggle(app: &AppHandle) {
    match main_window(app) {
        Some(window) if window.is_visible().unwrap_or(false) => {
            if let Err(e) = window.hide() {
                log::warn!("Cannot hide the main window: {e}");
            }
        }
        Some(_) => show(app, false),
        None => {}
    }
}

#[tauri::command]
pub fn show_window(app: AppHandle, cli: State<'_, Cli>) {
    show(&app, cli.min);
}

#[tauri::command]
pub fn set_gui_integration(
    app: AppHandle,
    gui: State<'_, Gui>,
    integration: Integration,
    close_to_tray: bool,
    minimize_to_tray: bool,
) -> Result<(), String> {
    if integration.tray() && app.tray_by_id(tray::ID).is_none() {
        return Err("the tray icon is not available".into());
    }
    {
        let mut state = lock(&gui.0);
        state.integration = integration;
        state.close_to_tray = close_to_tray;
        state.minimize_to_tray = minimize_to_tray;
    }
    apply(&app);
    Ok(())
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }
    let app = window.app_handle();
    let state = *lock(&app.state::<Gui>().0);
    let to_tray =
        |setting: bool| setting && state.integration.tray() && app.tray_by_id(tray::ID).is_some();
    let result = match event {
        WindowEvent::CloseRequested { api, .. } if to_tray(state.close_to_tray) => {
            api.prevent_close();
            window.hide()
        }
        WindowEvent::Resized(_)
            if to_tray(state.minimize_to_tray || !state.integration.taskbar())
                && window.is_minimized().unwrap_or(false) =>
        {
            // macOS keeps a hidden minimized window in the Dock.
            #[cfg(target_os = "macos")]
            let _ = window.unminimize();
            window.hide()
        }
        _ => Ok(()),
    };
    if let Err(e) = result {
        log::warn!("Cannot hide the main window: {e}");
    }
}

pub fn on_menu_event(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref();
    if let Some(id) = id.strip_prefix("menu:") {
        emit(app, "menu:action", serde_json::json!({ "id": id }));
    } else if let Some(id) = id.strip_prefix("tray:") {
        tray::on_item(app, id);
    }
}

#[cfg(target_os = "macos")]
pub fn app_menu(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, MenuItemKind, PredefinedMenuItem};

    let menu = Menu::default(app)?;
    for item in menu.items()? {
        let MenuItemKind::Submenu(submenu) = item else {
            continue;
        };
        if submenu.text()? == app.package_info().name {
            let preferences =
                MenuItem::with_id(app, "menu:preferences", "Preferences…", true, Some("Cmd+,"))?;
            submenu.insert(&preferences, 2)?;
            submenu.insert(&PredefinedMenuItem::separator(app)?, 3)?;
        } else if submenu.text()? == "View" {
            let refresh = MenuItem::with_id(app, "menu:refresh", "Refresh", true, Some("Cmd+R"))?;
            submenu.insert(&refresh, 0)?;
        }
    }
    Ok(menu)
}
