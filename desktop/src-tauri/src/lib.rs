//! Trade Ethiopia desktop app: the staff portal in its own window, started with Windows,
//! kept in the tray. New notifications slide in at the bottom right, like Telegram: a click
//! opens the page. Urgent and high-priority tasks stay on screen until the person acts.
//! New versions are found and installed by themselves (see "updates").
//! The app checks for new notifications by itself (see "background check"), so they arrive
//! while it sits in the tray, like Telegram, not only while the window is open.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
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

/// Only letters and digits, at most 40: safe as a Windows notification tag.
fn tag(text: &str) -> String {
    text.chars().filter(|c| c.is_ascii_alphanumeric()).take(40).collect()
}

static NEXT_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Serialize, Default)]
struct Alert {
    /// The portal notification's id ("" for the app's own cards).
    id: String,
    /// What it is about (one task, or the same message again): one card counts them.
    group: String,
    /// How many notifications this card stands for.
    count: u32,
    /// Order of arrival, so a popup closes only the ones it has shown.
    seq: u64,
    title: String,
    body: String,
    url: String,
}

impl Alert {
    /// The copy in the Windows notification centre: one per group, the newest replaces the last.
    fn tag(&self) -> &str {
        if self.group.is_empty() { &self.id } else { &self.group }
    }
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

/// Shows a notification. A waiting card about the same thing is replaced, and counts it.
/// `quiet`: the very same message again soon: the card on screen is updated, but nothing new
/// pops up or chimes.
fn show_alert(app: &AppHandle, kind: &'static str, mut alert: Alert, quiet: bool) {
    let window = app.get_webview_window(kind);
    let on_screen = window.as_ref().is_some_and(is_shown);
    if quiet && !on_screen {
        return; // nothing on screen to update; the notification centre has it
    }
    alert.seq = NEXT_SEQ.fetch_add(1, Ordering::Relaxed);
    {
        let alerts = app.state::<Alerts>();
        let mut list = alerts.list(kind).lock().unwrap();
        if !alert.group.is_empty() {
            list.retain(|a| a.group != alert.group);
        }
        list.push(alert);
        let extra = list.len().saturating_sub(MAX_ALERTS);
        list.drain(..extra);
    }
    if window.is_some() {
        // The page shows the newest, then asks to be put on screen (alert_present).
        let _ = app.emit_to(kind, "alert-changed", quiet);
        if !quiet && !on_screen {
            // Safety net: if the page did not answer, show the card anyway.
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(1500));
                let waiting = !app.state::<Alerts>().list(kind).lock().unwrap().is_empty();
                if let Some(window) = app.get_webview_window(kind).filter(|w| waiting && !is_shown(w)) {
                    place(&window, kind == "urgent");
                    quiet_window::show(&window);
                }
            });
        }
        return;
    }
    let urgent = kind == "urgent";
    let (w, h) = if urgent { (URGENT_W, URGENT_H) } else { (TOAST_W, TOAST_H) };
    // Built once, hidden; it stays (hidden) after it closes, so the next card shows at once.
    let _ = with_browser_args(WebviewWindowBuilder::new(app, kind, WebviewUrl::App("alert.html".into())))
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
}

