/** True inside the Trade Ethiopia desktop app (Tauri), false in a normal browser. */
export const isDesktopApp = () => typeof window !== 'undefined' && Boolean(window.__TAURI__?.core?.invoke);
