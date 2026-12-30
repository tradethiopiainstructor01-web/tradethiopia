const Project = require('../models/Project');
const ITTask = require('../models/ITTask');

// Build a short uppercase key from a project name:
// "Trade Ethiopia Portal" -> "TEP", "Website" -> "WEB".
const keyFromName = (name = '') => {
  const words = String(name).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'PRJ';
  if (words.length === 1) return words[0].replace(/[^A-Z]/g, '').slice(0, 3) || 'PRJ';
  return words.map((w) => w[0]).join('').replace(/[^A-Z]/g, '').slice(0, 5) || 'PRJ';
};

const sanitizeKey = (key = '') => String(key).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

const generateUniqueKey = async (nameOrKey, excludeId = null, { explicit = false } = {}) => {
  const base = explicit ? sanitizeKey(nameOrKey) : keyFromName(nameOrKey);
  const root = base || 'PRJ';
  let candidate = root;
  let suffix = 2;
  // eslint-disable-next-line no-await-in-loop
  while (await Project.exists({ key: candidate, ...(excludeId ? { _id: { $ne: excludeId } } : {}) })) {
    candidate = `${root}${suffix}`;
    suffix += 1;
  }
  return candidate;
};

const ensureProjectKey = async (project) => {
  if (project.key) return project.key;
  const key = await generateUniqueKey(project.name, project._id);
  await Project.updateOne({ _id: project._id, $or: [{ key: '' }, { key: { $exists: false } }] }, { $set: { key } });
  const fresh = await Project.findById(project._id).lean();
  return fresh?.key || key;
};

// Atomically reserve the next issue number for a project.
const nextIssueKey = async (projectId) => {
  if (!projectId) return null;
  const project = await Project.findById(projectId).lean();
  if (!project) return null;
  const key = await ensureProjectKey(project);
  const updated = await Project.findByIdAndUpdate(projectId, { $inc: { issueCounter: 1 } }, { new: true }).lean();
  return { issueKey: `${key}-${updated.issueCounter}`, issueNumber: updated.issueCounter };
};

// Give keys to project tasks created before issue keys existed (oldest first).
const backfillIssueKeys = async (project) => {
  const missing = await ITTask.find({
    project: project._id,
    taskKind: { $ne: 'quick' },
    $or: [{ issueKey: '' }, { issueKey: { $exists: false } }, { issueKey: null }],
  }).sort({ createdAt: 1 }).select('_id').lean();
  for (const task of missing) {
    // eslint-disable-next-line no-await-in-loop
    const next = await nextIssueKey(project._id);
    if (!next) break;
    // eslint-disable-next-line no-await-in-loop
    await ITTask.updateOne({ _id: task._id }, { $set: next });
  }
  return missing.length;
};

module.exports = {
  keyFromName,
  sanitizeKey,
  generateUniqueKey,
  ensureProjectKey,
  nextIssueKey,
  backfillIssueKeys,
};
