// Live notifications for the Trade Ethiopia desktop app.
// The app joins its own room only after proving who it is with the login token,
// so nobody can listen to someone else's notifications.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/user.model');
const { isClosedAccount } = require('../middleware/auth');

let io = null;
const room = (userId) => `desktop:${userId}`;

const setDesktopServer = (server) => { io = server; };

/** Socket handler for 'desktop:register'. Answers { ok } through the acknowledgement. */
const registerDesktop = async (socket, token, reply = () => {}) => {
  try {
    const { id } = jwt.verify(String(token || ''), process.env.JWT_SECRET);
    const user = await User.findById(id).select('_id resignedAt desktopAppSeenAt').lean();
    if (!user || isClosedAccount(user)) return reply({ ok: false });
    // One person per app window: leave any room from an earlier login.
    [...socket.rooms].filter((r) => r.startsWith('desktop:')).forEach((r) => socket.leave(r));
    socket.join(room(user._id));
    // Remember that this person has the app, at most once an hour.
    const seen = user.desktopAppSeenAt ? new Date(user.desktopAppSeenAt).getTime() : 0;
    if (Date.now() - seen > 3600 * 1000) {
      await User.updateOne({ _id: user._id }, { $set: { desktopAppSeenAt: new Date() } }).catch(() => {});
    }
    return reply({ ok: true });
  } catch {
    return reply({ ok: false });
  }
};

// Only a task given to this person with a high priority interrupts them with the popup.
const URGENT_PRIORITIES = new Set(['urgent', 'high', 'highest', 'critical', 'blocker']);
const isUrgentPriority = (value) => URGENT_PRIORITIES.has(String(value || '').trim().toLowerCase());
const isAssignment = (n) => Boolean(n.metadata?.taskGiven) || (Boolean(n.taskId) && n.type === 'task');

const taskPriority = async (n) => {
  if (n.metadata?.priority) return n.metadata.priority;
  if (n.itTaskId) return (await require('../models/ITTask').findById(n.itTaskId).select('priority').lean())?.priority;
  if (n.taskId) return (await require('../models/Task').findById(n.taskId).select('priority').lean())?.priority;
  return '';
};

const isUrgent = async (n) => {
  if (n.metadata?.urgent === true) return true;
  if (!isAssignment(n)) return false;
  try { return isUrgentPriority(await taskPriority(n)); } catch { return false; }
};

// The card's title, decided here so the app's background check and the portal say the same.
const TITLES = { document: 'Document update', request: 'New request', task: 'Task update', onboarding: 'Onboarding update' };
const titleFor = (n, urgent) => {
  if (n.metadata?.alertCheck) return 'New notification';
  if (urgent) return 'Urgent task for you';
  if (isAssignment(n)) return 'New task for you';
  const kind = String(n.category || n.type || '').toLowerCase();
  const key = Object.keys(TITLES).find((k) => kind.includes(k));
  return TITLES[key] || 'Trade Ethiopia';
};

