const ROLE_DEPARTMENT_MAP = {
  admin: "Management",
  ceo: "Management",
  supervisor: "Management",
  finance: "Finance",
  hr: "HR",
  sales: "Sales",
  salesmanager: "Sales",
  salessupervisor: "Sales",
  customerservice: "Customer Success",
  customersuccess: "Customer Success",
  customersuccessmanager: "Customer Success",
  socialmediamanager: "Social Media",
  socialmedia: "Social Media",
  it: "IT",
  itstaff: "IT",
  itteamleader: "IT",
  itmanager: "IT",
  tetv: "Tradex TV",
  tradex: "Tradex TV",
  tradextv: "Tradex TV",
  reception: "Customer Success",
  enisra: "Enisra",
  coo: "Management",
  coo2: "Management",
  "2coo": "Management",
  cootwo: "Management",
  instructor: "Tessbin",
  eventmanager: "Marketing",
  tessbinadmin: "Tessbin",
  tessbin: "Tessbin",
};

const ROLE_DEPARTMENT_PATTERNS = [
  { regex: /finance/, department: "Finance" },
  { regex: /admin/, department: "Management" },
  { regex: /sales/, department: "Sales" },
  { regex: /tradex/, department: "Tradex TV" },
  { regex: /social/, department: "Social Media" },
  { regex: /customer/, department: "Customer Success" },
  { regex: /success/, department: "Customer Success" },
  { regex: /it/, department: "IT" },
  { regex: /hr/, department: "HR" },
  { regex: /tessbin/, department: "Tessbin" },
];

const ROLE_EXEMPTIONS = new Set(["finance", "admin"]);

const normalizeText = (value) => (value ? value.toString().trim() : "");

const formatDepartmentFromTokens = (value) => {
  if (!value) return "";
  return value
    .split(/[\s_-]+/)
    .map((segment) => {
      const cleaned = segment.toLowerCase();
      return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : "";
    })
    .filter(Boolean)
    .join(" ");
};

const normalizeRoleValue = (role) => normalizeText(role).toLowerCase();

export const getDepartmentFromRole = (role) => {
  const normalizedRole = normalizeRoleValue(role);
  if (!normalizedRole) return "";
  if (ROLE_DEPARTMENT_MAP[normalizedRole]) {
    return ROLE_DEPARTMENT_MAP[normalizedRole];
  }
  for (const entry of ROLE_DEPARTMENT_PATTERNS) {
    if (entry.regex.test(normalizedRole)) {
      return entry.department;
    }
  }
  return formatDepartmentFromTokens(normalizedRole);
};

export const getUserDepartment = (user) => {
  if (!user) return "";
  const profileDept = normalizeText(user.department);
  if (profileDept) return profileDept;
  const roleBasedDept = getDepartmentFromRole(user.role);
  if (roleBasedDept) return roleBasedDept;
  if (user.jobTitle) {
    return formatDepartmentFromTokens(user.jobTitle);
  }
  return "";
};

export const isFinanceOrAdminRole = (role) => {
  const normalized = normalizeRoleValue(role);
  return normalized ? ROLE_EXEMPTIONS.has(normalized) : false;
};
