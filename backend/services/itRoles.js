// IT department roles: IT Manager > IT Team Leader > IT Officer.
const User = require('../models/user.model');

const normalizeRole = (role = '') => String(role || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const isItManagerRole = (role) => ['admin', 'itmanager', 'itadmin'].includes(normalizeRole(role));
const isItLeaderRole = (role) => ['itteamleader', 'itleader'].includes(normalizeRole(role));
// Manager or Team Leader.
const isItLeadRole = (role) => isItManagerRole(role) || isItLeaderRole(role);

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A Team Leader may not put work on the IT Manager; only the Manager assigns across the whole team.
// Returns an error message, or null when the assignment is allowed.
const managerAssigneeError = async (req, names = []) => {
  if (!req.user || isItManagerRole(req.user.role)) return null;
  const wanted = [...new Set((Array.isArray(names) ? names : [names]).map((n) => String(n || '').trim()).filter(Boolean))];
  if (!wanted.length) return null;
  const patterns = wanted.map((n) => new RegExp(`^${escapeRegex(n)}$`, 'i'));
  const managers = await User.find({
    role: { $regex: /^(it ?manager|it ?admin|admin)$/i },
    $or: [{ fullName: { $in: patterns } }, { username: { $in: patterns } }, { email: { $in: patterns } }],
  }).select('fullName username').lean();
  if (!managers.length) return null;
  const who = managers.map((m) => m.fullName || m.username).join(', ');
  return `Only the IT Manager can assign work to ${who}.`;
};

module.exports = { normalizeRole, isItManagerRole, isItLeaderRole, isItLeadRole, managerAssigneeError };
