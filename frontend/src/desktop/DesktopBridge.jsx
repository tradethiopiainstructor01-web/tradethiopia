// Connects the portal to the Trade Ethiopia desktop app. In a normal browser it does nothing.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import axios from '../services/axiosInstance';
import { useUserStore } from '../store/user';
import { getRoleDashboardPath } from '../utils/dashboardAccess';
import { isDesktopApp } from './isDesktopApp';


const invoke = (command, args) => window.__TAURI__.core.invoke(command, args).catch(() => {});
const socketBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
// The live server does not accept WebSockets, so start on long-polling (works everywhere) and
// move up to a WebSocket only where one is allowed. Starting on a WebSocket never connected there.
const SOCKET_OPTIONS = { transports: ['polling', 'websocket'] };
// The safety net also asks the server this often, in case the live connection missed something.
const CATCH_UP_MS = 30 * 1000;
const SHOWN_LIMIT = 200;
const FIRST_LOOK_BACK_MS = 10 * 60 * 1000;
const cursorKey = (id) => `te-desktop-cursor:${id}`;
const isPortalPath = (path) => typeof path === 'string' && path.startsWith('/') && !path.startsWith('//');

// The server names the card (n.title); this is for a server from before that.
const TITLES = { documents: 'Document update', requests: 'New request', tasks: 'Task update', onboarding: 'Onboarding update' };
const titleFor = (n) => {
  if (n.check) return 'New notification';
  if (n.urgent) return 'Urgent task for you';
  if (n.taskGiven) return 'New task for you';
  const key = Object.keys(TITLES).find((k) => String(n.category || n.type || '').toLowerCase().includes(k.slice(0, -1)));
  return TITLES[key] || 'Trade Ethiopia';
};

export default function DesktopBridge() {
  const currentUser = useUserStore((s) => s.currentUser);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const desktop = isDesktopApp();

  // The app opens on the login page; someone still signed in goes straight to their dashboard.
  useEffect(() => {
    if (desktop && currentUser?.token && (pathname === '/login' || pathname === '/')) {
      navigate(getRoleDashboardPath(currentUser.role), { replace: true });
    }
  }, [desktop, currentUser?.token, currentUser?.role, pathname, navigate]);

  // Once the portal is saved for offline use, the app may open it without internet.
  useEffect(() => {
    if (!desktop || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready.then(() => invoke('portal_offline_ready')).catch(() => {});
  }, [desktop]);

  // "Open" on a desktop alert brings the person to the page it is about.
  useEffect(() => {
    if (!desktop) return undefined;
    const open = (event) => { if (isPortalPath(event.detail)) navigate(event.detail); };
    window.addEventListener('te-desktop-open', open);
    return () => window.removeEventListener('te-desktop-open', open);
  }, [desktop, navigate]);

  // The app checks for new notifications by itself, also while it sits in the tray and after
  // this page's login has run out. It gets a token that can only read this person's own
  // notifications. An app from before this (no desktop_session) keeps using this page's checks.
  const [appChecks, setAppChecks] = useState(false);
  useEffect(() => {
    const userId = currentUser?._id;
    if (!desktop || !currentUser?.token || !userId) return undefined;
    let active = true;
    axios.post('/notifications/desktop/feed-token', {}, { skipAuthRedirect: true })
      .then(({ data }) => window.__TAURI__.core.invoke('desktop_session', {
        api: new URL(axios.defaults.baseURL || '/api', window.location.href).href,
        token: data.token,
        user: String(userId),
      }))
      .then(() => { if (active) setAppChecks(true); })
      .catch(() => { if (active) setAppChecks(false); });
    return () => { active = false; };
  }, [desktop, currentUser?.token, currentUser?._id]);

  // Every new notification for this person reaches the desktop at once. Only an urgent or
  // high-priority task given to them covers the screen; everything else is a normal notification.
  // Two ways in, so nothing is lost: the live connection, and a regular check for unread ones
  // newer than the last one shown (after sleep, lost internet or a server restart).
  useEffect(() => {
    const userId = currentUser?._id;
    if (!desktop || !currentUser?.token || !userId) return undefined;
    let active = true;
    const shown = new Set();
    // First time on this computer: only the last few minutes, not every old unread one.
    let cursor = localStorage.getItem(cursorKey(userId)) || new Date(Date.now() - FIRST_LOOK_BACK_MS).toISOString();

    const show = (n) => {
      const id = String(n.id || '');
      if (!active || (id && shown.has(id))) return;
      if (id) {
        shown.add(id);
        if (shown.size > SHOWN_LIMIT) shown.delete(shown.values().next().value);
      }
      const notify = window.__TAURI__.core.invoke('desktop_notify', {
        id,
        group: String(n.group || ''),
        title: n.title || titleFor(n),
        body: String(n.text || ''),
        url: isPortalPath(n.link) ? n.link : (n.taskGiven ? '/it?tab=mywork' : ''),
        urgent: Boolean(n.urgent),
      });
      // "Send test alert": tell the sender the card is on screen. An app that freezes or
      // fails here never answers, so the sender sees it was not shown.
      notify.then(() => { if (n.check && id) axios.post(`/notifications/alert-check/${id}/shown`).catch(() => {}); }).catch(() => {});
    };

    let checking = false;
    const catchUp = async () => {
      if (checking || !navigator.onLine) return;
      checking = true;
      try {
        const { data } = await axios.get('/notifications/desktop/recent', { params: { since: cursor } });
        const list = (data?.notifications || []).slice().reverse(); // oldest first
        if (!active) return;
        list.forEach(show);
        // Only this check moves the marker, so a live message cannot skip one missed before it.
        const newest = list[list.length - 1];
        if (newest?.createdAt) {
          cursor = new Date(newest.createdAt).toISOString();
          localStorage.setItem(cursorKey(userId), cursor);
        }
      } catch { /* try again on the next check */ } finally {
        checking = false;
      }
    };

    // The live connection makes it instant while this page is open. The app does the
    // catching up itself when it can; this page does it only for an older app.
    const socket = io(socketBaseUrl, SOCKET_OPTIONS);
    socket.on('connect', () => {
      socket.emit('desktop:register', currentUser.token, () => {});
      if (!appChecks) catchUp();
    });
    socket.on('desktop:notification', show);
    const timer = appChecks ? null : setInterval(catchUp, CATCH_UP_MS);
    if (!appChecks) {
      window.addEventListener('online', catchUp);
      catchUp();
    }
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('online', catchUp);
      socket.close();
    };
  }, [desktop, currentUser?.token, currentUser?._id, appChecks]);

  return null;
}
