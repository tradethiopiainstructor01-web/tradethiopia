// Turning device notifications on and off for this browser.
import axios from 'axios';

const API = () => `${import.meta.env.VITE_API_URL}/api/notifications/push`;
const auth = (token) => ({ headers: { Authorization: `Bearer ${token}` } });
const flag = (userId) => `it-push-on:${userId}`;

export const isPushSupported = () => (
  typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
);

const currentSubscription = async () => {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) || null;
};

const keyBytes = (base64url) => {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  return Uint8Array.from(window.atob(base64), (c) => c.charCodeAt(0));
};

const sameKey = (buffer, bytes) => {
  if (!buffer) return true; // the browser does not say; keep the subscription
  const a = new Uint8Array(buffer);
  return a.length === bytes.length && a.every((v, i) => v === bytes[i]);
};

const connect = async (token, welcome) => {
  await navigator.serviceWorker.register('/push-sw.js');
  const reg = await navigator.serviceWorker.ready;
  const { data } = await axios.get(`${API()}/key`, auth(token));
  const key = keyBytes(data.publicKey);
  let sub = await reg.pushManager.getSubscription();
  // A subscription made for an older server key would never receive anything: replace it.
  if (sub && !sameKey(sub.options?.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub = sub || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await axios.post(`${API()}/subscribe`, { subscription: sub.toJSON(), welcome }, auth(token));
};

/** 'on' | 'off' | 'blocked' | 'unsupported'. Reconnects by itself after a new login. */
export const getPushState = async (user) => {
  if (!isPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted' || localStorage.getItem(flag(user._id)) !== '1') return 'off';
  await connect(user.token, false);
  return 'on';
};

/** Must run from a click: the browser asks the person for permission. */
export const turnPushOn = async (user) => {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  await connect(user.token, true);
  localStorage.setItem(flag(user._id), '1');
  return 'on';
};

export const turnPushOff = async (user) => {
  const sub = await currentSubscription();
  if (sub) {
    await axios.post(`${API()}/unsubscribe`, { endpoint: sub.endpoint }, auth(user.token)).catch(() => {});
    await sub.unsubscribe();
  }
  localStorage.removeItem(flag(user._id));
  return 'off';
};

/** On log out this device goes quiet, so the next person never sees someone else's tasks. */
export const silencePushOnLogout = async () => {
  if (!isPushSupported()) return;
  try { await (await currentSubscription())?.unsubscribe(); } catch { /* nothing to silence */ }
};
