const express = require('express');
const { 
    userHealthCheck,
    createuser, 
    deleteuser, 
    getuser, 
    updateuser, 
    loginUser, 
    getCurrentUser,
    getUserCounts, 
    updateUserInfo,
    getHRDashboardStats,
    getEmployeeDetails
} = require('../controllers/user.controller.js');
const { protect } = require('../middleware/auth');
const { markResigned, undoResignation } = require('../controllers/resignationController');
const { authorize } = require('../middleware/roleAuth');
const personalInfo = require('../controllers/employeePersonalInfoController');
const { canCreateUser, createTargetGuard } = require('../middleware/userAccess');
const User = require('../models/user.model');

const guardTarget = createTargetGuard(async (id) => (await User.findById(id).select('role'))?.role);

const router = express.Router();

// Health check route
router.get("/health", userHealthCheck);

// User login route
router.post("/login", loginUser);
router.get("/me", protect, getCurrentUser);

// Create user route
router.post("/", protect, canCreateUser, createuser);

// Get HR dashboard statistics
router.get("/hr-stats", protect, getHRDashboardStats);

// Get all users route
router.get("/", protect, getuser);

// Get user counts route
router.get("/count", protect, getUserCounts);

// Confidential employee information form. Static routes must precede /:id.
router.get("/personal-information/me", protect, personalInfo.getMine);
router.patch("/personal-information/me", protect, personalInfo.saveMine);
router.post("/personal-information/me/submit", protect, personalInfo.submitMine);
router.get("/:id/personal-information", protect, personalInfo.getForHr);
router.patch("/:id/personal-information/decision", protect, personalInfo.hrDecision);

// Complete profile and documents are restricted to HR.
router.get("/:id/details", protect, authorize('HR', 'hr', 'admin'), getEmployeeDetails);

// HR records or undoes a resignation. The general update cannot change it.
router.put("/:id/resignation", protect, authorize('HR', 'hr', 'admin'), markResigned);
router.delete("/:id/resignation", protect, authorize('HR', 'hr', 'admin'), undoResignation);

// Update user by ID route
router.put("/:id", protect, guardTarget({ allowSelf: true }), updateuser);

// Update user information route
router.put("/info/:id", protect, guardTarget({ allowSelf: true }), updateUserInfo); // New route for updating user info

// Delete user by ID route
router.delete("/:id", protect, guardTarget({ allowSelf: false }), deleteuser);

module.exports = router;