// Notifications about the same thing (one task, or the same message again) share a group, so
// the app shows one card that counts them instead of a new card for each.
const groupFor = (n) => {
  const task = n.itTaskId || n.taskId || n.metadata?.taskId;
  if (task) return `task${String(task)}`;
  const text = String(n.text || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return text ? `text${crypto.createHash('sha1').update(text).digest('hex').slice(0, 24)}` : '';
};

const shape = (n, urgent) => ({
  id: String(n._id),
  title: titleFor(n, urgent),
  group: groupFor(n),
  text: String(n.text || '').slice(0, 300),
  type: n.type || 'general',
  category: n.category || 'general',
  link: typeof n.link === 'string' && n.link.startsWith('/') ? n.link : '',
  taskGiven: isAssignment(n),
  // A "Send test alert" check: the app reports back when the card is on screen.
  check: Boolean(n.metadata?.alertCheck),
  urgent,
  createdAt: n.createdAt || new Date(),
});

/** Called for every new Notification document. */
const emitDesktopNotifications = async (docs = []) => {
  if (!io) return;
  await Promise.all(docs.filter((n) => n?.user && n?.text).map(async (n) => {
    io.to(room(n.user)).emit('desktop:notification', shape(n, await isUrgent(n)));
  }));
};

/**
 * The desktop app's safety net: this person's unread notifications newer than `since`, so
 * nothing is missed while the live connection was down (sleep, no internet, a server restart).
 * Only the signed-in person's own notifications, at most 20, newest first.
 */
const RECENT_LIMIT = 20;
const recentForDesktop = async (userId, since) => {
  const after = new Date(since);
  const filter = { user: userId, read: false };
  if (since && !Number.isNaN(after.getTime())) filter.createdAt = { $gt: after };
  const docs = await require('../models/Notification').find(filter).sort({ createdAt: -1 }).limit(RECENT_LIMIT).lean();
  return Promise.all(docs.map(async (n) => shape(n, await isUrgent(n))));
};

// ---------- the app's own background check ----------
// The portal page stops asking while the app sits in the tray (its login lasts an hour), so the
// app asks by itself. It gets its own token that can only read this person's notifications:
// signed with a different key, so the rest of the API refuses it.
const FEED_DAYS = 60;
const FEED_RENEW_MS = 7 * 86400000;
const feedKey = () => crypto.createHash('sha256').update(`${process.env.JWT_SECRET}:desktop-feed`).digest('hex');
const feedToken = (userId) => jwt.sign({ id: String(userId), scope: 'desktop-feed' }, feedKey(), { expiresIn: `${FEED_DAYS}d` });

const markSeen = async (user) => {
  const seen = user.desktopAppSeenAt ? new Date(user.desktopAppSeenAt).getTime() : 0;
  if (Date.now() - seen > 3600 * 1000) {
    await User.updateOne({ _id: user._id }, { $set: { desktopAppSeenAt: new Date() } }).catch(() => {});
  }
};

/** The person behind a feed token, or null (bad, expired, or the account is closed). */
const feedUser = async (token) => {
  try {
    const claims = jwt.verify(String(token || ''), feedKey());
    if (claims.scope !== 'desktop-feed') return null;
    const user = await User.findById(claims.id).select('_id resignedAt desktopAppSeenAt').lean();
    if (!user || isClosedAccount(user)) return null;
    return { user, issuedAt: (claims.iat || 0) * 1000 };
  } catch {
    return null;
  }
};

/**
 * The app's check: this person's unread notifications after `since`, oldest first, and the
 * marker to send next time. Without `since` (a new sign-in) it only starts counting from now.
 * A token older than a week is swapped for a new one, so a running app never signs out.
 */
const desktopFeed = async ({ user, issuedAt }, since) => {
  await markSeen(user);
  const start = since && !Number.isNaN(new Date(since).getTime()) ? new Date(since).toISOString() : '';
  // Oldest first, so a burst bigger than one page is delivered over the next checks, not skipped.
  const docs = start
    ? await require('../models/Notification').find({ user: user._id, read: false, createdAt: { $gt: new Date(start) } }).sort({ createdAt: 1 }).limit(RECENT_LIMIT).lean()
    : [];
  const notifications = await Promise.all(docs.map(async (n) => shape(n, await isUrgent(n))));
  const newest = notifications[notifications.length - 1];
  const cursor = newest ? new Date(newest.createdAt).toISOString() : (start || new Date().toISOString());
  const renewed = Date.now() - issuedAt > FEED_RENEW_MS ? feedToken(user._id) : undefined;
  return { notifications, cursor, ...(renewed ? { token: renewed } : {}) };
};

// Where the website sends people to get the app: the newest GitHub release (free hosting).
// One file per operating system; the website picks the one for the person's computer.
// Until a file has been published, nobody on that system is invited.
const RELEASE_API = 'https://api.github.com/repos/tradethiopiainstructor01-web/tradethiopia/releases/latest';
const ASSETS = {
  windows: 'TradeEthiopia-Setup.exe',
  deb: 'TradeEthiopia-amd64.deb', // Ubuntu, Debian, Mint
  appimage: 'TradeEthiopia-x86_64.AppImage', // other Linux versions
};
const NONE = { windows: '', deb: '', appimage: '' };
const CHECK_MS = 3600 * 1000;
let release = { downloads: NONE, at: 0 };
let checking = null;

const fromRelease = (assets = []) => Object.fromEntries(Object.entries(ASSETS).map(([os, name]) => [
  os, assets.find((a) => a.name === name)?.browser_download_url || '',
]));

const findDownloads = async () => {
  if (Date.now() - release.at >= CHECK_MS) {
    checking = checking || require('axios').get(RELEASE_API, { timeout: 8000, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'trade-ethiopia-portal' } })
      .then(({ data }) => fromRelease(data?.assets))
      .catch((error) => (error.response?.status === 404 ? NONE : release.downloads)) // keep the last answer when GitHub is unreachable
      .then((downloads) => { release = { downloads, at: Date.now() }; return downloads; })
      .finally(() => { checking = null; });
    await checking;
  }
  // A host of your own can replace the Windows installer.
  return process.env.DESKTOP_DOWNLOAD_URL ? { ...release.downloads, windows: process.env.DESKTOP_DOWNLOAD_URL } : release.downloads;
};

// The app checks in every time it connects (at most once an hour is saved), so a
// running app always counts as installed. After this long without a check-in it is
// treated as removed, and the website offers the download again.
const INSTALLED_DAYS = 30;

/** For the website's invitation: does this person have the desktop app, and what is there to download? */
const desktopStatus = async (user) => {
  const downloads = await findDownloads();
  const seen = user?.desktopAppSeenAt ? new Date(user.desktopAppSeenAt).getTime() : 0;
  const installed = Boolean(seen) && Date.now() - seen < INSTALLED_DAYS * 86400000;
  // downloadUrl: the Windows installer, for pages loaded before this change.
  return { installed, downloads, downloadUrl: downloads.windows };
};

module.exports = { feedToken, feedUser, desktopFeed, groupFor, setDesktopServer, desktopStatus, findDownloads, registerDesktop, emitDesktopNotifications, recentForDesktop, isUrgentPriority, room };
