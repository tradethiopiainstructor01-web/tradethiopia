//! Trade Ethiopia desktop app: the staff portal in its own window, started with Windows,
//! kept in the tray. New notifications slide in at the bottom right, like Telegram: a click
//! opens the page. Urgent and high-priority tasks stay on screen until the person acts.
//! New versions are found and installed by themselves (see "updates").

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent, Wry,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::{Update, UpdaterExt};
use tauri_plugin_window_state::StateFlags;

const DEFAULT_PORTAL: &str = "https://www.tradeethiopian.com";
const PORTAL_HOSTS: [&str; 3] = [
    "www.tradeethiopian.com",
    "tradeethiopian.com",
    "tradethiopia-pied.vercel.app",
];
// Every window must use the same WebView2 options. Tauri's defaults, plus sound without a click
// so a task alert can chime.
#[cfg_attr(not(windows), allow(dead_code))]
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required";
const MAX_ALERTS: usize = 20;
const TOAST_W: f64 = 372.0;
const TOAST_H: f64 = 112.0;
const URGENT_W: f64 = 500.0;
const URGENT_H: f64 = 250.0;
// The first look for a new version waits for the network after the computer starts.
const FIRST_UPDATE_CHECK: Duration = Duration::from_secs(45);
const UPDATE_CHECK_EVERY: Duration = Duration::from_secs(6 * 60 * 60);
// The "Update ready" card uses this in place of a portal page.
const UPDATE_URL: &str = "te-update";

/// The portal address. TE_PORTAL_URL overrides it for testing (e.g. http://localhost:5173).
fn portal() -> String {
    std::env::var("TE_PORTAL_URL")
        .ok()
        .filter(|u| u.starts_with("http://") || u.starts_with("https://"))
        .map(|u| u.trim_end_matches('/').to_string())
        .unwrap_or_else(|| DEFAULT_PORTAL.to_string())
}

/// The window only ever shows the app's own pages and the portal. Anything else opens in the browser.
fn is_allowed(url: &Url) -> bool {
    if matches!(url.scheme(), "tauri" | "about" | "blob") {
        return true;
    }
    let host = url.host_str().unwrap_or("");
    if host == "tauri.localhost" || (url.scheme() == "https" && PORTAL_HOSTS.contains(&host)) {
        return true;
    }
    Url::parse(&portal())
        .map(|p| {
            p.scheme() == url.scheme()
                && p.host_str() == Some(host)
                && p.port_or_known_default() == url.port_or_known_default()
        })
        .unwrap_or(false)
}

fn clip(text: &str, max: usize) -> String {
    let text = text.trim();
    if text.chars().count() <= max {
        return text.to_string();
    }
    let mut cut: String = text.chars().take(max - 1).collect();
    cut.push('…');
    cut
}

fn is_portal_path(path: &str) -> bool {
    path.starts_with('/') && !path.starts_with("//")
}

#[derive(Clone, Serialize, Default)]
struct Alert {
    /// The portal notification's id ("" for the app's own cards); names its copy in the
    /// Windows notification centre.
    id: String,
    title: String,
    body: String,
    url: String,
}

/// Two kinds of popup, each its own window with its own waiting list:
/// - "toast": a normal notification, a card at the bottom right that fades by itself (like Telegram);
/// - "urgent": an urgent or high-priority task, in front and in the middle of the screen until
///   the person opens or dismisses it.
#[derive(Default)]
struct Alerts {
    toast: Mutex<Vec<Alert>>,
    urgent: Mutex<Vec<Alert>>,
}

impl Alerts {
    fn list(&self, kind: &str) -> &Mutex<Vec<Alert>> {
        if kind == "urgent" { &self.urgent } else { &self.toast }
    }
}

// ---------- windows ----------

/// WebView2 (Windows) options; WebKitGTK on Ubuntu has none to set.
fn with_browser_args<'a, R: tauri::Runtime, M: Manager<R>>(
    builder: WebviewWindowBuilder<'a, R, M>,
) -> WebviewWindowBuilder<'a, R, M> {
    #[cfg(windows)]
    let builder = builder.additional_browser_args(BROWSER_ARGS);
    builder
}

