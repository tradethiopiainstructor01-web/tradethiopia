const express = require('express');
const { protect } = require('../middleware/auth');
const { managersOnly } = require('../middleware/recordAccess');

const router = express.Router();
router.use(protect);
const ctrl = require('../controllers/tradexFollowupController');

router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.patch('/:id', ctrl.update);
router.patch('/:id/services', ctrl.updateServices);
router.delete('/:id', managersOnly, ctrl.remove);

module.exports = router;

