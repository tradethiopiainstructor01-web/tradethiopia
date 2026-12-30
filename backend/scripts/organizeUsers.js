// One-time cleanup: official role spelling, a real department and a position for every account.
//
//   node scripts/organizeUsers.js           preview only, writes nothing
//   node scripts/organizeUsers.js --apply   creates the departments and positions, then saves
//
// Accounts it cannot place safely (a second active COO, say) are listed and left alone.

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const {
  canonicalRole, canonicalDepartment,
  DEFAULT_DEPARTMENTS, DEFAULT_POSITIONS, DEFAULT_POSITION_FOR_ROLE,
} = require('../constants/organization');

const APPLY = process.argv.includes('--apply');
const DEPARTMENT_NAMES = new Set(DEFAULT_DEPARTMENTS.map((d) => d.name));
const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const titleCase = (text) => text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/Coiurse/g, 'Course');

const planFor = (user, taken) => {
  const change = {};
  const notes = [];

  const role = canonicalRole(user.role);
  if (role !== user.role) change.role = role;

  const positionKey = user.positionId ? null : DEFAULT_POSITION_FOR_ROLE[role];
  const position = DEFAULT_POSITIONS.find((p) => p.key === positionKey);
  if (position) {
    if (position.unique && user.status === 'active' && taken.get(position.key) > 1) {
      notes.push(`${taken.get(position.key)} active accounts have the ${position.name} role; only one can hold it, so no position was given`);
    } else {
      change.positionKey = position.key;
    }
  } else if (!user.positionId) {
    notes.push('general employee: choose a department and position by hand');
  }

  // Department: the position's, unless HR already put them in another real department.
  const rawDept = clean(user.department);
  const known = canonicalDepartment(rawDept);
  const positionDept = position ? DEFAULT_DEPARTMENTS.find((d) => d.key === position.department).name : '';
  let department = DEPARTMENT_NAMES.has(known) ? known : positionDept;
  if (change.positionKey === undefined && !department) department = rawDept;
  if (DEPARTMENT_NAMES.has(known) && positionDept && known !== positionDept) {
    notes.push(`department "${known}" kept, but the usual department for this role is ${positionDept}`);
  }
  if (department !== (user.department ?? '')) change.department = department;

  // Job title: keep what HR typed; fill blanks; a course name typed as a department moves here.
  const rawTitle = clean(user.jobTitle);
  if (!rawTitle) {
    if (rawDept && !DEPARTMENT_NAMES.has(known)) change.jobTitle = titleCase(rawDept);
    else if (change.positionKey) change.jobTitle = position.name;
  }

  return { change, notes };
};

const describe = (user, { change, notes }) => {
  const parts = [];
  if (change.role) parts.push(`role ${user.role} -> ${change.role}`);
  if (change.department !== undefined) parts.push(`department ${JSON.stringify(user.department ?? null)} -> "${change.department}"`);
  if (change.jobTitle) parts.push(`job title -> "${change.jobTitle}"`);
  if (change.positionKey) parts.push(`position -> ${DEFAULT_POSITIONS.find((p) => p.key === change.positionKey).name}`);
  return { name: user.fullName || user.username, status: user.status, changes: parts, notes };
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const users = await mongoose.connection.db.collection('users')
    .find({}, { projection: { username: 1, fullName: 1, role: 1, department: 1, jobTitle: 1, status: 1, positionId: 1 } })
    .toArray();

  // How many active accounts would compete for each single-holder position.
  const taken = new Map();
  users.forEach((user) => {
    const key = DEFAULT_POSITION_FOR_ROLE[canonicalRole(user.role)];
    if (user.status === 'active' && !user.positionId && key) taken.set(key, (taken.get(key) || 0) + 1);
  });

  const plans = users.map((user) => ({ user, plan: planFor(user, taken) }));
  const changing = plans.filter(({ plan }) => Object.keys(plan.change).length);
  const flagged = plans.filter(({ plan }) => plan.notes.length);

  const count = (field) => changing.filter(({ plan }) => plan.change[field] !== undefined).length;
  console.log(`\n${APPLY ? 'APPLYING' : 'PREVIEW (nothing is written)'} — ${users.length} accounts, ${changing.length} to change`);
  console.log(`  role spelling fixed: ${count('role')}`);
  console.log(`  department set or fixed: ${count('department')}`);
  console.log(`  job title filled: ${count('jobTitle')}`);
  console.log(`  position given: ${count('positionKey')}`);

  console.log('\nChanges:');
  changing.forEach(({ user, plan }) => {
    const row = describe(user, plan);
    console.log(`  - ${row.name} [${row.status}]: ${row.changes.join('; ')}`);
  });
  console.log('\nNeeds a person to decide:');
  flagged.forEach(({ user, plan }) => {
    console.log(`  - ${user.fullName || user.username} [${user.status}, ${user.role}]: ${plan.notes.join('; ')}`);
  });

  if (APPLY) {
    const org = require('../services/organizationService');
    await org.ensureSeeded();
    const Position = require('../models/Position');
    const positionIds = new Map((await Position.find({ key: { $ne: null } }).select('key').lean()).map((p) => [p.key, p._id]));
    const collection = mongoose.connection.db.collection('users');
    for (const { user, plan } of changing) {
      const { positionKey, ...fields } = plan.change;
      if (positionKey) fields.positionId = positionIds.get(positionKey);
      await collection.updateOne({ _id: user._id }, { $set: fields });
    }
    console.log(`\nSaved ${changing.length} accounts.`);
  } else {
    console.log('\nRun again with --apply to save these changes.');
  }
  await mongoose.disconnect();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

