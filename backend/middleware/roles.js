// middleware to authorize based on user roles
// "IT Officer", "ITOfficer" and "it_officer" are the same role.
const normalizeRole = (role) => (role || '').toString().toLowerCase().replace(/[^a-z0-9]/g, '');

// Authorize if the user's normalized role matches any allowed role (case/space insensitive)
const authorizeRoles = (...allowedRoles) => (req, res, next) => {
  const user = req.user;
  if (!user || !user.role) return res.status(403).json({ message: 'Role required' });

  const normalizedAllowed = allowedRoles.map(normalizeRole);
  const userRole = normalizeRole(user.role);

  if (!normalizedAllowed.includes(userRole)) {
    return res.status(403).json({ message: 'Forbidden: insufficient role' });
  }
  next();
};

module.exports = { authorizeRoles };
