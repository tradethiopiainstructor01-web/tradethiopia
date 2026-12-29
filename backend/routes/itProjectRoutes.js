const express = require('express');
const router = express.Router();
const multer = require('multer');
const itProjectController = require('../controllers/itProject.controller');
const docsController = require('../controllers/itProjectDocs.controller');
const githubController = require('../controllers/itGithub.controller');
const vaultController = require('../controllers/itVault.controller');
const dutyController = require('../controllers/itDuty.controller');
const templateController = require('../controllers/itTemplate.controller');

const ALLOWED_DOC_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/zip',
  'application/x-zip-compressed',
]);
const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => (ALLOWED_DOC_TYPES.has(file.mimetype)
    ? cb(null, true)
    : cb(new Error('Allowed: PDF, Word, Excel, PowerPoint, text/CSV, images, ZIP.'))),
});
const singleDoc = (req, res, next) => docUpload.single('file')(req, res, (error) => {
  if (!error) return next();
  return res.status(400).json({
    success: false,
    message: error.code === 'LIMIT_FILE_SIZE' ? 'Files must be 20 MB or smaller.' : error.message,
  });
});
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
    req.user = isClosedAccount(user) ? undefined : user;
  } catch (error) {
    console.warn('IT project optional auth failed:', error.message);
  }
  next();
};

router.use(optionalAuth);

// IT Officers can only open projects they were delegated to (every /:id route).
router.param('id', require('../services/itProjectAccess').projectAccessGuard);

// GitHub connection (company org + one encrypted token) and team accounts.
router.get('/github/status', githubController.getStatus);
router.put('/github/settings', githubController.saveSettings);
router.delete('/github/settings', githubController.disconnect);
router.get('/github/identities', githubController.listIdentities);
router.put('/github/identities', githubController.saveIdentity);
router.put('/github/identities/user/:userId', githubController.saveUserIdentity);
router.get('/github/team-stats', githubController.getTeamStats);
router.get('/github/repos', githubController.listOrgRepos);
router.post('/github/webhook', githubController.receiveWebhook);

// Daily job (Vercel Cron) and recurring duties
router.get('/cron/daily', githubController.dailyCron);
// Monthly performance reviews
// Stars and badges (awards) for IT team members.
const awardController = require('../controllers/itAward.controller');
router.get('/awards/:userId', awardController.getAwards);
router.post('/awards', awardController.giveAward);
router.delete('/awards/item/:awardId', awardController.removeAward);

const reviewController = require('../controllers/itReview.controller');
router.get('/reviews/:userId', reviewController.listReviews);
router.get('/reviews/:userId/:month', reviewController.getReview);
router.put('/reviews/:userId/:month', reviewController.saveReview);

router.get('/templates', templateController.listTemplates);
router.post('/templates', templateController.createTemplate);
router.put('/templates/:templateId', templateController.updateTemplate);
router.delete('/templates/:templateId', templateController.deleteTemplate);
router.post('/templates/:templateId/run', templateController.runTemplate);
router.post('/checklists/:taskId/clearance/request', templateController.requestTaskClearance);
router.post('/checklists/:taskId/clearance/decide', templateController.decideTaskClearance);
router.get('/duties', dutyController.listDuties);
router.post('/duties', dutyController.createDuty);
router.put('/duties/:dutyId', dutyController.updateDuty);
router.delete('/duties/:dutyId', dutyController.deleteDuty);

router.get('/', itProjectController.getProjects);
router.post('/', itProjectController.createProject);
router.put('/:id', itProjectController.updateProject);
router.put('/:id/members', itProjectController.setProjectMembers);
router.delete('/:id', itProjectController.deleteProject);
router.post('/:id/delete-request', itProjectController.requestProjectDelete);
router.delete('/:id/delete-request', itProjectController.cancelProjectDelete);

router.get('/:id/sprints', itProjectController.getSprints);
router.post('/:id/sprints', itProjectController.createSprint);
router.put('/sprints/:sprintId', itProjectController.updateSprint);
router.post('/sprints/:sprintId/start', itProjectController.startSprint);
router.post('/sprints/:sprintId/complete', itProjectController.completeSprint);
router.put('/:id/rank', itProjectController.rankTasks);

router.get('/:id/documents', docsController.listDocuments);
router.post('/:id/documents', singleDoc, docsController.uploadDocument);
router.delete('/:id/documents/:docId', docsController.deleteDocument);
router.post('/:id/links', docsController.addLink);
router.delete('/:id/links/:linkId', docsController.removeLink);
router.delete('/sprints/:sprintId', itProjectController.deleteSprint);

// Project repository
router.post('/:id/repo/create', githubController.createRepo);
router.put('/:id/repo', githubController.linkRepo);
router.delete('/:id/repo', githubController.unlinkRepo);
router.get('/:id/repo/overview', githubController.getOverview);
router.get('/:id/repo/dependencies', githubController.getDependencies);
router.get('/:id/repo/automation', githubController.getAutomation);
router.get('/:id/repo/unlinked', githubController.getUnlinkedWork);
router.post('/:id/repo/unlinked/task', githubController.createTaskFromWork);
router.post('/:id/repo/automation', githubController.setAutomation);
router.post('/:id/repo/sync', githubController.syncNow);
router.post('/:id/repo/collaborators', githubController.addCollaborator);
router.delete('/:id/repo/collaborators/:login', githubController.removeCollaborator);
router.delete('/:id/repo/invitations/:invitationId', githubController.cancelInvitation);

// Locked guidelines
router.get('/:id/guidelines', vaultController.getGuidelines);
router.put('/:id/guidelines', vaultController.saveGuidelines);

// Environment vault (values: IT Manager only, every reveal logged)
router.get('/:id/env', vaultController.listEnvVars);
router.post('/:id/env', vaultController.addEnvVar);
router.post('/:id/env/import', vaultController.importEnv);
router.get('/:id/env/export', vaultController.exportEnv);
router.get('/:id/env/log', vaultController.getAccessLog);
router.put('/:id/env/:varId', vaultController.updateEnvVar);
router.delete('/:id/env/:varId', vaultController.deleteEnvVar);
router.post('/:id/env/:varId/reveal', vaultController.revealEnvVar);

module.exports = router;
