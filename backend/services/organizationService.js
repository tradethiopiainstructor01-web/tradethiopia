// Departments, sub-teams and positions, as HR manages them.

const mongoose = require('mongoose');
const Department = require('../models/Department');
const Position = require('../models/Position');
const User = require('../models/user.model');
const {
  WORK_TYPES, LEVELS, ACCESS_ROLES, DEFAULT_DEPARTMENTS, DEFAULT_POSITIONS, keyOf, canonicalDepartment, canonicalRole,
} = require('../constants/organization');

class OrgError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exactName = (name) => new RegExp(`^\\s*${escapeRegex(String(name).trim())}\\s*$`, 'i');
const cleanText = (value) => String(value ?? '').trim();

// Users are linked to a department by its name, so a department's members are
// the users whose department matches it, ignoring case and stray spaces.
const usersIn = (name) => ({ department: exactName(name) });

let seeding = null;

// Creates the starting departments and positions the first time, and never again:
// anything HR renamed, moved or archived stays as HR left it.
const ensureSeeded = () => {
  if (!seeding) {
    seeding = (async () => {
      const departmentIds = {};
      for (const [order, dept] of DEFAULT_DEPARTMENTS.entries()) {
        const doc = await Department.findOneAndUpdate(
          { key: dept.key },
          { $setOnInsert: { ...dept, order, isSystem: true } },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );
        departmentIds[dept.key] = doc._id;
      }
      for (const [order, position] of DEFAULT_POSITIONS.entries()) {
        const { department, ...fields } = position;
        await Position.updateOne(
          { key: position.key },
          { $setOnInsert: { ...fields, department: departmentIds[department], order, isSystem: true } },
          { upsert: true },
        );
      }
    })().catch((error) => {
      seeding = null;
      throw error;
    });
  }
  return seeding;
};

const countBy = async (field, match) => {
  const rows = await User.aggregate([
    { $match: match },
    { $group: { _id: field, active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } }, total: { $sum: 1 } } },
  ]);
  return rows;
};

const getStructure = async () => {
  await ensureSeeded();
  const [departments, positions, byDepartment, byPosition] = await Promise.all([
    Department.find().sort({ order: 1, name: 1 }).lean(),
    Position.find().sort({ order: 1, name: 1 }).lean(),
    countBy({ $toLower: { $trim: { input: { $ifNull: ['$department', ''] } } } }, {}),
    countBy('$positionId', { positionId: { $ne: null } }),
  ]);

  const deptCounts = new Map(byDepartment.map((row) => [row._id, row]));
  const positionCounts = new Map(byPosition.map((row) => [String(row._id), row]));
  const empty = { active: 0, total: 0 };

  return {
    departments: departments.map((dept) => {
      const counts = deptCounts.get(dept.name.trim().toLowerCase()) || empty;
      return { ...dept, members: { active: counts.active, total: counts.total } };
    }),
    positions: positions.map((position) => {
      const counts = positionCounts.get(String(position._id)) || empty;
      return { ...position, holders: { active: counts.active, total: counts.total } };
    }),
    accessRoles: ACCESS_ROLES,
    levels: LEVELS,
    workTypes: WORK_TYPES,
  };
};

const findDepartment = async (id, { activeOnly = true } = {}) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new OrgError(404, 'Department not found');
  const dept = await Department.findById(id);
  if (!dept) throw new OrgError(404, 'Department not found');
  if (activeOnly && dept.status !== 'active') throw new OrgError(400, `${dept.name} is no longer active`);
  return dept;
};

const assertNameFree = async (Model, filter, name, exceptId) => {
  const clash = await Model.findOne({ ...filter, name: exactName(name), _id: { $ne: exceptId } }).lean();
  if (clash) throw new OrgError(409, `"${clash.name}" already exists`);
};

const assertWorkType = (value) => {
  if (value !== undefined && !WORK_TYPES.some((t) => t.value === value)) {
    throw new OrgError(400, 'Unknown work type');
  }
};

// True when candidate is dept itself or sits somewhere below it.
const isInside = async (candidateId, deptId) => {
  let current = candidateId ? await Department.findById(candidateId).select('parent').lean() : null;
  let steps = 0;
  while (current && steps < 50) {
    if (String(current._id) === String(deptId)) return true;
    current = current.parent ? await Department.findById(current.parent).select('parent').lean() : null;
    steps += 1;
  }
  return false;
};

const resolveParent = async (parentId, selfId) => {
  if (!parentId) return null;
  const parent = await findDepartment(parentId);
  if (selfId && await isInside(parent._id, selfId)) {
    throw new OrgError(400, 'A department cannot be placed inside itself or one of its own teams');
  }
  return parent._id;
};

const createDepartment = async (body) => {
  await ensureSeeded();
  const name = cleanText(body.name);
  if (!name) throw new OrgError(400, 'Name is required');
  assertWorkType(body.workType);
  await assertNameFree(Department, {}, name);
  const parent = await resolveParent(body.parent);
  return Department.create({
    name,
    parent,
    workType: body.workType || 'other',
    description: cleanText(body.description),
  });
};

