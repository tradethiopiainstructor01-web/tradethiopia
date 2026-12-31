// Which team registered a student: 'Sales', 'Customer Service', 'TESBINN' or 'Other'.
const TTL_MS = 5 * 60 * 1000;
const clean = (value) => (value || '').toString().trim().toLowerCase().replace(/\s+/g, ' ');

const teamOfRole = (role) => {
  const name = clean(role).replace(/[\s_-]/g, '');
  if (name.includes('tessbin')) return 'TESBINN';
  if (name.startsWith('sales')) return 'Sales';
  if (name.startsWith('customerservice') || name.startsWith('customersuccess')) return 'Customer Service';
  return 'Other';
};

// Many imported records only carry a general name such as "Customer Success".
const teamOfName = (name) => {
  if (/\bcustomer (success|service)\b|\bcs\b/.test(name)) return 'Customer Service';
  if (/\bsales/.test(name)) return 'Sales';
  return 'Other';
};

const buildTeamFinder = (users = []) => {
  const byId = new Map();
  const byEmail = new Map();
  const byName = new Map();
  users.forEach((user) => {
    const team = teamOfRole(user.role);
    byId.set(String(user._id), team);
    if (user.email) byEmail.set(clean(user.email), team);
    [user.fullName, user.username].map(clean).filter(Boolean).forEach((name) => {
      // A name shared by people in different teams does not say which team it was.
      byName.set(name, byName.has(name) && byName.get(name) !== team ? null : team);
    });
  });
  return (student) => {
    const name = clean(student.registeredBy);
    return byId.get(String(student.createdBy || ''))
      || byId.get(String(student.agentId || ''))
      || byEmail.get(clean(student.registeredByEmail))
      || byName.get(name)
      || teamOfName(name);
  };
};

let finder = null;
let loadedAt = 0;
let loading = null;

const load = () => {
  loading ??= require('../models/user.model').find({}).select('role email fullName username').lean()
    .then((users) => {
      finder = buildTeamFinder(users);
      loadedAt = Date.now();
    })
    .catch((error) => console.warn('Registrar teams could not be loaded:', error.message))
    .finally(() => { loading = null; });
  return loading;
};

// Waits for the accounts only the first time; later they refresh in the background.
const getTeamFinder = async () => {
  if (!finder) await load();
  else if (Date.now() - loadedAt > TTL_MS) load();
  return finder || buildTeamFinder();
};

module.exports = { buildTeamFinder, getTeamFinder };
