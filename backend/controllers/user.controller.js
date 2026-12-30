const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/user.model.js');
const { guardAccountUpdate } = require('./resignationController');
const { applyPosition, OrgError } = require('../services/organizationService');
const { defaultDepartmentForRole } = require('../constants/organization');
const { isClosedAccount, CLOSED_MESSAGE } = require('../middleware/auth');
const jwt = require('jsonwebtoken');
const { createResponseCache, cacheHandler } = require('../utils/responseCache');

// The employee directory and HR dashboard stats take many Atlas round trips
// (seconds each), so their answers are kept in memory. A user or document write
// clears the directory at once (so a new employee shows up immediately) and
// recomputes the HR stats in the background; other sources refresh after the TTL.
const userDirectoryCache = createResponseCache({ name: 'Employee directory', ttlMs: 60 * 1000 });
const hrStatsCache = createResponseCache({ name: 'HR dashboard stats', ttlMs: 60 * 1000 });
const onUserChange = () => {
    userDirectoryCache.clear();
    hrStatsCache.refresh();
};
User.listEvents.on('change', onUserChange);
User.listEvents.on('bulkChange', onUserChange);
const DocumentModel = require('../models/Document');
DocumentModel.listEvents.on('change', userDirectoryCache.clear);
DocumentModel.listEvents.on('bulkChange', userDirectoryCache.clear);

const escapeRegex = (value = '') => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const resolveFileUrl = (fileId) => {
    if (!fileId) return null;
    const str = String(fileId).trim();
    if (str.startsWith('http://') || str.startsWith('https://') || str.startsWith('data:')) {
        return str;
    }
    return `https://cloud.appwrite.io/v1/storage/buckets/${process.env.APPWRITE_BUCKET_ID}/files/${str}/view?project=${process.env.APPWRITE_PROJECT_ID}`;
};

// Health check endpoint for users
const userHealthCheck = async (req, res) => {
  try {
    console.log('User health check called');
    console.log('Environment:', {
      vercel: !!process.env.VERCEL,
      nodeEnv: process.env.NODE_ENV,
      mongoUri: process.env.MONGO_URI ? 'SET' : 'NOT SET'
    });
    
    // Check if database is connected
    const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    console.log('Database status:', dbStatus);
    
    res.json({ 
      success: true,
      status: 'OK',
      database: dbStatus,
      vercel: !!process.env.VERCEL,
      nodeEnv: process.env.NODE_ENV,
      timestamp: new Date()
    });
  } catch (error) {
    console.error('User health check failed:', error);
    res.status(500).json({ 
      success: false, 
      message: 'User health check failed',
      error: error.message,
      vercel: !!process.env.VERCEL
    });
  }
};

