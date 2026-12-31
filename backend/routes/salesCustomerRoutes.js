const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roleAuth');
const {
  getCustomers,
  getDocumentReminders,
  getCustomerById,
  getCustomerPaymentSlip,
  createCustomer,
  updateCustomer,
  sendCustomerEmail,
  sendCustomerSms,
  deleteCustomer,
  assignCustomer,
  getSalesStats
} = require('../controllers/salesCustomerController');

// All routes are protected
router.route('/')
  .get(protect, getCustomers)
  // A walk-in registered offline at Reception is created once, even if it is sent twice.
  .post(protect, (req, res, next) => require('../middleware/offlineSync').idempotency(req, res, next), createCustomer);

router.route('/stats')
  .get(protect, getSalesStats);

router.get('/document-reminders', protect, getDocumentReminders);

router.post('/:id/email', protect, sendCustomerEmail);
router.post('/:id/sms', protect, sendCustomerSms);

router.get('/:id/payment-slip', protect, getCustomerPaymentSlip);

// A change made offline is sent once, and never silently over a colleague's newer change.
const { idempotency, guardOfflineBase } = require('../middleware/offlineSync');
const SalesCustomer = require('../models/SalesCustomer');
const currentCustomer = (req) => SalesCustomer.findById(req.params.id)
  .select('-activities -passportPhoto -nationalIdFrontImage -nationalIdBackImage -paymentScreenshot').lean();

router.route('/:id')
  .get(protect, getCustomerById)
  .put(protect, idempotency, guardOfflineBase(currentCustomer), updateCustomer)
  .delete(protect, deleteCustomer);

router.put('/:id/assign', protect, authorize('salesmanager', 'sales_manager', 'sales manager', 'coo', 'ceo', 'admin'), assignCustomer);

// Alias for /api/sales-customers with followupStatus=Completed
router.get('/salescustomers', protect, getCustomers);

module.exports = router;
