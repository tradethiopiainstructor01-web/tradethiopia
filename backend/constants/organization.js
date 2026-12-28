// The company's structure: departments, positions and the access each position grants.
//
// Departments and positions live in the database so HR can manage them. The lists below
// are only the starting set, created once when the collections are first used.
//
// Access roles are different: each one is a dashboard and a set of screens that exist in
// the code, so they are fixed here. A position always points at one of them.

const keyOf = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const WORK_TYPES = [
  { value: 'management', label: 'Management' },
  { value: 'sales', label: 'Sales' },
  { value: 'customer_success', label: 'Customer service' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'social_media', label: 'Social media' },
  { value: 'ecommerce', label: 'Ecommerce' },
  { value: 'hr', label: 'Human resources' },
  { value: 'finance', label: 'Finance' },
  { value: 'it', label: 'IT & technology' },
  { value: 'media', label: 'Media / TV' },
  { value: 'training', label: 'Training & education' },
  { value: 'business_unit', label: 'Business unit' },
  { value: 'other', label: 'Other' },
];

const LEVELS = [
  { value: 'officer', label: 'Officer / Staff' },
  { value: 'team_leader', label: 'Team Leader' },
  { value: 'manager', label: 'Manager' },
  { value: 'executive', label: 'Executive' },
];

// value is what is stored on the user and checked by the routes; label is what people see.
const ACCESS_ROLES = [
  { value: 'admin', label: 'System Administrator', description: 'Full access to every screen' },
  { value: 'CEO', label: 'CEO dashboard', description: 'Company-wide executive view' },
  { value: 'COO', label: 'COO dashboard', description: 'Operations view across departments' },
  { value: 'supervisor', label: 'Supervisor', description: 'Supervisor dashboard' },
  { value: 'HR', label: 'HR', description: 'Employees, attendance, payroll, recruitment' },
  { value: 'finance', label: 'Finance', description: 'Finance dashboard' },
  { value: 'sales', label: 'Sales — staff', description: 'Sales dashboard, own customers' },
  { value: 'salesmanager', label: 'Sales — manager', description: 'Sales team, targets, ecommerce data' },
  { value: 'customerservice', label: 'Customer Success — staff', description: 'Customer follow-up dashboard' },
  { value: 'CustomerSuccessManager', label: 'Customer Success — manager', description: 'Customer Success team and reports' },
  { value: 'reception', label: 'Reception', description: 'Reception dashboard' },
  { value: 'EventManager', label: 'Events', description: 'Event management' },
  { value: 'SocialmediaManager', label: 'Social Media', description: 'Social media dashboard' },
  { value: 'IT Officer', label: 'IT — officer', description: 'IT dashboard, own tasks' },
  { value: 'IT Team Leader', label: 'IT — team leader', description: 'IT dashboard, team tasks' },
  { value: 'IT Manager', label: 'IT — manager', description: 'IT dashboard, full control' },
  { value: 'tradextv', label: 'Tradex TV', description: 'Tradex TV dashboard' },
  { value: 'Enisra', label: 'Enisra', description: 'Enisra dashboard' },
  { value: 'tessbinadmin', label: 'Tessbin — registrar', description: 'Tessbin admin dashboard' },
  { value: 'Instructor', label: 'Tessbin — instructor', description: 'Instructor screens' },
  { value: 'employee', label: 'General employee', description: 'Own profile and requests only' },
];

// Old spellings still accepted on save, and turned into the official value.
const ROLE_ALIASES = {
  hr: 'HR',
  enisra: 'Enisra', ensra: 'Enisra',
  socialmedia: 'SocialmediaManager',
  it: 'IT Officer', itstaff: 'IT Officer', itofficer: 'IT Officer',
  itteamleader: 'IT Team Leader', itleader: 'IT Team Leader',
  itmanager: 'IT Manager', itadmin: 'IT Manager',
  coo2: 'COO', '2coo': 'COO',
  tessbin: 'tessbinadmin',
  tetv: 'tradextv',
};

const ROLE_BY_KEY = new Map(ACCESS_ROLES.map((role) => [keyOf(role.value), role.value]));
Object.entries(ROLE_ALIASES).forEach(([alias, value]) => ROLE_BY_KEY.set(alias, value));

// Returns the official spelling, or the value unchanged when it is not a known role.
const canonicalRole = (role) => {
  if (typeof role !== 'string') return role; // leave query operators and patterns alone
  return ROLE_BY_KEY.get(keyOf(role)) || String(role).trim();
};

