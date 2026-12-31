// Portal-wide choices (/api/portal-settings). The login design is public to read, because the
// login page needs it before anyone signs in; only the IT Manager can change it.
const express = require('express');
const { protect } = require('../middleware/auth');
const { isAssistantManager: isItManager, isActiveUser } = require('../ai/access');
const { getLoginTheme, setLoginTheme } = require('../services/loginTheme');
const AuditLog = require('../models/AuditLog');

const router = express.Router();

router.get('/login', async (req, res, next) => {
  try {
    const { theme } = await getLoginTheme();
    res.set('Cache-Control', 'no-cache');
    res.json({ theme });
  } catch (error) { next(error); }
});

const itManagerOnly = (req, res, next) => (isItManager(req.user) && isActiveUser(req.user)
  ? next()
  : res.status(403).json({ success: false, message: 'Only the IT Manager can change the login page.' }));

router.put('/login', protect, itManagerOnly, async (req, res, next) => {
  try {
    const before = await getLoginTheme();
    const saved = await setLoginTheme(req.body?.theme, req.user.fullName || req.user.username);
    await AuditLog.create({
      actor: req.user._id, action: 'login_theme_changed', entityType: 'PortalSetting', before: { theme: before.theme }, after: { theme: saved.theme },
    }).catch((error) => console.error('Login design audit note:', error.message));
    res.json({ success: true, ...saved });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, message: error.message });
    return next(error);
  }
});

module.exports = router;
