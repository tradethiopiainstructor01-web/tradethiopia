// /api/organization — departments, teams and positions.
const express = require('express');
const { protect } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/roles');
const org = require('../services/organizationService');

const router = express.Router();

// Same people who may manage every account (see middleware/userAccess.js).
const manage = [protect, authorizeRoles('admin', 'HR', 'COO', 'CEO')];

const handle = (work) => async (req, res) => {
  try {
    res.json({ success: true, data: await work(req) });
  } catch (error) {
    if (error instanceof org.OrgError) return res.status(error.status).json({ success: false, message: error.message });
    if (error?.code === 11000) return res.status(409).json({ success: false, message: 'That name is already in use' });
    console.error('Organization error:', error);
    return res.status(500).json({ success: false, message: 'Could not update the organization structure' });
  }
};

router.get('/', protect, handle(() => org.getStructure()));

router.post('/departments', ...manage, handle((req) => org.createDepartment(req.body)));
router.patch('/departments/:id', ...manage, handle((req) => org.updateDepartment(req.params.id, req.body)));
router.post('/departments/:id/merge', ...manage, handle((req) => org.mergeDepartment(req.params.id, req.body?.into)));
router.post('/departments/:id/archive', ...manage, handle((req) => org.archiveDepartment(req.params.id)));
router.post('/departments/:id/restore', ...manage, handle((req) => org.restoreDepartment(req.params.id)));

router.post('/positions', ...manage, handle((req) => org.createPosition(req.body)));
router.patch('/positions/:id', ...manage, handle((req) => org.updatePosition(req.params.id, req.body)));

module.exports = router;
