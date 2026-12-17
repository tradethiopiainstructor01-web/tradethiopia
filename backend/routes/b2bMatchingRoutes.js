const express = require('express');
const {
  matchBuyersAndSellers,
  getTopMatchesForBuyer,
  getTopMatchesForSeller
} = require('../controllers/b2bMatchingController');
const {
  importLeadInternationalRecords,
  createLeadInternationalRecord,
  updateLeadInternationalRecord,
  deleteLeadInternationalRecord,
  getLeadInternationalRecords
} = require('../controllers/leadInternationalController');

const { protect } = require('../middleware/auth');
const { managersOnly } = require('../middleware/recordAccess');

const router = express.Router();
router.use(protect);

// Get matches for buyers and sellers
router.post('/match', matchBuyersAndSellers);

// Get top matches for a specific buyer
router.get('/match/buyer/:buyerId', getTopMatchesForBuyer);

// Get top matches for a specific seller
router.get('/match/seller/:sellerId', getTopMatchesForSeller);

// Lead International records
router.get('/lead-international', getLeadInternationalRecords);
router.post('/lead-international', createLeadInternationalRecord);
router.put('/lead-international/:id', updateLeadInternationalRecord);
router.delete('/lead-international/:id', managersOnly, deleteLeadInternationalRecord);
router.post('/lead-international/import', managersOnly, importLeadInternationalRecords);

module.exports = router;
