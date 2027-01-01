const express = require('express');
const { protect } = require('../middleware/auth');
const controller = require('../controllers/cooCommandController');

// The COO's command centre: department health and the plans and orders given to departments.
const router = express.Router();
router.use(protect);
router.use(require('../middleware/offlineSync').idempotency);

router.get('/departments', controller.requireExecutive, controller.overview);
router.get('/departments/:name', controller.requireExecutive, controller.departmentDetail);

router.get('/team', controller.team);
router.get('/directives', controller.listDirectives);
router.post('/directives', controller.requireExecutive, controller.createDirective);
router.patch('/directives/:id', controller.updateDirective);
router.post('/directives/:id/acknowledge', controller.acknowledge);
router.post('/directives/:id/items', controller.addItem);
router.patch('/directives/:id/items/:itemId', controller.updateItem);
router.delete('/directives/:id/items/:itemId', controller.removeItem);
router.post('/directives/:id/updates', controller.addUpdate);

module.exports = router;
