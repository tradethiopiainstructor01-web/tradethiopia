// Who has the IT workspace open, and who has opened the tasks they were given.
const ITPresence = require('../models/ITPresence');
const ITTask = require('../models/ITTask');
const User = require('../models/user.model');
const { normalizeRole, isItManagerRole, isItLeadRole } = require('../services/itRoles');

const IT_TEAM = new Set(['admin', 'itmanager', 'itadmin', 'it', 'itstaff', 'itteamleader', 'itleader', 'itofficer']);
// The page reports every 45 seconds; browsers slow background tabs to about one a minute.
const ONLINE_MS = 150 * 1000;

const isOnline = (row, now = Date.now()) => Boolean(row) && !row.loggedOut && now - new Date(row.lastSeenAt).getTime() < ONLINE_MS;

// POST /api/it/presence { loggedOut? } — "I am here". Leads get the team's status back.
const ping = async (req, res) => {
  try {
    if (!IT_TEAM.has(normalizeRole(req.user.role))) return res.status(403).json({ success: false, message: 'Only for the IT team.' });
    await ITPresence.updateOne(
      { user: req.user._id },
      { $set: { lastSeenAt: new Date(), loggedOut: req.body?.loggedOut === true } },
      { upsert: true },
    );
    if (!isItLeadRole(req.user.role)) return res.json({ success: true, data: [] });

    const rows = await ITPresence.find({}).lean();
    const people = await User.find({ _id: { $in: rows.map((r) => r.user) }, status: 'active' }).select('role').lean();
    const roles = new Map(people.map((p) => [String(p._id), p.role]));
    // The Team Leader sees nothing about the IT Manager.
    const visible = rows.filter((r) => roles.has(String(r.user)) && (isItManagerRole(req.user.role) || !isItManagerRole(roles.get(String(r.user)))));
    return res.json({ success: true, data: visible.map((r) => ({ user: r.user, online: isOnline(r), lastSeenAt: r.lastSeenAt })) });
  } catch (error) {
    console.error('presence', error);
    return res.status(500).json({ success: false, message: 'Could not update who is online.' });
  }
};

// POST /api/it/:id/seen — the first time an assignee opens the task. Does not count as an
// update of the task, so "no movement" reminders still work.
const markSeen = async (req, res) => {
  try {
    const task = await ITTask.findById(req.params.id).select('assignedTo taskLeader seenBy').lean();
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
    const mine = [req.user.fullName, req.user.name, req.user.username, req.user.email].map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);
    const name = [...(task.assignedTo || []), task.taskLeader].map((v) => String(v || '').trim()).find((n) => n && mine.includes(n.toLowerCase()));
    if (!name) return res.status(403).json({ success: false, message: 'Only the people on this task are recorded.' });
    await ITTask.updateOne(
      { _id: task._id, 'seenBy.user': { $ne: req.user._id } },
      { $push: { seenBy: { user: req.user._id, name, at: new Date() } } },
      { timestamps: false },
    );
    const fresh = await ITTask.findById(task._id).select('seenBy').lean();
    return res.json({ success: true, data: { _id: task._id, seenBy: fresh?.seenBy || [] } });
  } catch (error) {
    console.error('markSeen', error);
    return res.status(500).json({ success: false, message: 'Could not record that the task was opened.' });
  }
};

module.exports = { ping, markSeen, isOnline, ONLINE_MS };
