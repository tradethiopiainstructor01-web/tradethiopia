// Who may use the assistant and who may manage it.
//
// While it is being tested, only the IT Manager has it (accessMode 'manager').
// The manager then opens it to selected departments and roles, or to everyone.
// Everyone without access sees nothing of it: no button, no page, no API.
const normalizeRole = (role) => String(role || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const normalizeDept = (dept) => String(dept || '').trim().toLowerCase().replace(/\s+/g, ' ');

// Only the IT Manager manages the assistant ('itadmin' is an old spelling of IT Manager).
const MANAGER_ROLES = ['itmanager', 'itadmin'];
const ACCESS_MODES = ['manager', 'selected', 'everyone'];

const isAssistantManager = (user) => Boolean(user) && MANAGER_ROLES.includes(normalizeRole(user.role));

const isActiveUser = (user) => Boolean(user) && !user.resignedAt && String(user.status || 'active').toLowerCase() !== 'inactive';

// Whether the settings give this person access (the manager always has it).
const hasAccess = (user, settings) => {
  if (isAssistantManager(user)) return true;
  if (settings.accessMode === 'everyone') return true;
  if (settings.accessMode !== 'selected') return false;
  if (settings.allowedRoles.includes(normalizeRole(user?.role))) return true;
  return settings.allowedDepartments.includes(normalizeDept(user?.department));
};

// Returns null when allowed, or a short reason.
const usageBlock = (user, settings) => {
  if (!isActiveUser(user)) return 'account';
  if (!hasAccess(user, settings)) return 'role';
  if (settings.emergencyStop) return 'stopped';
  if (isAssistantManager(user)) return null; // the manager can always reach it to test and set it up
  if (!settings.enabled) return 'off';
  return null;
};

module.exports = { normalizeRole, normalizeDept, MANAGER_ROLES, ACCESS_MODES, isAssistantManager, isActiveUser, hasAccess, usageBlock };
