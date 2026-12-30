const express = require('express');
const { protect } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/roles');
const controller = require('../controllers/departmentReportController');

const router = express.Router();
const executives = authorizeRoles('COO', 'CEO', 'admin');
router.use(protect);

router.get('/mine', controller.requireLeader, controller.getMine);
router.put('/mine', controller.requireLeader, controller.submitMine);
router.get('/', executives, controller.list);
router.post('/remind', executives, controller.remind);
router.put('/:id/review', executives, controller.review);

module.exports = router;
