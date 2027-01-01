// Portal-wide choices (/api/portal-settings). The login design is public to read, because the
// login page needs it before anyone signs in; only the IT Manager can change it.
const express = require('express');
const { protect } = require('../middleware/auth');
const { isAssistantManager: isItManager, isActiveUser } = require('../ai/access');
const { getLoginTheme, setLoginTheme } = require('../services/loginTheme');
const { getCelebration, setCelebration } = require('../services/celebration');
const { onlineCount } = require('../services/portalPresence');
const { isItManagerRole, isItLeadRole } = require('../services/itRoles');
const { getLeaderPrivileges, setLeaderPrivileges } = require('../services/itLeaderRules');
const AuditLog = require('../models/AuditLog');

const router = express.Router();

router.get('/login', async (req, res, next) => {
  try {
    const [{ theme }, online, party] = await Promise.all([getLoginTheme(), onlineCount(), getCelebration()]);
    res.set('Cache-Control', 'no-cache');
    // Public: a total only, never who is online or who started the celebration. `at` lets the
    // page ignore an old saved copy when there is no internet.
    res.json({ theme, online, celebration: party && { text: party.text, until: party.until }, at: new Date() });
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

// Fireworks on everyone's login page for the rest of today.
router.put('/celebration', protect, itManagerOnly, async (req, res, next) => {
  try {
    const celebration = await setCelebration(req.body, req.user.fullName || req.user.username);
    await AuditLog.create({
      actor: req.user._id, action: celebration ? 'celebration_started' : 'celebration_stopped', entityType: 'PortalSetting', after: { text: celebration?.text || '' },
    }).catch((error) => console.error('Celebration audit note:', error.message));
    res.json({ success: true, celebration });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, message: error.message });
    return next(error);
  }
});

// What the IT Team Leader may do: read by the IT leads, changed only by the IT Manager.
router.get('/it-leader', protect, async (req, res, next) => {
  if (!isItLeadRole(req.user.role)) return res.status(403).json({ success: false, message: 'Only the IT Manager and Team Leader can see this.' });
  try {
    return res.json({ success: true, data: await getLeaderPrivileges() });
  } catch (error) { return next(error); }
});

router.put('/it-leader', protect, async (req, res, next) => {
  if (!isItManagerRole(req.user.role) || !isActiveUser(req.user)) return res.status(403).json({ success: false, message: 'Only the IT Manager can change privileges.' });
  try {
    const before = await getLeaderPrivileges();
    const saved = await setLeaderPrivileges(req.body?.privileges, req.user.fullName || req.user.username);
    await AuditLog.create({
      actor: req.user._id, action: 'it_leader_privileges_changed', entityType: 'PortalSetting', before: before.privileges, after: saved.privileges,
    }).catch((error) => console.error('Privileges audit note:', error.message));
    return res.json({ success: true, data: saved });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, message: error.message });
    return next(error);
  }
});

module.exports = router;