const isKnownRole = (role) => typeof role === 'string' && ROLE_BY_KEY.has(keyOf(role));

const DEFAULT_DEPARTMENTS = [
  { key: 'management', name: 'Management', workType: 'management', description: 'CEO, COO, CTO and company administration' },
  { key: 'sales', name: 'Sales', workType: 'sales' },
  { key: 'customer-success', name: 'Customer Success', workType: 'customer_success', description: 'Customer service and reception' },
  { key: 'marketing', name: 'Marketing', workType: 'marketing' },
  { key: 'social-media', name: 'Social Media', workType: 'social_media' },
  { key: 'ecommerce', name: 'Ecommerce', workType: 'ecommerce' },
  { key: 'hr', name: 'HR', workType: 'hr' },
  { key: 'finance', name: 'Finance', workType: 'finance' },
  { key: 'it', name: 'IT', workType: 'it' },
  { key: 'tradex-tv', name: 'Tradex TV', workType: 'media' },
  { key: 'enisra', name: 'Enisra', workType: 'business_unit' },
  { key: 'tessbin', name: 'Tessbin', workType: 'training', description: 'TESBINN school: registrar and instructors' },
];

// Spellings found in old records, mapped to the department they mean.
const DEPARTMENT_ALIASES = {
  management: ['management', 'admin', 'administration', 'operations', 'executive'],
  sales: ['sales', 'sale', 'salesdepartment'],
  'customer-success': ['customersuccess', 'customerservice', 'customerservices', 'cs', 'reception'],
  marketing: ['marketing', 'events', 'event'],
  'social-media': ['socialmedia', 'social'],
  ecommerce: ['ecommerce'],
  hr: ['hr', 'humanresources', 'humanresource'],
  finance: ['finance', 'accounting'],
  it: ['it', 'itdepartment', 'ittechnology', 'technology'],
  'tradex-tv': ['tradextv', 'tradex', 'tetv', 'ttv'],
  enisra: ['enisra', 'ensira', 'ensra'],
  tessbin: ['tessbin', 'tesbinn', 'tesbin', 'training', 'academicadministrative'],
};

const DEPARTMENT_NAME_BY_KEY = new Map();
DEFAULT_DEPARTMENTS.forEach((dept) => {
  (DEPARTMENT_ALIASES[dept.key] || []).forEach((alias) => DEPARTMENT_NAME_BY_KEY.set(alias, dept.name));
});

// Official name for a known spelling; anything else is only trimmed.
const canonicalDepartment = (value) => {
  if (typeof value !== 'string') return value;
  const text = String(value).trim();
  return DEPARTMENT_NAME_BY_KEY.get(keyOf(text)) || text;
};