/// Puts a popup in its place: a card at the bottom right, the urgent notice in the middle.
fn place(window: &WebviewWindow, urgent: bool) {
    let Ok(Some(monitor)) = window.primary_monitor() else { return };
    let (w, h) = if urgent { (URGENT_W, URGENT_H) } else { (TOAST_W, TOAST_H) };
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

// A normal card appears without taking the keyboard from what the person is typing.
// Windows' plain "show" would make it the active window, so it is shown and hidden directly.
#[cfg(windows)]
mod quiet_window {
    use tauri::WebviewWindow;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{IsWindowVisible, ShowWindow, SW_HIDE, SW_SHOWNOACTIVATE};

    fn hwnd(window: &WebviewWindow) -> Option<HWND> {
        window.hwnd().ok().map(|h| HWND(h.0 as _))
    }
    pub fn show(window: &WebviewWindow) {
        match hwnd(window) {
            Some(h) => unsafe {
                let _ = ShowWindow(h, SW_SHOWNOACTIVATE);
            },
            None => {
                let _ = window.show();
            }
        }
    }
    pub fn hide(window: &WebviewWindow) {
        match hwnd(window) {
            Some(h) => unsafe {
                let _ = ShowWindow(h, SW_HIDE);
            },
            None => {
                let _ = window.hide();
            }
        }
    }
    pub fn is_shown(window: &WebviewWindow) -> bool {
        match hwnd(window) {
            Some(h) => unsafe { IsWindowVisible(h).as_bool() },
            None => window.is_visible().unwrap_or(false),
        }
    }
}

#[cfg(not(windows))]
mod quiet_window {
    use tauri::WebviewWindow;
    pub fn show(window: &WebviewWindow) {
        let _ = window.show();
    }
    pub fn hide(window: &WebviewWindow) {
        let _ = window.hide();
    }
    pub fn is_shown(window: &WebviewWindow) -> bool {
        window.is_visible().unwrap_or(false)
    }
}

fn is_shown(window: &WebviewWindow) -> bool {
    quiet_window::is_shown(window)
}

// ---------- delivery ----------
// Notifications come two ways: from the portal page (instant while it is open) and from the
// app's own background check. Each is shown once, whichever way it came first.

const SEEN_LIMIT: usize = 300;
/// The same message again within this time only updates its card and its count.
const QUIET_REPEAT: Duration = Duration::from_secs(30 * 60);

#[derive(Default)]
struct Delivery {
    seen: Mutex<VecDeque<String>>,
    /// Per group: the last message, when it came, and how many came in a row.
    last: Mutex<HashMap<String, (String, Instant, u32)>>,
}

struct Incoming {
    id: String,
    group: String,
    title: String,
    body: String,
    url: String,
    urgent: bool,
}

/// Shows a portal notification unless it was already shown. Returns whether it was new.
fn deliver(app: &AppHandle, incoming: Incoming) -> bool {
    let delivery = app.state::<Delivery>();
    let id = tag(&incoming.id);
    if !id.is_empty() {
        let mut seen = delivery.seen.lock().unwrap();
        if seen.contains(&id) {
            return false;
        }
        seen.push_back(id.clone());
        if seen.len() > SEEN_LIMIT {
            seen.pop_front();
        }
    }
    let group = tag(&incoming.group);
    let body = clip(&incoming.body, 300);
    let (count, repeat) = if group.is_empty() {
        (1, false)
    } else {
        let mut last = delivery.last.lock().unwrap();
        let (count, repeat) = match last.get(&group) {
            Some((text, at, count)) if at.elapsed() < QUIET_REPEAT => (count + 1, *text == body),
            _ => (1, false),
        };
        last.insert(group.clone(), (body.clone(), Instant::now(), count));
        if last.len() > 500 {
            last.retain(|_, (_, at, _)| at.elapsed() < QUIET_REPEAT);
        }
        (count, repeat)
    };
    let alert = Alert {
        id,
        group,
        count,
        title: clip(&incoming.title, 80),
        body,
        url: if is_portal_path(&incoming.url) { incoming.url } else { String::new() },
        ..Default::default()
    };
    action_center::keep(app, &alert);
    // An urgent task always interrupts, even when it is the same one again.
    let quiet = repeat && !incoming.urgent;
    show_alert(app, if incoming.urgent { "urgent" } else { "toast" }, alert, quiet);
    true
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
    group: Option<String>,
) {
    deliver(
        &app,
        Incoming {
            id: id.unwrap_or_default(),
            group: group.unwrap_or_default(),
            title,
            body,
            url: url.unwrap_or_default(),
            urgent: urgent.unwrap_or(false),
        },
    );
}

#[tauri::command]
fn alert_data(state: tauri::State<'_, Alerts>, kind: String) -> Vec<Alert> {
    state.list(&kind).lock().unwrap().clone()
}

/// From a popup, once its page shows the newest: put it on screen. A card never takes the
/// keyboard; the urgent notice comes to the front.
#[tauri::command]
async fn alert_present(app: AppHandle, kind: String) {
    let urgent = kind == "urgent";
    let Some(window) = app.get_webview_window(if urgent { "urgent" } else { "toast" }) else { return };
    place(&window, urgent);
    let _ = window.set_always_on_top(true);
    if urgent {
        let _ = window.show();
        let _ = window.set_focus();
    } else {
        quiet_window::show(&window);
    }
}

/// From a popup: a click on the card (or "Open task") opens that page in the portal;
/// "Dismiss" just closes it. `upto` is the newest one the popup has shown: anything that came
/// after it is shown next, not lost. `faded` is a card that went away by itself: it was not
/// read, so it stays in the Windows notification centre.
/// `async` for the same reason as desktop_notify: it may build the main window again.
#[tauri::command]
async fn alert_action(app: AppHandle, kind: String, open: bool, faded: Option<bool>, upto: Option<u64>) {
    let kind: &'static str = if kind == "urgent" { "urgent" } else { "toast" };
    let upto = upto.unwrap_or(u64::MAX);
    let (shown, more) = {
        let alerts = app.state::<Alerts>();
        let mut list = alerts.list(kind).lock().unwrap();
        let shown = list.iter().filter(|a| a.seq <= upto).last().cloned();
        list.retain(|a| a.seq > upto);
        (shown, !list.is_empty())
    };
    if !faded.unwrap_or(false) {
        if let Some(alert) = &shown {
            action_center::forget(&app, alert);
        }
    }
    if more {
        let _ = app.emit_to(kind, "alert-changed", false);
    } else if let Some(window) = app.get_webview_window(kind) {
        if kind == "urgent" {
            let _ = window.hide();
        } else {
            quiet_window::hide(&window);
        }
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

// ---------- background check ----------
// The portal hands the app a token that can only read the person's own notifications. The app
// then asks the server every few seconds by itself, window open or not, portal signed in or
// not. Signing out of the portal clears it.

const FEED_EVERY: Duration = Duration::from_secs(10);
const SESSION_FILE: &str = "feed-session.json";

#[derive(Clone, Serialize, Deserialize, Default)]
struct Session {
    api: String,
    token: String,
    user: String,
    /// Where the last check stopped; the server sets it.
    #[serde(default)]
    cursor: Option<String>,
}

#[derive(Default)]
struct Feed {
    session: Mutex<Option<Session>>,
    wake: AtomicBool,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct FeedReply {
    notifications: Vec<FeedItem>,
    cursor: Option<String>,
    token: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct FeedItem {
    id: String,
    title: String,
    text: String,
    link: String,
    group: String,
    urgent: bool,
    task_given: bool,
    check: bool,
}

fn load_session(app: &AppHandle) -> Option<Session> {
    let file = app.path().app_data_dir().ok()?.join(SESSION_FILE);
    serde_json::from_slice(&std::fs::read(file).ok()?).ok()
}

fn save_session(app: &AppHandle, session: Option<&Session>) {
    let Ok(dir) = app.path().app_data_dir() else { return };
    let file = dir.join(SESSION_FILE);
    match session.and_then(|s| serde_json::to_vec(s).ok()) {
        Some(bytes) => {
            let _ = std::fs::create_dir_all(&dir);
            let _ = std::fs::write(file, bytes);
        }
        None => {
            let _ = std::fs::remove_file(file);
        }
    }
}

/// The API address the portal uses: https, or this computer while testing.
fn allowed_api(api: &str) -> bool {
    Url::parse(api)
        .map(|u| u.scheme() == "https" || matches!(u.host_str(), Some("localhost") | Some("127.0.0.1")))
        .unwrap_or(false)
}

/// From the portal after sign-in: the token for the background check. Without a token
/// (signing out) the check stops and the token is forgotten.
#[tauri::command]
fn desktop_session(app: AppHandle, api: Option<String>, token: Option<String>, user: Option<String>) {
    let feed = app.state::<Feed>();
    let mut current = feed.session.lock().unwrap();
    let next = match (api, token, user) {
        (Some(api), Some(token), Some(user)) if allowed_api(&api) && !token.is_empty() && !user.is_empty() => {
            // The same person again keeps their place, so nothing that came meanwhile is skipped.
            let cursor = current.as_ref().filter(|s| s.user == user).and_then(|s| s.cursor.clone());
            Some(Session { api: api.trim_end_matches('/').to_string(), token, user, cursor })
        }
        _ => None,
    };
    save_session(&app, next.as_ref());
    *current = next;
    feed.wake.store(true, Ordering::Relaxed);
}

fn check_feed(app: &AppHandle, agent: &ureq::Agent, session: &Session) {
    let mut request = agent
        .get(&format!("{}/notifications/desktop/feed", session.api))
        .set("Authorization", &format!("Bearer {}", session.token));
    if let Some(cursor) = &session.cursor {
        request = request.query("since", cursor);
    }
    let reply: FeedReply = match request.call() {
        Ok(response) => match response.into_string().ok().and_then(|t| serde_json::from_str(&t).ok()) {
            Some(reply) => reply,
            None => return,
        },
        Err(ureq::Error::Status(401, _)) => {
            // Signed out, or the account was closed: stop until the portal signs in again.
            let feed = app.state::<Feed>();
            let mut current = feed.session.lock().unwrap();
            if current.as_ref().is_some_and(|s| s.token == session.token) {
                *current = None;
                save_session(app, None);
            }
            return;
        }
        Err(_) => return, // no internet or the server is busy: try again next time
    };
    for item in reply.notifications {
        let url = if is_portal_path(&item.link) {
            item.link.clone()
        } else if item.task_given {
            "/it?tab=mywork".to_string()
        } else {
            String::new()
        };
        let id = item.id.clone();
        let shown = deliver(
            app,
            Incoming {
                id: item.id,
                group: item.group,
                title: if item.title.is_empty() { "Trade Ethiopia".into() } else { item.title },
                body: item.text,
                url,
                urgent: item.urgent,
            },
        );
        // "Send test alert": tell the sender the card is on screen.
        if shown && item.check && !tag(&id).is_empty() {
            let _ = agent
                .post(&format!("{}/notifications/desktop/feed/shown/{}", session.api, tag(&id)))
                .set("Authorization", &format!("Bearer {}", session.token))
                .call();
        }
    }
    let feed = app.state::<Feed>();
    let mut current = feed.session.lock().unwrap();
    if let Some(live) = current.as_mut().filter(|s| s.user == session.user) {
        if reply.cursor.is_some() {
            live.cursor = reply.cursor;
        }
        if let Some(token) = reply.token.filter(|t| !t.is_empty()) {
            live.token = token;
        }
        save_session(app, Some(&*live));
    }
}

fn watch_feed(app: AppHandle) {
    std::thread::spawn(move || {
        let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(20)).build();
        loop {
            let session = app.state::<Feed>().session.lock().unwrap().clone();
            if let Some(session) = session {
                check_feed(&app, &agent, &session);
            }
            // Wait, but start at once after a new sign-in.
            let feed = app.state::<Feed>();
            for _ in 0..FEED_EVERY.as_secs() {
                if feed.wake.swap(false, Ordering::Relaxed) {
                    break;
                }
                std::thread::sleep(Duration::from_secs(1));
            }
        }
    });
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

/// "Task update · 3 updates": the title with how many this one stands for.
#[cfg_attr(not(windows), allow(dead_code))]
fn counted_title(alert: &Alert) -> String {
    match alert.count {
        0 | 1 => alert.title.clone(),
        n if alert.group.starts_with("task") => format!("{} · {n} updates", alert.title),
        n => format!("{} · {n} times", alert.title),
    }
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
            xml_escape(&super::counted_title(alert)),
            xml_escape(&alert.body),
        );
        let doc = XmlDocument::new()?;
        doc.LoadXml(&HSTRING::from(xml.as_str()))?;
        let toast = ToastNotification::CreateToastNotification(&doc)?;
        toast.SetSuppressPopup(true)?;
        if !alert.tag().is_empty() {
            toast.SetTag(&HSTRING::from(alert.tag()))?;
            toast.SetGroup(&HSTRING::from(GROUP))?;
        }
        ToastNotificationManager::CreateToastNotifierWithId(&app_id(app))?.Show(&toast)
    }

    /// Read in the app: take it out of the notification centre.
    pub fn forget(app: &AppHandle, alert: &Alert) {
        if alert.tag().is_empty() {
            return;
        }
        if let Ok(history) = ToastNotificationManager::History() {
            let _ = history.RemoveGroupedTagWithId(&HSTRING::from(alert.tag()), &HSTRING::from(GROUP), &app_id(app));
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
            false,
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
        .manage(Delivery::default())
        .manage(Feed::default())
        .invoke_handler(tauri::generate_handler![
            portal_url,
            portal_offline_ready,
            offline_ready,
            desktop_notify,
            desktop_session,
            alert_data,
            alert_present,
            alert_action
        ])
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
            // The sign-in for the background check is kept between starts.
            *handle.state::<Feed>().session.lock().unwrap() = load_session(&handle);
            watch_feed(handle.clone());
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
