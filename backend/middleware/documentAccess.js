// HR administrators see every document. Everyone else is limited to their own.
const { isFullAdmin } = require('./userAccess');

const forbid = (res, message = 'You do not have permission to access this document') =>
  res.status(403).json({ success: false, message });

const hrOnly = (req, res, next) => (isFullAdmin(req.user) ? next() : forbid(res, 'HR or admin role required'));

// For GET /: force the filter to the signed-in employee.
const scopeList = (req, res, next) => {
  if (!isFullAdmin(req.user)) {
    req.query = { userId: String(req.user._id), section: 'employees' };
  }
  return next();
};

// For POST /, after multer has parsed the form.
const scopeUpload = (req, res, next) => {
  if (!isFullAdmin(req.user)) {
    req.body.userId = String(req.user._id);
    req.body.section = 'employees';
  }
  return next();
};

// For GET and DELETE /:id. findOwnerId(id) resolves the employee the document belongs to.
const ownerOrHr = (findOwnerId) => async (req, res, next) => {
  if (isFullAdmin(req.user)) return next();
  try {
    const ownerId = await findOwnerId(req.params.id);
    return ownerId && String(ownerId) === String(req.user._id) ? next() : forbid(res);
  } catch (error) {
    if (error.name === 'CastError') return res.status(404).json({ error: 'Document not found' });
    return next(error);
  }
};

module.exports = { hrOnly, scopeList, scopeUpload, ownerOrHr };