const DEFAULT_POSITIONS = [
  { key: 'ceo', department: 'management', name: 'CEO', level: 'executive', accessRole: 'CEO', unique: true },
  { key: 'coo', department: 'management', name: 'COO', level: 'executive', accessRole: 'COO', unique: true },
  { key: 'cto', department: 'management', name: 'CTO', level: 'executive', accessRole: 'IT Manager', unique: true },
  { key: 'system-admin', department: 'management', name: 'System Administrator', level: 'manager', accessRole: 'admin' },
  { key: 'supervisor', department: 'management', name: 'Supervisor', level: 'manager', accessRole: 'supervisor' },

  { key: 'sales-officer', department: 'sales', name: 'Sales Officer', level: 'officer', accessRole: 'sales' },
  { key: 'sales-team-leader', department: 'sales', name: 'Sales Team Leader', level: 'team_leader', accessRole: 'sales' },
  { key: 'sales-manager', department: 'sales', name: 'Sales Manager', level: 'manager', accessRole: 'salesmanager' },

  { key: 'ecommerce-sales-officer', department: 'ecommerce', name: 'Ecommerce Sales Officer', level: 'officer', accessRole: 'sales' },
  { key: 'ecommerce-team-leader', department: 'ecommerce', name: 'Ecommerce Team Leader', level: 'team_leader', accessRole: 'sales' },
  { key: 'ecommerce-manager', department: 'ecommerce', name: 'Ecommerce Manager', level: 'manager', accessRole: 'salesmanager' },

  { key: 'cs-officer', department: 'customer-success', name: 'Customer Success Officer', level: 'officer', accessRole: 'customerservice' },
  { key: 'receptionist', department: 'customer-success', name: 'Receptionist', level: 'officer', accessRole: 'reception' },
  { key: 'cs-team-leader', department: 'customer-success', name: 'Customer Success Team Leader', level: 'team_leader', accessRole: 'customerservice' },
  { key: 'cs-manager', department: 'customer-success', name: 'Customer Success Manager', level: 'manager', accessRole: 'CustomerSuccessManager' },

  { key: 'marketing-team-leader', department: 'marketing', name: 'Marketing Team Leader', level: 'team_leader', accessRole: 'EventManager' },
  { key: 'event-manager', department: 'marketing', name: 'Event Manager', level: 'manager', accessRole: 'EventManager' },
  { key: 'social-media-team-leader', department: 'social-media', name: 'Social Media Team Leader', level: 'team_leader', accessRole: 'SocialmediaManager' },
  { key: 'social-media-manager', department: 'social-media', name: 'Social Media Manager', level: 'manager', accessRole: 'SocialmediaManager' },

  { key: 'hr-officer', department: 'hr', name: 'HR Officer', level: 'officer', accessRole: 'HR' },
  { key: 'hr-team-leader', department: 'hr', name: 'HR Team Leader', level: 'team_leader', accessRole: 'HR' },
  { key: 'hr-manager', department: 'hr', name: 'HR Manager', level: 'manager', accessRole: 'HR' },
  { key: 'finance-officer', department: 'finance', name: 'Finance Officer', level: 'officer', accessRole: 'finance' },
  { key: 'finance-team-leader', department: 'finance', name: 'Finance Team Leader', level: 'team_leader', accessRole: 'finance' },

  { key: 'it-officer', department: 'it', name: 'IT Officer', level: 'officer', accessRole: 'IT Officer' },
  { key: 'it-team-leader', department: 'it', name: 'IT Team Leader', level: 'team_leader', accessRole: 'IT Team Leader' },
  { key: 'it-manager', department: 'it', name: 'IT Manager', level: 'manager', accessRole: 'IT Manager' },

  { key: 'tradex-tv-officer', department: 'tradex-tv', name: 'Tradex TV Officer', level: 'officer', accessRole: 'tradextv' },
  { key: 'tradex-tv-team-leader', department: 'tradex-tv', name: 'Tradex TV Team Leader', level: 'team_leader', accessRole: 'tradextv' },
  { key: 'enisra-officer', department: 'enisra', name: 'Enisra Officer', level: 'officer', accessRole: 'Enisra' },
  { key: 'enisra-team-leader', department: 'enisra', name: 'Enisra Team Leader', level: 'team_leader', accessRole: 'Enisra' },
  { key: 'registrar', department: 'tessbin', name: 'Registrar', level: 'manager', accessRole: 'tessbinadmin' },
  { key: 'tessbin-team-leader', department: 'tessbin', name: 'Tessbin Team Leader', level: 'team_leader', accessRole: 'tessbinadmin' },
  { key: 'instructor', department: 'tessbin', name: 'Instructor', level: 'officer', accessRole: 'Instructor' },
];

// The position an existing account most likely holds, judged by its access role alone.
const DEFAULT_POSITION_FOR_ROLE = {
  admin: 'system-admin', CEO: 'ceo', COO: 'coo', supervisor: 'supervisor',
  HR: 'hr-officer', finance: 'finance-officer',
  sales: 'sales-officer', salesmanager: 'sales-manager',
  customerservice: 'cs-officer', CustomerSuccessManager: 'cs-manager', reception: 'receptionist',
  EventManager: 'event-manager', SocialmediaManager: 'social-media-manager',
  'IT Officer': 'it-officer', 'IT Team Leader': 'it-team-leader', 'IT Manager': 'it-manager',
  tradextv: 'tradex-tv-officer', Enisra: 'enisra-officer',
  tessbinadmin: 'registrar', Instructor: 'instructor',
};

// The department a role belongs to when nothing else says so ('' for general employees).
const defaultDepartmentForRole = (role) => {
  const positionKey = DEFAULT_POSITION_FOR_ROLE[canonicalRole(role)];
  const position = DEFAULT_POSITIONS.find((p) => p.key === positionKey);
  return DEFAULT_DEPARTMENTS.find((d) => d.key === position?.department)?.name || '';
};

module.exports = {
  keyOf,
  defaultDepartmentForRole,
  WORK_TYPES,
  LEVELS,
  ACCESS_ROLES,
  ROLE_ALIASES,
  canonicalRole,
  isKnownRole,
  DEFAULT_DEPARTMENTS,
  DEFAULT_POSITIONS,
  DEFAULT_POSITION_FOR_ROLE,
  canonicalDepartment,
};
