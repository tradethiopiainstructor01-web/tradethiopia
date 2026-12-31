// Connects the portal to the Trade Ethiopia desktop app. In a normal browser it does nothing.
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { useUserStore } from '../store/user';
import { getRoleDashboardPath } from '../utils/dashboardAccess';
import { isDesktopApp } from './isDesktopApp';


const invoke = (command, args) => window.__TAURI__.core.invoke(command, args).catch(() => {});
const socketBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const isPortalPath = (path) => typeof path === 'string' && path.startsWith('/') && !path.startsWith('//');

const TITLES = { documents: 'Document update', requests: 'New request', tasks: 'Task update', onboarding: 'Onboarding update' };
const titleFor = (n) => {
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

  // Every new notification for this person reaches the desktop at once. Only an urgent or
  // high-priority task given to them covers the screen; everything else is a normal notification.
  useEffect(() => {
    if (!desktop || !currentUser?.token) return undefined;
    const socket = io(socketBaseUrl, { transports: ['websocket', 'polling'] });
    socket.on('connect', () => socket.emit('desktop:register', currentUser.token, () => {}));
    socket.on('desktop:notification', (n) => {
      invoke('desktop_notify', {
        title: titleFor(n),
        body: String(n.text || ''),
        url: isPortalPath(n.link) ? n.link : (n.taskGiven ? '/it?tab=mywork' : ''),
        urgent: Boolean(n.urgent),
      });
    });
    return () => socket.close();
  }, [desktop, currentUser?.token]);

  return null;
}
