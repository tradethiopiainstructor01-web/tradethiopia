// Sends errors that happen on someone's screen to the System logs (IT dashboard → System logs),
// so the IT Manager sees problems people never report. The same error is sent once a minute
// at most, and a page sends at most a few in all. Failed API calls are not sent: the server
// already logs its own errors.
import axios from '../services/axiosInstance';
import { isDesktopApp } from '../desktop/isDesktopApp';

const MAX_PER_PAGE = 15;
const SAME_ERROR_MS = 60 * 1000;
const NOISE = [/ResizeObserver loop/i, /^Script error\.?$/i, /Non-Error promise rejection/i, /AbortError/i, /canceled/i];

let sent = 0;
const lastSent = new Map();

export const reportError = (error, extra = {}) => {
  try {
    if (error?.isAxiosError || error?.name === 'AxiosError') return;
    const message = String(error?.message || error || '').slice(0, 500);
    if (!message || NOISE.some((r) => r.test(message))) return;
    const now = Date.now();
    if (sent >= MAX_PER_PAGE || now - (lastSent.get(message) || 0) < SAME_ERROR_MS) return;
    lastSent.set(message, now);
    sent += 1;
    axios.post('/logs/client', {
      message,
      stack: String(error?.stack || extra.componentStack || '').slice(0, 3000),
      page: window.location.pathname,
      source: isDesktopApp() ? 'desktop' : 'website',
      userAgent: navigator.userAgent,
    }).catch(() => {});
  } catch { /* reporting must never cause another error */ }
};

export const startErrorReporting = () => {
  if (typeof window === 'undefined') return;
  window.addEventListener('error', (event) => reportError(event.error || event.message));
  window.addEventListener('unhandledrejection', (event) => reportError(event.reason));
};
