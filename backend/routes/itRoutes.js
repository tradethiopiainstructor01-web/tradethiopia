const express = require('express');
const router = express.Router();
const itController = require('../controllers/it.controller');
const itRequestController = require('../controllers/itRequest.controller');
const itIssueController = require('../controllers/itIssue.controller');
const itPresence = require('../controllers/itPresence.controller');
const jwt = require('jsonwebtoken');
const User = require('../models/user.model');
const { isClosedAccount } = require('../middleware/auth');

const optionalAuth = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.split(' ')[1] : null;
  if (!token) return next();

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);
    // A resigned person counts as not logged in.
    req.user = isClosedAccount(user) ? undefined : user;
  } catch (error) {
    console.warn('IT optional auth failed:', error.message);
  }
  next();
};

router.use(optionalAuth);

// Every IT task route needs a signed-in user: without one the task list,
// reports and audit log were readable, and tasks editable, by anyone.
router.use((req, res, next) => (req.user ? next() : res.status(401).json({ success: false, message: 'Please log in.' })));

// Work done while offline arrives once, and never silently overwrites someone else's change.
const { idempotency, guardOfflineBase } = require('../middleware/offlineSync');
const ITTask = require('../models/ITTask');
const currentTask = async (req) => (require('mongoose').isValidObjectId(req.params.id) ? ITTask.findById(req.params.id).lean() : null);
router.use(idempotency);

const ROLE_KEY = (role) => String(role || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const IT_TEAM = ['admin', 'itmanager', 'itadmin', 'it', 'itstaff', 'itteamleader', 'itleader', 'itofficer'];
const onlyRoles = (roles, message) => (req, res, next) => (
  roles.includes(ROLE_KEY(req.user.role)) ? next() : res.status(403).json({ success: false, message })
);
const itTeamOnly = onlyRoles(IT_TEAM, 'Only the IT team can see IT reports.');
const itManagerOnly = onlyRoles(['admin', 'itmanager', 'itadmin'], 'Only the IT Manager can see the audit log.');

// What changed, for pages that update themselves. Counters only, no IT data.
router.get('/changes', itTeamOnly, async (req, res) => {
  // Also keeps tasks in step with GitHub, in the background.
  void require('../services/itAutopilot').runAutopilot(req.headers.host);
  try {
    res.json({ success: true, data: await require('../services/itLive').currentChanges() });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});
router.post('/presence', itPresence.ping);
router.post('/:id/seen', itPresence.markSeen);
router.get('/', itController.getTasks);

// Reports
router.get('/reports/all', itTeamOnly, itController.getReports);
router.get('/reports/:id', itTeamOnly, itController.getReportById);
router.put('/reports/:id', itController.updateReport);
router.post('/reports', itController.createReport);

// Audit
router.get('/audit/all', itManagerOnly, itController.getAuditLog);

// One-time IT workspace fresh start (IT Manager only; checked again in the controller).
const itFreshStart = require('../controllers/itFreshStart.controller');
router.get('/fresh-start', itManagerOnly, itFreshStart.preview);
router.get('/fresh-start/backup', itManagerOnly, itFreshStart.backup);
router.post('/fresh-start', itManagerOnly, itFreshStart.run);

// Support request creation
router.post('/support-requests', itController.createSupportRequest);

// Support ticket workflow & records
router.post('/:id/support/accept', itController.acceptSupportRequest);
router.post('/:id/support/staff-accept', itController.staffAcceptSupport);
router.post('/:id/support/staff-reject', itController.staffRejectSupport);
router.post('/:id/support/report', itController.recordSupportReport);
router.patch('/:id/ticket-records/:recordId/approval', itController.updateTicketRecordApproval);
router.delete('/:id/ticket-records/:recordId', itController.deleteTicketRecord);

// Requests inbox + daily stand-up (before the /:id routes)
router.post('/requests', itRequestController.createRequest);
router.get('/requests/mine', itRequestController.myRequests);
router.get('/standups', itRequestController.listStandups);
router.put('/standups', itRequestController.saveStandup);
router.post('/:id/triage', itRequestController.triageRequest);

// Bulk actions (must come before the /:id routes below)
router.post('/bulk', itController.bulkUpdateTasks);

// Task routes
router.put('/team/:userId/specialty', itController.setMemberSpecialty);
router.get('/:id', itController.getTaskById);
router.post('/', itController.createTask);
router.post('/:id/comments', itController.addTaskComment);
router.post('/:id/approve', itController.approveTask);
router.post('/:id/workflow', guardOfflineBase(currentTask), itController.updateWorkflow);
router.post('/:id/external/review', itController.reviewExternalProject);
router.post('/:id/external/staff-response', itController.respondToExternalProject);
router.post('/:id/feedback', itController.submitFeedback);
router.post('/:id/reassign', itController.reassignTask);
router.post('/:id/reminders', itController.addReminder);
router.post('/:id/nudge', itController.nudgeTask);
router.patch('/:id/reminders/:reminderId', itController.updateReminder);
router.post('/:id/worklog', itIssueController.addWorkLog);
router.delete('/:id/worklog/:logId', itIssueController.deleteWorkLog);
router.post('/:id/links', itIssueController.addLink);
router.delete('/:id/links/:linkId', itIssueController.removeLink);
router.post('/:id/watch', itIssueController.toggleWatch);
router.post('/:id/delegate', itIssueController.delegateTask);
router.post('/:id/review', itIssueController.reviewTask);
router.post('/:id/kudos', itIssueController.addKudos);
router.delete('/:id/kudos/:kudosId', itIssueController.removeKudos);
router.put('/:id', guardOfflineBase(currentTask), itController.updateTask);
router.delete('/:id', itController.deleteTask);

module.exports = router;
