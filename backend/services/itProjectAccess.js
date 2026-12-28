// Which projects a person may open. IT Manager and Team Leader: all of them.
// Everyone else (IT Officers): only projects they were delegated to — on the
// project team, or holding a task in it (assigned or task leader).
const mongoose = require('mongoose');
const Project = require('../models/Project');
const ITTask = require('../models/ITTask');
const { isItLeadRole } = require('./itRoles');

const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const aliasesOf = (user = {}) => [...new Set([user.fullName, user.name, user.username, user.email]
  .filter(Boolean).map((v) => String(v).trim()).filter(Boolean))];

const seesAllProjects = (user) => Boolean(user) && isItLeadRole(user.role);

// null = all projects; otherwise a Set of project id strings.
const visibleProjectIds = async (user) => {
  if (!user) return new Set();
  if (seesAllProjects(user)) return null;
  const aliases = aliasesOf(user);
  const patterns = aliases.map((a) => new RegExp(`^\\s*${escapeRegex(a)}\\s*$`, 'i'));
  const [memberOf, taskProjects] = await Promise.all([
    Project.find({ $or: [{ 'members.user': user._id }, ...(patterns.length ? [{ 'members.name': { $in: patterns } }] : [])] }).select('_id').lean(),
    patterns.length
      ? ITTask.distinct('project', { project: { $ne: null }, $or: [{ assignedTo: { $in: patterns } }, { taskLeader: { $in: patterns } }] })
      : [],
  ]);
  return new Set([...memberOf.map((p) => String(p._id)), ...taskProjects.filter(Boolean).map(String)]);
};

// router.param('id') guard for every /:id project route.
const projectAccessGuard = async (req, res, next, id) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(id)) return next();
    if (!req.user) return res.status(401).json({ success: false, message: 'Login required' });
    const allowed = await visibleProjectIds(req.user);
    if (allowed && !allowed.has(String(id))) {
      return res.status(403).json({ success: false, message: 'You are not on this project.' });
    }
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = { seesAllProjects, visibleProjectIds, projectAccessGuard };
