const express = require('express');
const {
  createSeller,
  getAllSellers,
  getSellerById,
  updateSeller,
  deleteSeller,
  getSellersByIndustry,
  addPackageToSeller,
  updateSellerPackage,
  removeSellerPackage
} = require('../controllers/sellerController');

const { protect } = require('../middleware/auth');
const { managersOnly } = require('../middleware/recordAccess');

const router = express.Router();
router.use(protect);
// Added or changed offline: saved once, and never silently over a colleague's newer change.
const { idempotency, guardOfflineBase } = require('../middleware/offlineSync');
const CurrentSeller = require('../models/Seller');
const currentSeller = (req) => (/^[a-f0-9]{24}$/i.test(req.params.id) ? CurrentSeller.findById(req.params.id).lean() : null);
router.use(idempotency);

// Create a new seller
router.post('/', createSeller);

// Get all sellers
router.get('/', getAllSellers);

// Get a seller by ID
router.get('/:id', getSellerById);

// Update a seller
router.put('/:id', guardOfflineBase(currentSeller), updateSeller);

// Delete a seller
router.delete('/:id', managersOnly, deleteSeller);

// Get sellers by industry
router.get('/industry/:industry', getSellersByIndustry);

// Add a package to a seller
router.post('/:id/packages', addPackageToSeller);

// Update a package for a seller
router.put('/:id/packages/:packageId', updateSellerPackage);

// Remove a package from a seller
router.delete('/:id/packages/:packageId', removeSellerPackage);

module.exports = router;