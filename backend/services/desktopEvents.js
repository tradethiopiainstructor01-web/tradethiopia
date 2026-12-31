// Live notifications for the Trade Ethiopia desktop app.
// The app joins its own room only after proving who it is with the login token,
// so nobody can listen to someone else's notifications.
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

const shape = (n, urgent) => ({
  id: String(n._id),
  text: String(n.text || '').slice(0, 300),
  type: n.type || 'general',
  category: n.category || 'general',
  link: typeof n.link === 'string' && n.link.startsWith('/') ? n.link : '',
  taskGiven: isAssignment(n),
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

// Where the website sends people to get the app: the newest GitHub release (free hosting).
// Until an installer has been published, nobody is invited.
const RELEASE_API = 'https://api.github.com/repos/tradethiopiainstructor01-web/tradethiopia/releases/latest';
const ASSET_NAME = 'TradeEthiopia-Setup.exe';
const CHECK_MS = 3600 * 1000;
let release = { url: '', at: 0 };
let checking = null;

const findDownloadUrl = async () => {
  if (process.env.DESKTOP_DOWNLOAD_URL) return process.env.DESKTOP_DOWNLOAD_URL;
  if (Date.now() - release.at < CHECK_MS) return release.url;
  checking = checking || require('axios').get(RELEASE_API, { timeout: 8000, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'trade-ethiopia-portal' } })
    .then(({ data }) => (data?.assets || []).find((a) => a.name === ASSET_NAME)?.browser_download_url || '')
    .catch((error) => (error.response?.status === 404 ? '' : release.url)) // keep the last answer when GitHub is unreachable
    .then((url) => { release = { url, at: Date.now() }; return url; })
    .finally(() => { checking = null; });
  return checking;
};

/** For the website's invitation: has this person used the desktop app, and is there one to download? */
const desktopStatus = async (user) => ({ installed: Boolean(user?.desktopAppSeenAt), downloadUrl: await findDownloadUrl() });

module.exports = { setDesktopServer, desktopStatus, registerDesktop, emitDesktopNotifications, isUrgentPriority, room };
