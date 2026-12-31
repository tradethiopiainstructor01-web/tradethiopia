// No console window next to the app in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Ubuntu: Wayland does not let apps place their own windows, so the popups could not sit in
    // the corner or the middle; XWayland can. Some graphics drivers also show a blank window
    // unless this WebKit renderer is turned off. People can still override both.
    #[cfg(target_os = "linux")]
    {
        if std::env::var_os("GDK_BACKEND").is_none() {
            std::env::set_var("GDK_BACKEND", "x11");
        }
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }
    te_desktop_lib::run();
}
