// Who may create, change and delete user accounts.

const normalizeRole = (role) => String(role || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const FULL_ADMIN_ROLES = ['admin', 'hr', 'coo', 'ceo'];

// Team managers may only manage accounts that are, and stay, inside their team.
const TEAM_SCOPES = {
  customersuccessmanager: ['customerservice', 'customersuccessmanager'],
  itmanager: ['it', 'itstaff', 'itofficer', 'itleader', 'itteamleader', 'itmanager'],
};

// Fields people may change on their own account.
const SELF_FIELDS = [
  'fullName', 'username', 'email', 'altEmail', 'phone', 'altPhone', 'password',
  'jobTitle', 'department', 'location', 'gender', 'education', 'additionalLanguages',
  'notes', 'bio', 'website', 'twitter', 'linkedin', 'facebook', 'telegram', 'photo',
];

const TEAM_FIELDS = [...SELF_FIELDS, 'role', 'status', 'infoStatus'];

// Changing any of these on your own account would grant yourself something.
const PROTECTED_FIELDS = [
  'role', 'status', 'salary', 'examBypass', 'examStatus', 'trainingStatus',
  'infoStatus', 'managerId', 'punchId', 'points', 'rating',
];

// Same values the frontend treats as "exam approved by HR".
const GRANTED = ['on', 'active', 'approved', 'enabled', 'true', 'passed', 'exempt'];
const isGranted = (value) => GRANTED.includes(String(value || '').trim().toLowerCase());

const pick = (source, fields) =>
  Object.fromEntries(Object.entries(source || {}).filter(([key]) => fields.includes(key)));

const isFullAdmin = (user) => FULL_ADMIN_ROLES.includes(normalizeRole(user?.role));

const teamRoles = (user) => TEAM_SCOPES[normalizeRole(user?.role)] || null;

// Returns { body } with the fields that may be written, or { error }.
const filterSelfUpdate = (user, body = {}) => {
  const allowed = pick(body, SELF_FIELDS);
  const examApproved = isGranted(user.examStatus) || user.examBypass === true;

  for (const field of PROTECTED_FIELDS) {
    const value = body[field];
    if (value === undefined || String(value) === String(user[field] ?? '')) continue;

    // Onboarding steps the employee reports themselves.
    const reportsCompletion = (field === 'trainingStatus' || field === 'examStatus') && value === 'completed';
    // Activation is allowed only after HR has already approved the exam.
    const activates = examApproved
      && ((field === 'status' && value === 'active') || (field === 'examStatus' && value === 'on'));

    if (!reportsCompletion && !activates) {
      return { error: `You cannot change "${field}" on your own account` };
    }
    allowed[field] = value;
  }

  return { body: allowed };
};

const forbid = (res, message = 'You do not have permission to manage this account') =>
  res.status(403).json({ success: false, message });

const canCreateUser = (req, res, next) => {
  if (isFullAdmin(req.user)) return next();

  const scope = teamRoles(req.user);
  if (!scope || !scope.includes(normalizeRole(req.body?.role))) return forbid(res);

  req.body = pick(req.body, TEAM_FIELDS);
  return next();
};

// For PUT and DELETE on /:id. findRole(id) resolves the target account's role.
const createTargetGuard = (findRole) => ({ allowSelf }) => async (req, res, next) => {
  try {
    const isSelf = String(req.user._id) === String(req.params.id);

    if (isFullAdmin(req.user)) return next();

    if (isSelf) {
      if (!allowSelf) return forbid(res);
      const { body, error } = filterSelfUpdate(req.user, req.body);
      if (error) return forbid(res, error);
      req.body = body;
      return next();
    }

    const scope = teamRoles(req.user);
    if (!scope) return forbid(res);

    const targetRole = await findRole(req.params.id);
    if (!scope.includes(normalizeRole(targetRole))) return forbid(res);

    const newRole = req.body?.role;
    if (newRole !== undefined && !scope.includes(normalizeRole(newRole))) {
      return forbid(res, 'You cannot assign a role outside your team');
    }

    req.body = pick(req.body, TEAM_FIELDS);
    return next();
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(404).json({ success: false, message: 'Invalid user ID' });
    }
    return next(error);
  }
};

module.exports = { canCreateUser, createTargetGuard, filterSelfUpdate, isFullAdmin };
