const express = require('express');
const { protect } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/roles');

const router = express.Router();

// These records hold account passwords.
router.use(protect, authorizeRoles('SocialmediaManager', 'socialmedia', 'admin'));
const socialAccountCredentialController = require('../controllers/socialAccountCredentialController');

router.get('/', socialAccountCredentialController.listSocialAccountCredentials);
router.post('/', socialAccountCredentialController.createSocialAccountCredential);
router.post('/sync-email-social-account', socialAccountCredentialController.syncEmailSocialAccount);
router.put('/:id', socialAccountCredentialController.updateSocialAccountCredential);
router.delete('/:id', socialAccountCredentialController.deleteSocialAccountCredential);

module.exports = router;