fn build_main(app: &AppHandle, visible: bool) -> tauri::Result<WebviewWindow> {
    let handle = app.clone();
    with_browser_args(WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into())))
        .title("Trade Ethiopia")
        .inner_size(1280.0, 800.0)
        .min_inner_size(960.0, 600.0)
        .center()
        .visible(visible)
        .on_navigation(move |url| {
            if is_allowed(url) {
                return true;
            }
            if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
                let _ = handle.opener().open_url(url.as_str(), None::<&str>);
            }
            false
        })
        .build()
}

fn show_main(app: &AppHandle) {
    app.state::<Updates>().used.store(true, Ordering::Relaxed);
    let window = match app.get_webview_window("main") {
        Some(w) => w,
        None => match build_main(app, true) {
            Ok(w) => w,
            Err(_) => return,
        },
    };
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

/// Ask the portal page to go to one of its own pages (no reload, nothing is lost).
fn open_in_portal(app: &AppHandle, path: &str) {
    if !is_portal_path(path) {
        return;
    }
    if let (Some(window), Ok(json)) = (app.get_webview_window("main"), serde_json::to_string(path)) {
        let _ = window.eval(&format!(
            "window.dispatchEvent(new CustomEvent('te-desktop-open', {{ detail: {json} }}))"
        ));
    }
}

fn show_alert(app: &AppHandle, kind: &'static str, alert: Alert) {
    {
        let alerts = app.state::<Alerts>();
        let mut list = alerts.list(kind).lock().unwrap();
        list.push(alert);
        let extra = list.len().saturating_sub(MAX_ALERTS);
        list.drain(..extra);
    }
    let urgent = kind == "urgent";
    if let Some(window) = app.get_webview_window(kind) {
        let _ = app.emit_to(kind, "alert-changed", ());
        let _ = window.show();
        if urgent {
            let _ = window.set_focus();
        }
        return;
    }
    let (w, h) = if urgent { (URGENT_W, URGENT_H) } else { (TOAST_W, TOAST_H) };
    let built = with_browser_args(WebviewWindowBuilder::new(app, kind, WebviewUrl::App("alert.html".into())))
        .title(if urgent { "Urgent task" } else { "Trade Ethiopia" })
        .inner_size(w, h)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(!urgent)
        // Only the urgent notice stops what the person is doing; a normal card never takes the keyboard.
        .focused(urgent)
        .shadow(true)
        .visible(false)
        .build();
    let Ok(window) = built else { return };
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        let (width, height) = ((w * scale) as i32, (h * scale) as i32);
        let margin = (16.0 * scale) as i32;
        let (x, y) = if urgent {
            (area.position.x + (area.size.width as i32 - width) / 2, area.position.y + (area.size.height as i32 - height) / 2)
        } else {
            (area.position.x + area.size.width as i32 - width - margin, area.position.y + area.size.height as i32 - height - margin)
        };
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
    let _ = window.show();
    if urgent {
        let _ = window.set_focus();
    }
}

// ---------- commands ----------

#[tauri::command]
fn portal_url() -> String {
    portal()
}

// The portal has saved itself for offline use in this window (its service worker is active),
// so it can be opened without internet.
const OFFLINE_READY: &str = "portal-offline-ready";

#[tauri::command]
fn portal_offline_ready(app: AppHandle) {
    first_time(&app, OFFLINE_READY);
}

#[tauri::command]
fn offline_ready(app: AppHandle) -> bool {
    app.path().app_data_dir().map(|dir| dir.join(OFFLINE_READY).exists()).unwrap_or(false)
}

/// From the portal: a new notification for the signed-in person. It pops up as the app's own
/// card (or the urgent notice) and is also kept in the Windows notification centre.
///
/// Must stay `async`: a plain command runs on the main thread, and building a window there
/// deadlocks on Windows (Tauri docs, wry#583). The app then froze in the tray at the first
/// notification and no card ever appeared.
#[tauri::command]
async fn desktop_notify(
    app: AppHandle,
    title: String,
    body: String,
    url: Option<String>,
    urgent: Option<bool>,
    id: Option<String>,
) {
    let alert = Alert {
        id: id.map(|i| i.chars().filter(|c| c.is_ascii_alphanumeric()).take(40).collect()).unwrap_or_default(),
        title: clip(&title, 80),
        body: clip(&body, 300),
        url: url.filter(|u| is_portal_path(u)).unwrap_or_default(),
    };
    action_center::keep(&app, &alert);
    show_alert(&app, if urgent.unwrap_or(false) { "urgent" } else { "toast" }, alert);
}

#[tauri::command]
fn alert_data(state: tauri::State<'_, Alerts>, kind: String) -> Vec<Alert> {
    state.list(&kind).lock().unwrap().clone()
}

/// From a popup: a click on the card (or "Open task") opens that page in the portal;
/// "Dismiss" just closes it. The newest one is the one on screen. `faded` is a card that went
/// away by itself: it was not read, so it stays in the Windows notification centre.
/// `async` for the same reason as desktop_notify: it may build the main window again.
#[tauri::command]
async fn alert_action(app: AppHandle, kind: String, open: bool, faded: Option<bool>) {
    let kind: &'static str = if kind == "urgent" { "urgent" } else { "toast" };
    let shown = app.state::<Alerts>().list(kind).lock().unwrap().drain(..).last();
    if !faded.unwrap_or(false) {
        if let Some(alert) = &shown {
            action_center::forget(&app, alert);
        }
    }
    if let Some(window) = app.get_webview_window(kind) {
        let _ = window.close();
    }
    if open {
        if shown.as_ref().is_some_and(|a| a.url == UPDATE_URL) {
            install_update(&app);
            return;
        }
        show_main(&app);
        if let Some(alert) = shown {
            open_in_portal(&app, &alert.url);
        }
    }
}

// ---------- Windows notification centre ----------
// Each portal notification is also kept, without a second banner (the app's card is the
// banner), in the Windows notification centre, so nothing is lost when a card fades or many
// arrive at once. A click there opens that page: the link uses the app's own
// tradeethiopia:// address, which brings the running app forward with the page to open.

const LINK_SCHEME: &str = "tradeethiopia";

/// The portal page from a tradeethiopia://open?path=/... link the app was started with.
fn path_from_args(args: &[String]) -> Option<String> {
    args.iter().find_map(|arg| {
        let url = Url::parse(arg).ok()?;
        if url.scheme() != LINK_SCHEME {
            return None;
        }
        url.query_pairs().find(|(k, _)| k == "path").map(|(_, v)| v.into_owned()).filter(|p| is_portal_path(p))
    })
}

#[cfg(windows)]
mod action_center {
    use super::{Alert, LINK_SCHEME};
    use tauri::{AppHandle, Url};
    use windows::core::HSTRING;
    use windows::Data::Xml::Dom::XmlDocument;
    use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

    const GROUP: &str = "portal";

    fn xml_escape(text: &str) -> String {
        text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
    }

    fn app_id(app: &AppHandle) -> HSTRING {
        HSTRING::from(app.config().identifier.as_str())
    }

    pub fn keep(app: &AppHandle, alert: &Alert) {
        let _ = try_keep(app, alert);
    }

    fn try_keep(app: &AppHandle, alert: &Alert) -> windows::core::Result<()> {
        let mut link = Url::parse(&format!("{LINK_SCHEME}://open")).expect("valid link");
        link.query_pairs_mut().append_pair("path", if alert.url.is_empty() { "/" } else { alert.url.as_str() });
        let xml = format!(
            r#"<toast activationType="protocol" launch="{}"><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual><audio silent="true"/></toast>"#,
            xml_escape(link.as_str()),
            xml_escape(&alert.title),
            xml_escape(&alert.body),
        );
        let doc = XmlDocument::new()?;
        doc.LoadXml(&HSTRING::from(xml.as_str()))?;
        let toast = ToastNotification::CreateToastNotification(&doc)?;
        toast.SetSuppressPopup(true)?;
        if !alert.id.is_empty() {
            toast.SetTag(&HSTRING::from(alert.id.as_str()))?;
            toast.SetGroup(&HSTRING::from(GROUP))?;
        }
        ToastNotificationManager::CreateToastNotifierWithId(&app_id(app))?.Show(&toast)
    }

    /// Read in the app: take it out of the notification centre.
    pub fn forget(app: &AppHandle, alert: &Alert) {
        if alert.id.is_empty() {
            return;
        }
        if let Ok(history) = ToastNotificationManager::History() {
            let _ = history.RemoveGroupedTagWithId(&HSTRING::from(alert.id.as_str()), &HSTRING::from(GROUP), &app_id(app));
        }
    }
}

#[cfg(not(windows))]
mod action_center {
    use super::Alert;
    use tauri::AppHandle;
    pub fn keep(_app: &AppHandle, _alert: &Alert) {}
    pub fn forget(_app: &AppHandle, _alert: &Alert) {}
}

// ---------- updates ----------
// Every release publishes latest.json (see .github/workflows/desktop.yml), signed with the
// project's key: the app installs only files signed with it.

#[derive(Default)]
struct Updates {
    pending: Mutex<Option<Update>>,
    /// The tray's "Restart to update" item, added to the menu once an update is found.
    item: Mutex<Option<MenuItem<Wry>>>,
    menu: Mutex<Option<Menu<Wry>>>,
    /// The person has opened the window since the app started.
    used: AtomicBool,
    busy: AtomicBool,
}

/// Looks for a new version. `asked` is true when the person chose "Check for updates".
fn check_for_update(app: &AppHandle, asked: bool) {
    let updates = app.state::<Updates>();
    if updates.busy.load(Ordering::Relaxed) {
        return;
    }
    let found = match app.updater() {
        Ok(updater) => tauri::async_runtime::block_on(updater.check()),
        Err(error) => Err(error),
    };
    let update = match found {
        Ok(Some(update)) => update,
        Ok(None) => {
            if asked {
                tell(app, "You have the latest version", &format!("Trade Ethiopia {} is up to date.", app.package_info().version));
            }
            return;
        }
        Err(_) => {
            if asked {
                tell(app, "Could not check for updates", "Check your internet connection and try again.");
            }
            return;
        }
    };
    let version = update.version.clone();
    let already_offered = updates
        .pending
        .lock()
        .unwrap()
        .replace(update)
        .is_some_and(|old| old.version == version);

    // Started with the computer and not opened yet: nobody is working in it, so update now.
    let started_with_computer = std::env::args().any(|a| a == "--minimized");
    if started_with_computer && !updates.used.load(Ordering::Relaxed) {
        install_update(app);
        return;
    }

    let label = format!("Restart to update to {version}");
    if let (Some(menu), mut item) = (updates.menu.lock().unwrap().clone(), updates.item.lock().unwrap()) {
        match item.as_ref() {
            Some(existing) => {
                let _ = existing.set_text(&label);
            }
            None => {
                if let Ok(new_item) = MenuItem::with_id(app, "update", &label, true, None::<&str>) {
                    let _ = menu.insert(&new_item, 0);
                    *item = Some(new_item);
                }
            }
        }
    }
    if !already_offered || asked {
        show_alert(
            app,
            "toast",
            Alert {
                title: format!("Update ready: version {version}"),
                body: "Click to restart Trade Ethiopia and update. Anything waiting to sync is kept.".into(),
                url: UPDATE_URL.into(),
                ..Default::default()
            },
        );
    }
}

/// Downloads and installs the update found, then starts the new version.
fn install_update(app: &AppHandle) {
    let updates = app.state::<Updates>();
    if updates.busy.swap(true, Ordering::Relaxed) {
        return;
    }
    let Some(update) = updates.pending.lock().unwrap().take() else {
        updates.busy.store(false, Ordering::Relaxed);
        return;
    };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // On Windows the installer closes the app and opens the new version itself.
        match update.download_and_install(|_, _| {}, || {}).await {
            Ok(()) => app.restart(),
            Err(_) => {
                let updates = app.state::<Updates>();
                let mut pending = updates.pending.lock().unwrap();
                if pending.is_none() {
                    *pending = Some(update);
                }
                drop(pending);
                updates.busy.store(false, Ordering::Relaxed);
                tell(&app, "Update did not finish", "Trade Ethiopia will try again later. Your work is safe.");
            }
        }
    });
}

