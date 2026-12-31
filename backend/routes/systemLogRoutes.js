// System logs (/api/logs). Reading and deleting: the IT Manager and admin only.
// Reporting an error from someone's screen: anyone, a few times a minute at most.
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/user.model');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roleAuth');
const logs = require('../services/systemLogs');

const router = express.Router();
const LOG_READERS = ['admin', 'IT Manager', 'itadmin'];

const route = (action) => async (req, res) => {
  try {
    res.json({ success: true, ...(await action(req)) });
  } catch (error) {
    if (!error.status) console.error('system logs', error);
    res.status(error.status || 500).json({ success: false, message: error.status ? error.message : 'Could not read the logs.' });
  }
};

// ---------- reports from the website and the desktop app ----------

const REPORTS_PER_MINUTE = 20;
const reports = new Map(); // ip -> { n, since }
const allowReport = (ip) => {
  const now = Date.now();
  const r = reports.get(ip);
  if (!r || now - r.since > 60000) {
    reports.set(ip, { n: 1, since: now });
    if (reports.size > 5000) reports.clear();
    return true;
  }
  r.n += 1;
  return r.n <= REPORTS_PER_MINUTE;
};

// Who reported it, when they are signed in; errors on the sign-in page come without a person.
const optionalUser = async (req) => {
  const header = String(req.headers.authorization || '');
  if (!header.startsWith('Bearer ')) return null;
  try {
    const { id } = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    return await User.findById(id).select('_id fullName username email').lean();
  } catch {
    return null;
  }
};

router.post('/client', async (req, res) => {
  if (!allowReport(req.ip || 'unknown')) return res.status(429).json({ success: false });
  logs.recordClientError(await optionalUser(req), req.body || {});
  return res.json({ success: true });
});

// ---------- the System logs page ----------

router.use(protect, authorize(...LOG_READERS));
router.get('/', route(async (req) => logs.list(req.query)));
router.get('/overview', route(async () => logs.overview()));
router.get('/count', route(async (req) => logs.count(req.query)));
router.get('/health', route(async (req) => ({ health: await logs.healthDigest(req.query.hours) })));
router.post('/delete', route(async (req) => {
  const result = await logs.remove(req.body || {});
  logs.record({ level: 'info', category: 'activity', message: `Deleted ${result.deleted} system logs`, user: req.user._id, userName: req.user.fullName || req.user.username || '' });
  return result;
}));

module.exports = router;
