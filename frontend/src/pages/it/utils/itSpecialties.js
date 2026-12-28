// IT department roles and specialties.
// Three roles only: IT Manager, IT Team Leader, IT Officer. A specialty says
// what an officer does day to day; the IT Manager or Team Leader sets it.
// Keep the ids in sync with IT_SPECIALTY_IDS in backend/controllers/it.controller.js.

export const IT_ROLES = ['IT Manager', 'IT Team Leader', 'IT Officer'];

const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Old role names (IT, IT Staff, ITAdmin…) show as one of the three.
export const itRoleLabel = (role) => {
  const r = norm(role);
  if (r === 'itmanager' || r === 'itadmin' || r === 'admin') return 'IT Manager';
  if (r === 'itteamleader' || r === 'itleader') return 'IT Team Leader';
  if (r.startsWith('it')) return 'IT Officer';
  return role || '';
};

export const IT_SPECIALTIES = [
  { id: 'software_developer', label: 'Software Developer', emoji: '💻', color: 'blue', description: 'Builds and maintains our software end to end.' },
  { id: 'frontend_developer', label: 'Frontend Developer', emoji: '🎨', color: 'pink', description: 'Screens, pages and everything users click.' },
  { id: 'backend_developer', label: 'Backend Developer', emoji: '⚙️', color: 'purple', description: 'APIs, databases and business logic behind the screens.' },
  { id: 'fullstack_developer', label: 'Full-stack Developer', emoji: '🧩', color: 'cyan', description: 'Works across frontend and backend.' },
  { id: 'mobile_developer', label: 'Mobile Developer', emoji: '📱', color: 'teal', description: 'Android and iOS apps.' },
  { id: 'devops_engineer', label: 'DevOps Engineer', emoji: '🚀', color: 'orange', description: 'Deployments, servers, CI/CD and uptime.' },
  { id: 'system_admin', label: 'System Administrator', emoji: '🖥️', color: 'gray', description: 'Servers, accounts, backups and access.' },
  { id: 'network_admin', label: 'Network Administrator', emoji: '🌐', color: 'linkedin', description: 'Office network, Wi-Fi, internet and firewalls.' },
  { id: 'it_support', label: 'IT Support', emoji: '🛠️', color: 'green', description: 'Helps staff with devices, software and daily IT issues.' },
  { id: 'security_engineer', label: 'Security Engineer', emoji: '🛡️', color: 'red', description: 'Keeps systems and data safe.' },
  { id: 'qa_engineer', label: 'QA / Tester', emoji: '✅', color: 'green', description: 'Tests features and catches bugs before release.' },
  { id: 'ui_ux_designer', label: 'UI/UX Designer', emoji: '✏️', color: 'pink', description: 'Designs clear, easy-to-use screens.' },
  { id: 'ai_engineer', label: 'AI Engineer', emoji: '🤖', color: 'purple', description: 'Builds AI features and automations.' },
  { id: 'data_scientist', label: 'Data Scientist', emoji: '🔬', color: 'cyan', description: 'Models and insights from company data.' },
  { id: 'data_analyst', label: 'Data Analyst', emoji: '📊', color: 'blue', description: 'Reports, dashboards and numbers for decisions.' },
  { id: 'database_admin', label: 'Database Administrator', emoji: '🗄️', color: 'orange', description: 'Database health, speed and backups.' },
  { id: 'project_coordinator', label: 'IT Project Coordinator', emoji: '📋', color: 'yellow', description: 'Plans work, follows up and keeps projects on track.' },
];

const BY_ID = new Map(IT_SPECIALTIES.map((s) => [s.id, s]));
export const getSpecialty = (id) => BY_ID.get(id) || null;