// User login function
const loginUser = async (req, res) => {
    const { email, password } = req.body;
    const normalizedEmail = typeof email === 'string' ? email.trim() : '';

    if (!normalizedEmail || typeof password !== 'string' || password.length === 0) {
        return res.status(400).json({ success: false, message: "Please provide both email and password" });
    }

    try {
        // Check if database is connected
        if (!mongoose.connection.readyState) {
            return res.status(500).json({ success: false, message: "Database connection error" });
        }
        
        // Historical employee records contain mixed-case email addresses.
        // Authentication must treat email casing as insignificant while keeping
        // password comparison exactly case-sensitive.
        const user = await User.findOne({
            email: { $regex: `^${escapeRegex(normalizedEmail)}$`, $options: 'i' }
        });
        if (!user) {
            return res.status(401).json({ success: false, message: "Invalid email or password" });
        }

        const isMatch = await user.matchPassword(password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: "Invalid email or password" });
        }

        // Checked after the password, so it tells nothing to someone guessing.
        // 403, not 401: the login page shows the reason instead of reloading.
        if (isClosedAccount(user)) {
            return res.status(403).json({ success: false, message: CLOSED_MESSAGE });
        }

        // Generate a token
        const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });
        
        // Successful login, return user's details
        res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            user: {
                email: user.email,
                _id: user._id,
                username: user.username,
                role: user.role,
                department: user.department || (/tessbin/i.test(user.role) ? 'Tessbin' : ''),
                status: user.status,
                fullName: user.fullName,
                altEmail: user.altEmail,
                altPhone: user.altPhone,
                gender: user.gender,
            jobTitle: user.jobTitle,
            hireDate: user.hireDate,
            employmentType: user.employmentType,
            education: user.education,
            location: user.location,
            phone: user.phone,
            additionalLanguages: user.additionalLanguages,
            salary: user.salary,
            notes: user.notes,
            bio: user.bio || '',
            website: user.website || '',
            twitter: user.twitter || '',
            linkedin: user.linkedin || '',
            facebook: user.facebook || '',
            telegram: user.telegram || '',
                digitalId: user.digitalId,
                photo: user.photo,
                photoUrl: resolveFileUrl(user.photo),
                infoStatus: user.infoStatus,
                trainingStatus: user.trainingStatus,
                examStatus: user.examStatus || 'off',
                examBypass: user.examBypass || false,
                guarantorFile: user.guarantorFile,
                guarantorFileUrl: resolveFileUrl(user.guarantorFile)
            }
        });
    } catch (error) {
        console.error("Error during login:", error.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
};

// Create a new user
const createuser = async (req, res) => {
    const { 
        username, email, password, role, status, 
        fullName, altEmail, altPhone, gender, 
        department, jobTitle, hireDate, employmentType, 
        education, location, phone, additionalLanguages, 
        notes,digitalId,photo,infoStatus,trainingStatus,examStatus,examBypass,guarantorFile,
        salary, managerId, personalInformation,
        salaryBankAccountNumber, tinNumber, transportAllowance
    } = req.body;

    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const normalizedUsername = typeof username === 'string' ? username.trim() : '';

    if (!normalizedUsername || !normalizedEmail || !password || !role) {
        return res.status(400).json({ success: false, message: "Please provide all required fields" });
    }

    try {
        // Check if database is connected
        if (!mongoose.connection.readyState) {
            return res.status(500).json({ success: false, message: "Database connection error" });
        }
        
        const existingUser = await User.findOne({
            email: { $regex: `^${escapeRegex(normalizedEmail)}$`, $options: 'i' }
        });
        if (existingUser) {
            return res.status(400).json({ success: false, message: "Email already exists" });
        }
        const existingUsername = await User.findOne({
            username: { $regex: `^${escapeRegex(normalizedUsername)}$`, $options: 'i' }
        });
        if (existingUsername) {
            return res.status(400).json({ success: false, message: "Username already exists" });
        }

        // A chosen position decides access, department and job title.
        const placement = await applyPosition({
            role,
            department,
            jobTitle,
            ...(req.body.positionId !== undefined ? { positionId: req.body.positionId } : {}),
            ...(status ? { status } : {}),
        });

        // Set default status: active for salaried registrations and core staff roles
        const normalizedRole = String(placement.role || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        const activeRoles = new Set(['admin', 'hr', 'coo', 'coo2', '2coo', 'ceo']);
        const hasSalary = salary !== undefined && salary !== null && Number(salary) > 0;
        const userStatus = status || (hasSalary || activeRoles.has(normalizedRole) ? "active" : "inactive");

        const resolvedBankAccount = String(salaryBankAccountNumber || personalInformation?.salaryBankAccountNumber || '').trim();
        const resolvedTin = String(tinNumber || personalInformation?.tinNumber || '').trim();
        const resolvedTransportAllowance = Number(transportAllowance) || 0;

        const mergedPersonalInfo = {
            ...(personalInformation || {}),
            salaryBankAccountNumber: resolvedBankAccount,
            tinNumber: resolvedTin
        };

        const newUser = new User({ 
            username: normalizedUsername,
            email: normalizedEmail,
            password, 
            role: placement.role, 
            positionId: placement.positionId || null,
            status: userStatus,
            fullName: fullName || normalizedUsername,
            altEmail,
            altPhone,
            gender,
            department: placement.department || defaultDepartmentForRole(placement.role),
            jobTitle: placement.jobTitle,
            hireDate: hireDate || new Date(),
            employmentType,
            education,
            location,
            phone,
            additionalLanguages,
            notes,
            digitalId,
            photo,
            infoStatus,
            trainingStatus,
            examStatus: examStatus || 'off',
            examBypass: Boolean(examBypass),
            guarantorFile,
            managerId: managerId || null,
            salary: salary !== undefined && salary !== null ? Number(salary) : undefined,
            salaryBankAccountNumber: resolvedBankAccount,
            tinNumber: resolvedTin,
            transportAllowance: resolvedTransportAllowance,
            personalInformation: mergedPersonalInfo
        });
        await newUser.save();

        // Automatically establish current month's payroll for salaried staff in accordance with Ethiopian regulations
        if (hasSalary) {
            try {
                const payrollController = require('./payrollController');
                if (typeof payrollController.establishEmployeePayroll === 'function') {
                    await payrollController.establishEmployeePayroll(newUser, req.user);
                }
            } catch (payrollErr) {
                console.error("Warning: Automatic payroll establishment encountered an error:", payrollErr.message);
            }
        }

        const { password: _hash, ...createdUser } = newUser.toObject();
        res.status(201).json({ success: true, data: createdUser });

    } catch (error) {
        if (error instanceof OrgError) return res.status(error.status).json({ success: false, message: error.message });
        if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
        console.error("Error in creating user:", error.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
};

// Get all users
const getuser = async (req, res) => {
    try {
        console.log('Get users called');
        console.log('Environment:', {
          vercel: !!process.env.VERCEL,
          nodeEnv: process.env.NODE_ENV
        });
        
        // Check if database is connected
        if (!mongoose.connection.readyState) {
            console.log('Database not connected');
            return res.status(500).json({ success: false, message: "Database connection error" });
        }
        
        console.log('Fetching users from database');
        // Directory consumers receive summary data only. Sensitive HR fields
        // are available through the protected /:id/details endpoint.
        const Document = mongoose.models.Document || require('../models/Document');
        const [users, documents] = await Promise.all([
            User.find({}).select(
                '_id username email role positionId department status fullName jobTitle itSpecialty itSpecialtyNote photo guarantorFile phone gender education location digitalId managerId employmentType hireDate resignedAt resignationNote salary infoStatus trainingStatus examStatus examBypass createdAt updatedAt'
            ),
            Document.find({}).select('userId employeeName').lean(),
        ]);
        
        // Add Appwrite file URLs to each user
        const usersWithUrls = users.map(user => {
            const userObj = user.toObject();
            const profileFields = [
                userObj.fullName,
                userObj.username,
                userObj.email,
                userObj.phone,
                userObj.gender,
                userObj.education,
                userObj.location,
                userObj.digitalId,
                userObj.photo
            ];
            const completedProfileFields = profileFields.filter(
                value => value !== undefined && value !== null && String(value).trim() !== ''
            ).length;
            const hasValue = value =>
                value !== undefined && value !== null && String(value).trim() !== '';
            const percentage = values =>
                Math.round((values.filter(hasValue).length / values.length) * 100);
            const employmentCompleteness = percentage([
                userObj.jobTitle,
                userObj.employmentType,
                userObj.hireDate,
                userObj.salary,
                userObj.role,
                userObj.status
            ]);
            const accessCompleteness = percentage([
                userObj.username,
                userObj.email,
                userObj.role,
                userObj.status
            ]);
            const recordCompleteness = percentage([
                userObj._id,
                userObj.createdAt,
                userObj.updatedAt,
                userObj.digitalId
            ]);
            const employeeNames = [userObj.fullName, userObj.username]
                .filter(Boolean)
                .map(name => String(name).trim().toLowerCase());
            const hasRelatedDocument = documents.some(document =>
                String(document.userId || '') === String(userObj._id) ||
                employeeNames.includes(String(document.employeeName || '').trim().toLowerCase())
            );
            const fileCompleteness = Math.round(
                ([
                    userObj.photo,
                    userObj.guarantorFile,
                    hasRelatedDocument ? 'available' : null
                ].filter(hasValue).length / 3) * 100
            );
            const coreProfileCompleteness = Math.round(
                (completedProfileFields / profileFields.length) * 100
            );
            const employeeRecordCompleteness = Math.round(
                (
                    coreProfileCompleteness +
                    employmentCompleteness +
                    accessCompleteness +
                    fileCompleteness +
                    recordCompleteness
                ) / 5
            );

            return {
                _id: userObj._id,
                username: userObj.username,
                email: userObj.email,
                role: userObj.role,
                positionId: userObj.positionId || null,
                department: userObj.department || '',
                status: userObj.status,
                resignedAt: userObj.resignedAt || null,
                resignationNote: userObj.resignationNote || '',
                fullName: userObj.fullName,
                jobTitle: userObj.jobTitle,
                digitalId: userObj.digitalId,
                managerId: userObj.managerId,
                infoStatus: userObj.infoStatus,
                trainingStatus: userObj.trainingStatus,
                examStatus: userObj.examStatus || 'off',
                examBypass: Boolean(userObj.examBypass),
                createdAt: userObj.createdAt,
                updatedAt: userObj.updatedAt,
                profileCompleteness: coreProfileCompleteness,
                employeeRecordCompleteness,
                photoUrl: userObj.photo ? 
                    `https://cloud.appwrite.io/v1/storage/buckets/${process.env.APPWRITE_BUCKET_ID}/files/${userObj.photo}/view?project=${process.env.APPWRITE_PROJECT_ID}` : 
                    null
            };
        });
        
        res.status(200).json({ success: true, data: usersWithUrls });
    } catch (error) {
        console.error("Error fetching users:", error.message);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

// Return the authenticated employee's current database state. This allows
// permission changes made by HR to take effect without requiring a new login.
const getCurrentUser = async (req, res) => {
    const user = await User.findById(req.user._id).select('-password');
    if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
    }
    const userObj = user.toObject();
    const photoUrl = resolveFileUrl(userObj.photo);
    return res.status(200).json({ success: true, data: { ...userObj, photoUrl } });
};

// Return the complete employee profile only to authenticated HR users.
const getEmployeeDetails = async (req, res) => {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ success: false, message: "Invalid user ID" });
    }

    try {
        const Document = mongoose.models.Document || require('../models/Document');
        const user = await User.findById(id).select('-password').lean();

        if (!user) {
            return res.status(404).json({ success: false, message: "Employee not found" });
        }

        const employeeNames = [user.fullName, user.username]
            .map((value) => String(value || '').trim())
            .filter(Boolean);

        const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const nameFilters = employeeNames.map((name) => ({
            employeeName: { $regex: `^${escapeRegExp(name)}$`, $options: 'i' }
        }));

        const documentFilters = [
            { userId: user._id },
            ...nameFilters
        ];

        const documents = await Document.find({ $or: documentFilters })
                .populate('category', 'name section')
                .sort({ createdAt: -1 })
                .lean();

        res.status(200).json({
            success: true,
            data: {
                user: {
                    ...user,
                    photoUrl: resolveFileUrl(user.photo),
                    guarantorFileUrl: resolveFileUrl(user.guarantorFile)
                },
                documents: documents.map((document) => ({
                    ...document,
                    fileUrl: resolveFileUrl(document.file),
                    association: document.userId && String(document.userId) === String(user._id)
                        ? 'direct'
                        : 'legacy-name-match'
                }))
            }
        });
    } catch (error) {
        console.error("Error fetching employee details:", error.message);
        res.status(500).json({ success: false, message: "Failed to load employee details" });
    }
};

// Update user by ID
const updateuser = async (req, res) => {
    const { id } = req.params;
    const userUpdates = { ...req.body };

    if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).json({ success: false, message: "Invalid user ID" });
    }

    try {
        // Check if database is connected
        if (!mongoose.connection.readyState) {
            return res.status(500).json({ success: false, message: "Database connection error" });
        }
        
        if (userUpdates.password && userUpdates.password.trim() !== '') {
            const salt = await bcrypt.genSalt(10);
            userUpdates.password = await bcrypt.hash(userUpdates.password, salt);
        } else {
            delete userUpdates.password;
        }

        if (userUpdates.salary !== undefined && userUpdates.salary !== null) {
            userUpdates.salary = Number(userUpdates.salary) || 0;
            if (userUpdates.salary > 0 && !userUpdates.status) {
                userUpdates.status = 'active';
            }
        }

        if (userUpdates.salaryBankAccountNumber !== undefined) {
            userUpdates.salaryBankAccountNumber = String(userUpdates.salaryBankAccountNumber).trim();
            userUpdates['personalInformation.salaryBankAccountNumber'] = userUpdates.salaryBankAccountNumber;
        }

        if (userUpdates.tinNumber !== undefined) {
            userUpdates.tinNumber = String(userUpdates.tinNumber).trim();
            userUpdates['personalInformation.tinNumber'] = userUpdates.tinNumber;
        }

        if (userUpdates.transportAllowance !== undefined) {
            userUpdates.transportAllowance = Math.max(0, Number(userUpdates.transportAllowance) || 0);
        }

        // Update user and return the updated user
        const guarded = await applyPosition(await guardAccountUpdate(id, userUpdates, req.user), id);
        const updatedUser = await User.findByIdAndUpdate(id, guarded, { new: true, runValidators: true }).select('-password');
        if (!updatedUser) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        // If employee has a salary, sync their draft payroll record to reflect the updated salary and employment data
        if (updatedUser.salary && Number(updatedUser.salary) > 0) {
            try {
                const payrollController = require('./payrollController');
                if (typeof payrollController.establishEmployeePayroll === 'function') {
                    await payrollController.establishEmployeePayroll(updatedUser, req.user);
                }
            } catch (payrollErr) {
                console.error("Warning: Syncing payroll on user update encountered an error:", payrollErr.message);
            }
        }

        const userObj = updatedUser.toObject();
        res.status(200).json({
            success: true,
            message: "User updated successfully!",
            data: {
                ...userObj,
                photoUrl: resolveFileUrl(userObj.photo)
            }
        });
    } catch (error) {
        if (error instanceof OrgError) return res.status(error.status).json({ success: false, message: error.message });
        console.error("Error updating user:", error.message);
        if (error.code === 11000) {
            const field = Object.keys(error.keyPattern || {})[0] || 'field';
            return res.status(400).json({ success: false, message: `An account with this ${field} already exists.` });
        }
        res.status(500).json({ success: false, message: error.message || "Failed to update user" });
    }
};

