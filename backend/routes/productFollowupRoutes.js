const express = require('express');
const { protect } = require('../middleware/auth');
const { managersOnly } = require('../middleware/recordAccess');

const router = express.Router();
router.use(protect);
const {
  getProductFollowups,
  createProductFollowup,
  updateProductFollowup,
  deleteProductFollowup
} = require('../controllers/productFollowupController');

router.get('/', getProductFollowups);
router.post('/', createProductFollowup);
router.put('/:id', updateProductFollowup);
router.delete('/:id', managersOnly, deleteProductFollowup);

module.exports = router;
