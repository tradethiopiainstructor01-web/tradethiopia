const express = require('express');
const router = express.Router();
const itController = require('../controllers/it.controller');
const itRequestController = require('../controllers/itRequest.controller');
const itIssueController = require('../controllers/itIssue.controller');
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

// Auth is optional here so local IT screens can load without a token, while
// authenticated users still get role-filtered tasks and notifications.
router.get('/', itController.getTasks);

// Reports
router.get('/reports/all', itController.getReports);
router.get('/reports/:id', itController.getReportById);
router.put('/reports/:id', itController.updateReport);
router.post('/reports', itController.createReport);

// Audit
router.get('/audit/all', itController.getAuditLog);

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
router.post('/:id/workflow', itController.updateWorkflow);
router.post('/:id/external/review', itController.reviewExternalProject);
router.post('/:id/external/staff-response', itController.respondToExternalProject);
router.post('/:id/feedback', itController.submitFeedback);
router.post('/:id/reassign', itController.reassignTask);
router.post('/:id/reminders', itController.addReminder);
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
router.put('/:id', itController.updateTask);
router.delete('/:id', itController.deleteTask);

module.exports = router;
