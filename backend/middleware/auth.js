const jwt = require('jsonwebtoken');
const User = require('../models/user.model');

// People HR has marked as resigned may not use the system any more.
const CLOSED_MESSAGE = 'This account is closed because the person has resigned. Contact HR if this is a mistake.';
const isClosedAccount = (user) => Boolean(user?.resignedAt);

const protect = async (req, res, next) => {
    let token;

    // Check for token in headers
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
        return res.status(401).json({ success: false, message: "Not authorized, no token" });
    }

    // Verify token
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        
        // Fetch the full user object and attach to request
        req.user = await User.findById(decoded.id);
        
        if (!req.user) {
            return res.status(401).json({ success: false, message: "Not authorized, user not found" });
        }
        // A login from before HR recorded the resignation stops working at once.
        if (isClosedAccount(req.user)) {
            return res.status(401).json({ success: false, message: CLOSED_MESSAGE });
        }
        
        next();
    } catch (error) {
        res.status(401).json({ success: false, message: "Not authorized, token failed" });
    }
};

module.exports = {
  protect,
  isClosedAccount,
  CLOSED_MESSAGE
};