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
  const patterns = wanted.map((n) => new RegExp(`^\\s*${escapeRegex(n)}\\s*$`, 'i'));
  const managers = await User.find({
    role: { $regex: /^(it ?manager|it ?admin|admin)$/i },
    $or: [{ fullName: { $in: patterns } }, { username: { $in: patterns } }, { email: { $in: patterns } }],
  }).select('fullName username').lean();
  if (!managers.length) return null;
  const who = managers.map((m) => m.fullName || m.username).join(', ');
  return `Only the IT Manager can assign work to ${who}.`;
};

// Names, usernames and emails of IT Manager accounts (lower case), cached for a minute.
let managerAliasCache = { at: 0, aliases: [] };
const getManagerAliases = async () => {
  if (Date.now() - managerAliasCache.at < 60000) return managerAliasCache.aliases;
  const managers = await User.find({ role: { $regex: /^(it ?manager|it ?admin)$/i } }).select('fullName username email').lean();
  const aliases = managers.flatMap((m) => [m.fullName, m.username, m.email]).filter(Boolean).map((v) => String(v).trim().toLowerCase());
  managerAliasCache = { at: Date.now(), aliases };
  return aliases;
};

// The Team Leader does not see the IT Manager's own work, only what involves the leader.
const isHiddenFromLeader = (task, managerAliases, myAliases) => {
  const people = [task.taskLeader, ...(task.assignedTo || [])].filter(Boolean).map((v) => String(v).trim().toLowerCase());
  if (!people.some((p) => managerAliases.includes(p))) return false;
  return !people.some((p) => myAliases.includes(p));
};

/**
 * Mongo filter for users with any of these names (full name or username),
 * ignoring case and stray spaces: some stored names end in a space.
 */
const usersNamedQuery = (names = []) => {
  const wanted = [...new Set((Array.isArray(names) ? names : [names]).map((n) => String(n || '').trim()).filter(Boolean))];
  const patterns = wanted.map((n) => new RegExp(`^\\s*${escapeRegex(n)}\\s*$`, 'i'));
  return { wanted, query: { $or: [{ fullName: { $in: patterns } }, { username: { $in: patterns } }] } };
};

module.exports = {
  usersNamedQuery,
  normalizeRole, isItManagerRole, isItLeaderRole, isItLeadRole, managerAssigneeError, getManagerAliases, isHiddenFromLeader,
};
