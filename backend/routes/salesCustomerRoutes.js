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
  .post(protect, createCustomer);

router.route('/stats')
  .get(protect, getSalesStats);

router.get('/document-reminders', protect, getDocumentReminders);

router.post('/:id/email', protect, sendCustomerEmail);
router.post('/:id/sms', protect, sendCustomerSms);

router.get('/:id/payment-slip', protect, getCustomerPaymentSlip);

router.route('/:id')
  .get(protect, getCustomerById)
  .put(protect, updateCustomer)
  .delete(protect, deleteCustomer);

router.put('/:id/assign', protect, authorize('salesmanager', 'sales_manager', 'sales manager', 'coo', 'ceo', 'admin'), assignCustomer);

// Alias for /api/sales-customers with followupStatus=Completed
router.get('/salescustomers', protect, getCustomers);

module.exports = router;