// Rename, move under another department, or change the description and work type.
const updateDepartment = async (id, body) => {
  const dept = await findDepartment(id);
  const oldName = dept.name;

  if (body.name !== undefined) {
    const name = cleanText(body.name);
    if (!name) throw new OrgError(400, 'Name is required');
    await assertNameFree(Department, {}, name, dept._id);
    dept.name = name;
  }
  if (body.parent !== undefined) dept.parent = await resolveParent(body.parent, dept._id);
  if (body.workType !== undefined) {
    assertWorkType(body.workType);
    dept.workType = body.workType;
  }
  if (body.description !== undefined) dept.description = cleanText(body.description);

  await dept.save();
  let moved = 0;
  if (dept.name !== oldName) {
    moved = (await User.updateMany(usersIn(oldName), { $set: { department: dept.name } })).modifiedCount;
  }
  return { department: dept, usersUpdated: moved };
};

// Moves everyone and every position into target, then closes source.
const mergeDepartment = async (sourceId, targetId) => {
  const source = await findDepartment(sourceId);
  const target = await findDepartment(targetId);
  if (String(source._id) === String(target._id)) throw new OrgError(400, 'Choose a different department to merge into');
  if (await isInside(target._id, source._id)) {
    throw new OrgError(400, `${target.name} is inside ${source.name}; move it out first or merge the other way`);
  }

  const targetPositions = await Position.find({ department: target._id, status: 'active' }).lean();
  const sourcePositions = await Position.find({ department: source._id }).lean();
  let positionsMoved = 0;
  for (const position of sourcePositions) {
    const twin = targetPositions.find((p) => keyOf(p.name) === keyOf(position.name));
    if (twin) {
      // Same job already exists in the target: its holders join that one.
      await User.updateMany({ positionId: position._id }, { $set: { positionId: twin._id, jobTitle: twin.name } });
      await Position.updateOne({ _id: position._id }, { status: 'archived' });
    } else {
      await Position.updateOne({ _id: position._id }, { department: target._id });
      positionsMoved += 1;
    }
  }

  const { modifiedCount: usersMoved } = await User.updateMany(usersIn(source.name), { $set: { department: target.name } });
  const { modifiedCount: teamsMoved } = await Department.updateMany({ parent: source._id }, { parent: target._id });

  source.status = 'merged';
  source.mergedInto = target._id;
  source.parent = null;
  await source.save();

  return { source, target, usersMoved, positionsMoved, teamsMoved };
};

const archiveDepartment = async (id) => {
  const dept = await findDepartment(id);
  const [people, teams] = await Promise.all([
    User.countDocuments({ ...usersIn(dept.name), status: 'active' }),
    Department.countDocuments({ parent: dept._id, status: 'active' }),
  ]);
  if (people) throw new OrgError(400, `${dept.name} still has ${people} active ${people === 1 ? 'person' : 'people'}; move or merge them first`);
  if (teams) throw new OrgError(400, `${dept.name} still has ${teams} active ${teams === 1 ? 'team' : 'teams'} inside it`);
  dept.status = 'archived';
  await dept.save();
  await Position.updateMany({ department: dept._id }, { status: 'archived' });
  return dept;
};

const restoreDepartment = async (id) => {
  const dept = await findDepartment(id, { activeOnly: false });
  if (dept.status === 'active') return dept;
  if (dept.parent && (await Department.findById(dept.parent).lean())?.status !== 'active') dept.parent = null;
  dept.status = 'active';
  dept.mergedInto = null;
  await dept.save();
  return dept;
};

const findPosition = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new OrgError(404, 'Position not found');
  const position = await Position.findById(id);
  if (!position) throw new OrgError(404, 'Position not found');
  return position;
};

const assertPositionFields = (body) => {
  if (body.level !== undefined && !LEVELS.some((l) => l.value === body.level)) throw new OrgError(400, 'Unknown level');
  if (body.accessRole !== undefined && !ACCESS_ROLES.some((r) => r.value === body.accessRole)) {
    throw new OrgError(400, 'Unknown access');
  }
};

const activeHolders = (positionId, exceptUserId) => User.countDocuments({
  positionId,
  status: 'active',
  ...(exceptUserId ? { _id: { $ne: exceptUserId } } : {}),
});

const createPosition = async (body) => {
  await ensureSeeded();
  const name = cleanText(body.name);
  if (!name) throw new OrgError(400, 'Name is required');
  if (!body.accessRole) throw new OrgError(400, 'Choose what access this position gets');
  assertPositionFields(body);
  const dept = await findDepartment(body.department);
  await assertNameFree(Position, { department: dept._id, status: 'active' }, name);
  return Position.create({
    name,
    department: dept._id,
    level: body.level || 'officer',
    accessRole: body.accessRole,
    unique: Boolean(body.unique),
    description: cleanText(body.description),
  });
};

