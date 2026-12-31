// "Send test alert": a real notification ("New notification") sent to chosen people, so a
// manager can see that alerts reach them. It travels exactly like any other notification
// (desktop app, browser notifications, the bell), and records what happened to it:
//   sentAt    the server created it
//   appOnline the person's desktop app was connected at that moment
//   shownAt   the desktop app put the card on the screen (reported by the app)
//   openedAt  the person clicked it and the page opened
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const User = require('../models/user.model');
const { room } = require('./desktopEvents');

let io = null;
const setAlertCheckServer = (server) => { io = server; };

const TEXT = 'You have a new notification. Click to open it.';
const MAX_PEOPLE = 200;
const RECENT_DAYS = 7;
const INSTALLED_DAYS = 30;

const nameOf = (u) => u?.fullName || u?.username || u?.email || 'Someone';

/** Is this person's desktop app connected right now? */
const appOnline = async (userId) => {
  if (!io) return false;
  try {
    return (await io.in(room(userId)).fetchSockets()).length > 0;
  } catch {
    return false;
  }
};

const isActive = (u) => u && !u.resignedAt && u.status !== 'inactive';

/** Everyone who can be checked, with whether their app is installed and running now. */
const listPeople = async () => {
  const users = await User.find({ resignedAt: null, status: { $ne: 'inactive' } })
    .select('_id fullName username email department role jobTitle desktopAppSeenAt').lean();
  const now = Date.now();
  const people = await Promise.all(users.map(async (u) => ({
    _id: String(u._id),
    name: nameOf(u),
    department: u.department || '',
    jobTitle: u.jobTitle || u.role || '',
    appInstalled: Boolean(u.desktopAppSeenAt) && now - new Date(u.desktopAppSeenAt).getTime() < INSTALLED_DAYS * 86400000,
    appLastSeen: u.desktopAppSeenAt || null,
    appOnline: await appOnline(u._id),
  })));
  return people.sort((a, b) => a.name.localeCompare(b.name));
};

/** Send the alert to each chosen person. Returns how many were sent. */
const sendChecks = async (sender, userIds = [], { urgent = false } = {}) => {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map(String))]
    .filter((id) => mongoose.isValidObjectId(id)).slice(0, MAX_PEOPLE);
  if (!ids.length) {
    const error = new Error('Choose at least one person.');
    error.status = 400;
    throw error;
  }
  const users = (await User.find({ _id: { $in: ids } }).select('_id resignedAt status').lean()).filter(isActive);
  const sentAt = new Date();
  const docs = await Promise.all(users.map(async (u) => {
    const _id = new mongoose.Types.ObjectId();
    return {
      _id,
      user: u._id,
      text: TEXT,
      type: 'general',
      category: 'general',
      link: `/alert-received/${_id}`,
      createdAt: sentAt,
      metadata: {
        alertCheck: true,
        urgent: Boolean(urgent),
        sentBy: String(sender._id),
        sentByName: nameOf(sender),
        appOnline: await appOnline(u._id),
        shownAt: null,
        openedAt: null,
      },
    };
  }));
  if (docs.length) await Notification.insertMany(docs);
  return { sent: docs.length };
};

/** The checks of the last week, newest first, with what happened to each. */
const recentChecks = async () => {
  const since = new Date(Date.now() - RECENT_DAYS * 86400000);
  const docs = await Notification.find({ 'metadata.alertCheck': true, createdAt: { $gte: since } })
    .sort({ createdAt: -1 }).limit(300).populate('user', 'fullName username email department').lean();
  return docs.map((n) => ({
    id: String(n._id),
    person: nameOf(n.user),
    personId: n.user?._id ? String(n.user._id) : '',
    department: n.user?.department || '',
    sentAt: n.createdAt,
    sentBy: n.metadata?.sentByName || '',
    urgent: Boolean(n.metadata?.urgent),
    appOnline: Boolean(n.metadata?.appOnline),
    shownAt: n.metadata?.shownAt || null,
    openedAt: n.metadata?.openedAt || null,
  }));
};

const STAGES = { shown: 'metadata.shownAt', opened: 'metadata.openedAt' };

/**
 * The recipient's own report: the card was put on screen, or they opened it.
 * Only the person it was sent to can report, and only the first time counts.
 * Returns who sent it, for the page the person lands on.
 */
const recordReceipt = async (userId, id, stage) => {
  const field = STAGES[stage];
  if (!field || !mongoose.isValidObjectId(id)) return null;
  const filter = { _id: id, user: userId, 'metadata.alertCheck': true };
  const now = new Date();
  await Notification.updateOne({ ...filter, [field]: null }, { $set: { [field]: now, ...(stage === 'opened' ? { read: true } : {}) } });
  // Opening it also means it was on screen, if the app did not say so (e.g. opened from the bell).
  if (stage === 'opened') await Notification.updateOne({ ...filter, 'metadata.shownAt': null }, { $set: { 'metadata.shownAt': now } });
  const doc = await Notification.findOne(filter).select('metadata createdAt').lean();
  return doc ? { sentBy: doc.metadata?.sentByName || '', sentAt: doc.createdAt } : null;
};

module.exports = { setAlertCheckServer, listPeople, sendChecks, recentChecks, recordReceipt, TEXT };