fn tell(app: &AppHandle, title: &str, body: &str) {
    let _ = app.notification().builder().title(title).body(body).show();
}

fn watch_for_updates(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(FIRST_UPDATE_CHECK);
        loop {
            check_for_update(&app, false);
            std::thread::sleep(UPDATE_CHECK_EVERY);
        }
    });
}

// ---------- start ----------

fn first_time(app: &AppHandle, name: &str) -> bool {
    let Ok(dir) = app.path().app_data_dir() else { return false };
    let marker = dir.join(name);
    if marker.exists() {
        return false;
    }
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(&marker, b"1");
    true
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Trade Ethiopia", true, None::<&str>)?;
    let autostart_on = app.autolaunch().is_enabled().unwrap_or(false);
    let autostart_label = if cfg!(windows) { "Start with Windows" } else { "Start when I sign in" };
    let autostart = CheckMenuItem::with_id(app, "autostart", autostart_label, true, autostart_on, None::<&str>)?;
    let check = MenuItem::with_id(app, "check", "Check for updates", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Trade Ethiopia", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &autostart, &check, &separator, &quit])?;
    *app.state::<Updates>().menu.lock().unwrap() = Some(menu.clone());

    let autostart_item = autostart.clone();
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Trade Ethiopia")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "autostart" => {
                let launcher = app.autolaunch();
                let _ = if launcher.is_enabled().unwrap_or(false) { launcher.disable() } else { launcher.enable() };
                let _ = autostart_item.set_checked(launcher.is_enabled().unwrap_or(false));
            }
            "check" => {
                let app = app.clone();
                std::thread::spawn(move || check_for_update(&app, true));
            }
            "update" => install_update(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Opening the app again brings the running one forward.
        // A click in the Windows notification centre arrives the same way, with the page to open.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            show_main(app);
            if let Some(path) = path_from_args(&args) {
                open_in_portal(app, &path);
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--minimized"])))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .with_denylist(&["toast", "urgent"])
                .build(),
        )
        .manage(Alerts::default())
        .manage(Updates::default())
        .invoke_handler(tauri::generate_handler![portal_url, portal_offline_ready, offline_ready, desktop_notify, alert_data, alert_action])
        .setup(|app| {
            let handle = app.handle().clone();
            // Starts with Windows from the first run; the tray menu turns that off.
            if first_time(&handle, "autostart-set") {
                let _ = handle.autolaunch().enable();
            }
            // The tradeethiopia:// address, for clicks in the Windows notification centre.
            #[cfg(windows)]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let _ = handle.deep_link().register_all();
            }
            let started_with_windows = std::env::args().any(|a| a == "--minimized");
            build_main(&handle, !started_with_windows)?;
            build_tray(&handle)?;
            watch_for_updates(handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps the app in the tray, so tasks still arrive.
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                    let app = window.app_handle();
                    if first_time(app, "tray-hint-shown") {
                        let _ = app
                            .notification()
                            .builder()
                            .title("Trade Ethiopia is still running")
                            .body("New tasks will still pop up. Open the app from the tray icon near the clock.")
                            .show();
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Trade Ethiopia");
}
