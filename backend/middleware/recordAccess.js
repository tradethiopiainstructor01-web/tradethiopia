// Customer, buyer, seller and follow-up records are shared between teams:
// every signed-in employee may view, add and update them. Deleting records and
// bulk importing are limited to managers and administrators. Bulk email is for
// sales and customer service agents as well as managers.
const { isFullAdmin } = require('./userAccess');

const MANAGER_ROLES = ['salesmanager', 'customersuccessmanager', 'supervisor'];

const AGENT_ROLES = ['sales', 'customerservice'];

const normalizeRole = (user) => String(user?.role || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const isManager = (user) => isFullAdmin(user) || MANAGER_ROLES.includes(normalizeRole(user));

const managersOnly = (req, res, next) =>
  (isManager(req.user)
    ? next()
    : res.status(403).json({ success: false, message: 'Only a manager or admin can do this' }));

const canBulkEmail = (req, res, next) =>
  (isManager(req.user) || AGENT_ROLES.includes(normalizeRole(req.user))
    ? next()
    : res.status(403).json({ success: false, message: 'Only sales, customer service or a manager can send bulk email' }));

module.exports = { managersOnly, canBulkEmail };
