const express = require('express');
const { protect } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/roles');
const controller = require('../controllers/cooSalesController');

const router = express.Router();
router.use(protect, authorizeRoles('COO', 'CEO', 'admin'));

router.get('/', controller.getOverview);
router.get('/people/:agentId', controller.getAgentSales);
router.get('/records', controller.getRecords);
router.get('/records/:id', controller.getRecord);
router.put('/records/:id/comment', controller.addComment);

module.exports = router;
