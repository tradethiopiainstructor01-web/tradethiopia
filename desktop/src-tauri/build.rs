fn main() {
    // Each app command gets its own permission, so the portal page may call only the ones
    // its capability lists (see capabilities/).
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "portal_url",
            "portal_offline_ready",
            "offline_ready",
            "desktop_notify",
            "alert_data",
            "alert_action",
            "alert_present",
            "desktop_session",
        ]),
    ))
    .expect("failed to run tauri-build");
}