// Holders follow every change: their job title, access and department are kept in step.
const updatePosition = async (id, body) => {
  const position = await findPosition(id);
  assertPositionFields(body);

  if (body.name !== undefined) {
    const name = cleanText(body.name);
    if (!name) throw new OrgError(400, 'Name is required');
    position.name = name;
  }
  if (body.department !== undefined) position.department = (await findDepartment(body.department))._id;
  if (body.name !== undefined || body.department !== undefined) {
    await assertNameFree(Position, { department: position.department, status: 'active' }, position.name, position._id);
  }
  if (body.level !== undefined) position.level = body.level;
  if (body.accessRole !== undefined) position.accessRole = body.accessRole;
  if (body.description !== undefined) position.description = cleanText(body.description);
  if (body.unique !== undefined) {
    const holders = await activeHolders(position._id);
    if (body.unique && holders > 1) {
      throw new OrgError(409, `${holders} active people hold ${position.name}; only one may if it is a single-holder position`);
    }
    position.unique = Boolean(body.unique);
  }
  if (body.status !== undefined) {
    if (!['active', 'archived'].includes(body.status)) throw new OrgError(400, 'Unknown status');
    if (body.status === 'archived') {
      const holders = await activeHolders(position._id);
      if (holders) throw new OrgError(400, `${holders} active ${holders === 1 ? 'person holds' : 'people hold'} ${position.name}; give them another position first`);
    }
    position.status = body.status;
  }

  await position.save();
  const dept = await Department.findById(position.department).lean();
  const { modifiedCount } = await User.updateMany(
    { positionId: position._id },
    { $set: { jobTitle: position.name, role: position.accessRole, department: dept?.name || '' } },
  );
  return { position, usersUpdated: modifiedCount };
};

// Turning an account back on must not give a single-holder position a second person.
const assertSingleHolder = async (userId) => {
  const user = await User.findById(userId).select('positionId status');
  if (!user?.positionId || user.status === 'active') return;
  const position = await Position.findById(user.positionId).lean();
  if (!position?.unique) return;
  const holder = await User.findOne({ positionId: position._id, status: 'active', _id: { $ne: userId } }).select('fullName username').lean();
  if (holder) {
    throw new OrgError(409, `${position.name} is already held by ${holder.fullName || holder.username}. Only one person can hold it.`);
  }
};

// The official name of a department HR keeps, matched by name or by an old spelling.
// Text that matches nothing is kept as typed so no record loses information.
const resolveDepartmentName = async (value) => {
  const text = cleanText(value);
  if (!text) return '';
  await ensureSeeded();
  const active = await Department.find({ status: { $ne: 'archived' } }).select('name status mergedInto').lean();
  const byKey = new Map(active.map((dept) => [keyOf(dept.name), dept]));
  let match = byKey.get(keyOf(text)) || byKey.get(keyOf(canonicalDepartment(text)));
  // A merged department's people belong to the department it went into.
  for (let steps = 0; match?.status === 'merged' && match.mergedInto && steps < 10; steps += 1) {
    match = active.find((dept) => String(dept._id) === String(match.mergedInto));
  }
  return match?.name || text;
};

// For user create and update. With a positionId, the position decides role,
// department and job title, so they always agree. Returns the updates to save.
const applyPosition = async (updates, userId) => {
  if (!updates) return updates;
  if (!Object.prototype.hasOwnProperty.call(updates, 'positionId')) {
    const result = { ...updates };
    if (userId && updates.status === 'active') await assertSingleHolder(userId);
    if (updates.department !== undefined) result.department = await resolveDepartmentName(updates.department);
    // Access changed by hand (a team manager does this): the old position no longer fits.
    if (userId && updates.role !== undefined) {
      const current = await User.findById(userId).select('positionId');
      const position = current?.positionId ? await Position.findById(current.positionId).lean() : null;
      if (position && position.accessRole !== canonicalRole(updates.role)) result.positionId = null;
    }
    return result;
  }
  if (!updates.positionId) return { ...updates, positionId: null };

  const position = await findPosition(updates.positionId);
  const dept = await Department.findById(position.department);
  if (position.status !== 'active' || dept?.status !== 'active') {
    // Saving someone who already holds an old position is fine; nobody new may get it.
    const current = userId ? await User.findById(userId).select('positionId') : null;
    if (current && String(current.positionId) === String(position._id)) {
      const { positionId, ...rest } = updates;
      return rest;
    }
    throw new OrgError(400, `${position.name} is no longer in use; choose another position`);
  }

  const willBeActive = updates.status
    ? updates.status === 'active'
    : !userId || (await User.findById(userId).select('status'))?.status === 'active';
  if (position.unique && willBeActive) {
    const holder = await User.findOne({ positionId: position._id, status: 'active', ...(userId ? { _id: { $ne: userId } } : {}) })
      .select('fullName username').lean();
    if (holder) {
      throw new OrgError(409, `${position.name} is already held by ${holder.fullName || holder.username}. Only one person can hold it.`);
    }
  }

  return {
    ...updates,
    positionId: position._id,
    role: position.accessRole,
    department: dept.name,
    jobTitle: position.name,
  };
};

module.exports = {
  OrgError,
  ensureSeeded,
  getStructure,
  createDepartment,
  updateDepartment,
  mergeDepartment,
  archiveDepartment,
  restoreDepartment,
  createPosition,
  updatePosition,
  applyPosition,
  resolveDepartmentName,
};
