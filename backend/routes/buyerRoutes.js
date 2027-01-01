const express = require('express');
const {
  createBuyer,
  getAllBuyers,
  getBuyerById,
  updateBuyer,
  deleteBuyer,
  getBuyersByIndustry,
  addPackageToBuyer,
  updateBuyerPackage,
  removeBuyerPackage
} = require('../controllers/buyerController');

const { protect } = require('../middleware/auth');
const { managersOnly } = require('../middleware/recordAccess');

const router = express.Router();
router.use(protect);
// Added or changed offline: saved once, and never silently over a colleague's newer change.
const { idempotency, guardOfflineBase } = require('../middleware/offlineSync');
const CurrentBuyer = require('../models/Buyer');
const currentBuyer = (req) => (/^[a-f0-9]{24}$/i.test(req.params.id) ? CurrentBuyer.findById(req.params.id).lean() : null);
router.use(idempotency);

// Create a new buyer
router.post('/', createBuyer);

// Get all buyers
router.get('/', getAllBuyers);

// Get a buyer by ID
router.get('/:id', getBuyerById);

// Update a buyer
router.put('/:id', guardOfflineBase(currentBuyer), updateBuyer);

// Delete a buyer
router.delete('/:id', managersOnly, deleteBuyer);

// Get buyers by industry
router.get('/industry/:industry', getBuyersByIndustry);

// Add a package to a buyer
router.post('/:id/packages', addPackageToBuyer);

// Update a package for a buyer
router.put('/:id/packages/:packageId', updateBuyerPackage);

// Remove a package from a buyer
router.delete('/:id/packages/:packageId', removeBuyerPackage);

module.exports = router;