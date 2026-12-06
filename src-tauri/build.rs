fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "launch_stream",
            "kill_stream",
            "start_login",
            "cancel_login",
            "import_legacy_data",
            "set_close_to_tray",
        ]),
    ))
    .expect("failed to run tauri-build");
}