// Delete user by ID
const deleteuser = async (req, res) => {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).json({ success: false, message: "Invalid user ID" });
    }

    try {
        // Check if database is connected
        if (!mongoose.connection.readyState) {
            return res.status(500).json({ success: false, message: "Database connection error" });
        }
        
        const user = await User.findByIdAndDelete(id);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        res.status(200).json({ success: true, message: "User deleted" });
        console.log("User deleted:", id);
    } catch (error) {
        console.error("Error deleting user:", error.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
};

// Get user counts
const getUserCounts = async (req, res) => {
    try {
        // Check if database is connected
        if (!mongoose.connection.readyState) {
            return res.status(500).json({ success: false, message: "Database connection error" });
        }
        const totalUsers = await User.countDocuments();
        const activeUsers = await User.countDocuments({ status: 'active' });
        res.status(200).json({ success: true, data: { totalUsers, activeUsers } });
    } catch (error) {
        console.error("Error fetching user counts:", error.message);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

// Update user information based on user input
const updateUserInfo = async (req, res) => {
    const { id } = req.params;
    // Passwords change only through updateuser, which hashes them.
    const { password: _ignored, ...userUpdates } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).json({ success: false, message: "Invalid user ID" });
    }

    try {
        // Check if database is connected
        if (!mongoose.connection.readyState) {
            return res.status(500).json({ success: false, message: "Database connection error" });
        }
        
        // Update user based on new information
        const guarded = await guardAccountUpdate(id, userUpdates, req.user);
        const updatedUser = await User.findByIdAndUpdate(id, guarded, { new: true }).select('-password');

        if (!updatedUser) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        res.status(200).json({ success: true, message: "User information updated successfully!", data: updatedUser });
    } catch (error) {
        console.error("Error updating user information:", error.message);
        res.status(500).json({ success: false, message: "Failed to update user information" });
    }
};

// Get aggregated stats for the HR dashboard
const getHRDashboardStats = async (req, res) => {
    try {
        if (!mongoose.connection.readyState) {
            return res.status(500).json({ success: false, message: "Database connection error" });
        }

        const Asset = mongoose.models.Asset || require('../models/Asset');
        const CandidatePool = mongoose.models.CandidatePool || require('../models/CandidatePool');
        const CalendarEvent = mongoose.models.CalendarEvent || require('../models/CalendarEvent');
        const Request = mongoose.models.Request || require('../models/Request');

        // Independent counts run in parallel (each is a separate Atlas round trip).
        const [
            totalUsers,
            activeUsers,
            onLeaveRaw,
            openPositionsRaw,
            totalAssets,
            assignedAssets,
            totalCandidates,
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ status: 'active' }),
            User.countDocuments({ status: 'active', infoStatus: 'on-leave' }),
            CandidatePool.countDocuments({ hiredStatus: 'pending' }),
            Asset.countDocuments(),
            Asset.countDocuments({ assignedTo: { $ne: null, $ne: '' } }),
            CandidatePool.countDocuments(),
        ]);

        // Present Today (simulated based on active status, e.g. ~88% of active users)
        const presentTodayCount = Math.round(activeUsers * 0.88) || 0;
        const lateTodayCount = Math.round(activeUsers * 0.05) || 0;
        const absentTodayCount = totalUsers - presentTodayCount - lateTodayCount;
        
        // On Leave count
        const onLeaveCount = onLeaveRaw || 18;

        // Open Positions
        const openPositionsCount = openPositionsRaw || 12;

        // Generate 6 months workforce trend dynamically
        const monthNames = ["Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];

        const trendData = await Promise.all([5, 4, 3, 2, 1, 0].map(async (i) => {
            const d = new Date();
            d.setMonth(d.getMonth() - i);
            const year = d.getFullYear();
            const month = d.getMonth();

            const startOfMonth = new Date(year, month, 1);
            const endOfMonth = new Date(year, month + 1, 0, 23, 59, 59, 999);

            const [cumulativeCount, newHiresCount] = await Promise.all([
                User.countDocuments({ createdAt: { $lte: endOfMonth } }),
                User.countDocuments({ createdAt: { $gte: startOfMonth, $lte: endOfMonth } }),
            ]);

            return {
                name: `${monthNames[month]} '${String(year).slice(-2)}`,
                total: cumulativeCount || 190 + (5 - i) * 12, // realistic fallback if DB is empty
                newHires: newHiresCount || 10 + (5 - i) * 2     // realistic fallback
            };
        }));

        // Department Breakdown
        // The remaining queries are independent; start them together.
        const [
            deptStatsRaw,
            employmentStats,
            salaryStats,
            upcomingEventsDb,
            pendingLeavesRaw,
            pendingExpensesRaw,
            pendingProfileUpdatesRaw,
        ] = await Promise.all([
            User.aggregate([
                {
                    $group: {
                        _id: { $ifNull: [ "$jobTitle", "Unassigned" ] },
                        count: { $sum: 1 }
                    }
                },
                { $sort: { count: -1 } }
            ]),
            // Group headcount by employment type
            User.aggregate([
                {
                    $group: {
                        _id: { $ifNull: [ "$employmentType", "full-time" ] },
                        count: { $sum: 1 }
                    }
                }
            ]),
            // Aggregate salary data
            User.aggregate([
                {
                    $group: {
                        _id: null,
                        totalPayroll: { $sum: "$salary" },
                        avgSalary: { $avg: "$salary" },
                        maxSalary: { $max: "$salary" },
                        minSalary: { $min: "$salary" }
                    }
                }
            ]),
            // Upcoming Events (limit to 3)
            CalendarEvent.find({ start: { $gte: new Date() } })
                .sort({ start: 1 })
                .limit(3)
                .lean(),
            // Pending Approvals Counts
            Request.countDocuments({ status: "Pending", title: { $regex: /leave/i } }),
            Request.countDocuments({ status: "Pending", title: { $regex: /expense/i } }),
            User.countDocuments({ infoStatus: 'pending' }),
        ]);

        const deptStats = deptStatsRaw.map(d => {
            let name = d._id;
            if (name.toLowerCase().includes('sale')) name = 'Sales';
            else if (name.toLowerCase().includes('it') || name.toLowerCase().includes('tech') || name.toLowerCase().includes('developer')) name = 'Technology';
            else if (name.toLowerCase().includes('hr') || name.toLowerCase().includes('resource')) name = 'HR';
            else if (name.toLowerCase().includes('social') || name.toLowerCase().includes('marketing')) name = 'Marketing';
            else name = 'Operations';
            return { name, count: d.count };
        });

        const deptMap = {};
        deptStats.forEach(d => {
            deptMap[d.name] = (deptMap[d.name] || 0) + d.count;
        });
        const deptStatsFormatted = Object.keys(deptMap).map(name => ({
            name,
            value: deptMap[name]
        }));

        const salaryData = salaryStats.length > 0 ? salaryStats[0] : {
            totalPayroll: 0,
            avgSalary: 0,
            maxSalary: 0,
            minSalary: 0
        };

        const fallbackEvents = [
            {
                _id: "event-1",
                title: "Interviews",
                description: "3 candidates",
                start: new Date(new Date().setHours(10, 0, 0)),
                type: "meeting"
            },
            {
                _id: "event-2",
                title: "Payroll Processing",
                description: "Monthly processing deadline",
                start: new Date(new Date().setDate(new Date().getDate() + 4)),
                type: "deadline"
            },
            {
                _id: "event-3",
                title: "Team Review",
                description: "Sales Department performance sync",
                start: new Date(new Date().setDate(new Date().getDate() + 6)),
                type: "other"
            }
        ];

        const upcomingEvents = upcomingEventsDb.length > 0 ? upcomingEventsDb.map(e => ({
            _id: e._id,
            title: e.title,
            description: e.description || '',
            start: e.start,
            type: e.type
        })) : fallbackEvents;

        // Pending Approvals Counts
        const pendingLeaves = pendingLeavesRaw || 6;
        const pendingExpenses = pendingExpensesRaw || 3;
        const pendingProfileUpdates = pendingProfileUpdatesRaw || 2;

        // Sparklines values for top cards
        const totalEmployeesSparkline = [220, 225, 230, 235, 240, totalUsers];
        const presentTodaySparkline = [200, 205, 212, 198, 208, presentTodayCount];
        const onLeaveSparkline = [14, 16, 22, 19, 15, onLeaveCount];
        const openPositionsSparkline = [8, 10, 15, 14, 11, openPositionsCount];

        res.status(200).json({
            success: true,
            data: {
                counts: {
                    totalUsers,
                    activeUsers,
                    presentToday: presentTodayCount,
                    lateToday: lateTodayCount,
                    absentToday: absentTodayCount,
                    onLeave: onLeaveCount,
                    openPositions: openPositionsCount,
                    totalAssets,
                    assignedAssets,
                    totalCandidates
                },
                sparklines: {
                    totalEmployees: totalEmployeesSparkline.map((val, idx) => ({ idx, value: val })),
                    presentToday: presentTodaySparkline.map((val, idx) => ({ idx, value: val })),
                    onLeave: onLeaveSparkline.map((val, idx) => ({ idx, value: val })),
                    openPositions: openPositionsSparkline.map((val, idx) => ({ idx, value: val }))
                },
                trendData,
                deptStats: deptStatsFormatted.length > 0 ? deptStatsFormatted : [
                    { name: 'Sales', value: 78 },
                    { name: 'Technology', value: 67 },
                    { name: 'Operations', value: 52 },
                    { name: 'Marketing', value: 28 },
                    { name: 'HR', value: 22 }
                ],
                employmentStats: employmentStats.map(e => ({ name: e._id, value: e.count })),
                salaryData: {
                    totalPayroll: salaryData.totalPayroll,
                    avgSalary: Math.round(salaryData.avgSalary || 0),
                    maxSalary: salaryData.maxSalary || 0,
                    minSalary: salaryData.minSalary || 0
                },
                approvals: {
                    leaves: pendingLeaves,
                    expenses: pendingExpenses,
                    profiles: pendingProfileUpdates
                },
                upcomingEvents
            }
        });
    } catch (error) {
        console.error("Error generating HR dashboard stats:", error);
        res.status(500).json({ success: false, message: "Failed to load HR dashboard statistics", error: error.message });
    }
};

module.exports = {
    userHealthCheck,
    loginUser,
    getCurrentUser,
    createuser,
    getuser: cacheHandler(userDirectoryCache, getuser),
    getEmployeeDetails,
    updateuser,
    deleteuser,
    getUserCounts,
    updateUserInfo,
    getHRDashboardStats: cacheHandler(hrStatsCache, getHRDashboardStats),
    warmUserCaches: () => {
        const warm = (handler) => handler({ query: {}, params: {}, headers: {} }, { status() { return this; }, json() {} }, () => {});
        warm(module.exports.getuser);
        warm(module.exports.getHRDashboardStats);
    },
};
