# Trade Ethiopia desktop app (Windows and Ubuntu)

The staff portal in its own window, built with [Tauri](https://tauri.app). It is free and light (about 2 MB to download). It uses the Edge WebView2 that comes with Windows, and WebKitGTK on Ubuntu.

## What it does
- **Opens the portal.** Each person signs in with the account HR gave them and lands on their own dashboard. Portal updates appear at once, with no reinstall.
- **Starts with Windows** and stays in the tray near the clock. Closing the window keeps it running. You can turn this off with **Start with Windows** in the tray menu.
- **Only one copy runs.** Opening the app again brings the running window forward.
- **Notifications:** every new notification shows as a normal Windows notification.
- **Urgent popup:** a task given to the person with **Urgent** or **High** priority (also *Critical*) opens a popup in the bottom-right corner, above every window, like the low-battery warning. It plays a short chime and stays until the person presses **Open task** or **Later**. It does not take the keyboard away from what they are typing.
- **No internet:** a branded "No internet connection" screen appears, and the portal opens by itself when the connection is back.
- **Safe browsing:** the window only shows the portal. Any other link opens in the normal browser, and the portal page may ask the app for nothing except showing a notification.

## Build the installer
**On GitHub (no setup needed):** open the **Actions** tab, choose **Desktop app** and click **Run workflow**. Download `TradeEthiopia-Setup` from the finished run. Pushing a tag such as `desktop-v1.0.0` also publishes the installer as a GitHub release.

**On a Windows computer:** this needs [Rust](https://rustup.rs) and the *Visual Studio Build Tools* (Desktop development with C++). Then:
```
cd desktop
npm install
npm run build      # installer: src-tauri/target/release/bundle/nsis/
npm run dev        # run it without installing
```
To test against a local portal, set `TE_PORTAL_URL=http://localhost:5173` before `npm run dev`.

## Files
| System | File | How to install |
|---|---|---|
| Windows 10/11 | `TradeEthiopia-Setup.exe` | Open it (SmartScreen: **More info → Run anyway**) |
| Ubuntu 22.04+ / Debian / Mint | `TradeEthiopia-amd64.deb` | Open it in the App Center and choose **Install**, or `sudo apt install ./TradeEthiopia-amd64.deb` |
| Other Linux (x86_64) | `TradeEthiopia-x86_64.AppImage` | Allow it to run as a program, then open it |

On Ubuntu the app runs through XWayland, so the popups can sit in the corner and the middle of the screen (Wayland does not let apps place their own windows).

## How staff get it
The website recognises the computer's operating system and offers the right file: the installer on Windows, the `.deb` on Ubuntu (with the AppImage as an alternative). It invites signed-in people to install the app, with a card at the bottom right. "Later" hides the card for 3 days. Once someone has signed in through the app, the website stops asking, in every browser.

The button downloads from the newest GitHub release. On each system the invitation appears only once a file for it exists (the server checks GitHub at most once an hour), so it starts by itself after the first `desktop-v…` tag. To host the installer somewhere else, set `DESKTOP_DOWNLOAD_URL` on the backend.

## Logo
`src-tauri/app-icon.png` is the source of every icon. After changing it, run `npm run icons`.

## Note
The installer is not code-signed, because certificates cost money. The first time someone installs it, Windows shows *"Windows protected your PC"*. Click **More info → Run anyway**.
