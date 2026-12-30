// Badges: which exist, who may give them, and the earned ones counted from real work.
const ITTask = require('../models/ITTask');
const Sprint = require('../models/Sprint');
const ITStandup = require('../models/ITStandup');
const ITGithubIdentity = require('../models/ITGithubIdentity');

const DAY = 86400000;
const TIERS = ['bronze', 'silver', 'gold'];

// Earned automatically. Thresholds are [bronze, silver, gold].
const EARNED_BADGES = [
  { id: 'first-responder', name: 'First Responder', thresholds: [10, 50, 200] },
  { id: 'ship-it', name: 'Ship It', thresholds: [5, 25, 100] },
  { id: 'bug-hunter', name: 'Bug Hunter', thresholds: [5, 20, 75] },
  { id: 'sprint-finisher', name: 'Sprint Finisher', thresholds: [1, 5, 15] },
  { id: 'always-on-time', name: 'Always On Time', thresholds: [10, 30, 100] },
  { id: 'buna-check-in', name: 'Buna Check-in', thresholds: [20, 60, 200] },
];

// Given by hand by the IT Manager, always with a reason.
const AWARDED_BADGES = [
  { id: 'star-of-month', name: 'IT Star of the Month', onePerMonth: true },
  { id: 'guardian', name: 'Guardian' },
  { id: 'mentor', name: 'Mentor' },
  { id: 'innovator', name: 'Innovator' },
];

const STARS_PER_MONTH = 5; // per giver, per person

const { workFinishedAt } = require('./itFinishTime');

const lower = (v) => String(v || '').trim().toLowerCase();
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDone = (t) => t.status === 'done' || ['completed', 'approved'].includes(t.workflowStatus);
const isRequest = (t) => Boolean(t.intakeStatus) || t.category === 'Support Ticket' || t.requestSource === 'it_request_form';
const doneAt = workFinishedAt;

/** Bronze / silver / gold for a count, and how many more for the next tier. */
const tierFor = (count, thresholds) => {
  let tier = null;
  thresholds.forEach((min, i) => { if (count >= min) tier = TIERS[i]; });
  const nextIndex = tier ? TIERS.indexOf(tier) + 1 : 0;
  const nextAt = nextIndex < thresholds.length ? thresholds[nextIndex] : null;
  return { tier, nextTier: nextAt ? TIERS[nextIndex] : null, nextAt };
};

/** Pure counting, so it can be tested without a database. */
const countEarned = ({ tasks = [], sprints = [], standups = 0, githubLogin = '' }) => {
  const done = tasks.filter(isDone);
  const login = lower(githubLogin);

  const firstResponder = done.filter((t) => isRequest(t)
    && (!t.sla?.resolutionDueAt || (doneAt(t) !== null && doneAt(t) <= new Date(t.sla.resolutionDueAt).getTime()))).length;

  const mergedPrs = new Set();
  if (login) {
    tasks.forEach((t) => (t.devLinks || []).forEach((l) => {
      if (l.kind === 'pr' && l.state === 'merged' && lower(l.actor) === login) mergedPrs.add(String(l.url || l.ref));
    }));
  }

  const bugHunter = done.filter((t) => t.issueType === 'bug'
    && (t.approvalStatus === 'approved' || (t.devLinks || []).some((l) => l.kind === 'pr' && l.state === 'merged'))).length;

  const bySprint = new Map();
  tasks.forEach((t) => {
    if (!t.sprint || t.issueType === 'epic') return;
    const key = String(t.sprint);
    if (!bySprint.has(key)) bySprint.set(key, []);
    bySprint.get(key).push(t);
  });
  const sprintFinisher = sprints.filter((s) => {
    const mine = bySprint.get(String(s._id));
    if (s.status !== 'completed' || !mine?.length || !s.endDate) return false;
    const end = new Date(s.endDate).getTime() + DAY;
    return mine.every((t) => isDone(t) && doneAt(t) !== null && doneAt(t) <= end);
  }).length;

  const alwaysOnTime = done.filter((t) => t.endDate && doneAt(t) !== null
    && doneAt(t) <= new Date(t.endDate).getTime() + DAY).length;

  const counts = {
    'first-responder': firstResponder,
    'ship-it': mergedPrs.size,
    'bug-hunter': bugHunter,
    'sprint-finisher': sprintFinisher,
    'always-on-time': alwaysOnTime,
    'buna-check-in': standups,
  };
  return EARNED_BADGES.map((b) => ({ id: b.id, name: b.name, thresholds: b.thresholds, count: counts[b.id] || 0, ...tierFor(counts[b.id] || 0, b.thresholds) }));
};

/** Earned badges for one user, from their tasks, sprints, stand-ups and linked GitHub login. */
const computeEarned = async (user) => {
  const aliases = [user.fullName, user.name, user.username, user.email].filter(Boolean).map(lower);
  const patterns = aliases.map((a) => new RegExp(`^\\s*${escapeRegex(a)}\\s*$`, 'i'));
  const [tasks, identity] = await Promise.all([
    patterns.length
      ? ITTask.find({ $or: [{ assignedTo: { $in: patterns } }, { taskLeader: { $in: patterns } }] })
        .select('status workflowStatus approvalStatus issueType endDate resolvedAt finishedAt submittedAt approvedAt rejectedAt reopenCount sprint intakeStatus category requestSource sla devLinks').lean()
      : [],
    ITGithubIdentity.findOne({ $or: [{ user: user._id }, ...(patterns.length ? [{ name: { $in: patterns } }] : [])] }).select('login').lean(),
  ]);
  const sprintIds = [...new Set(tasks.map((t) => t.sprint).filter(Boolean).map(String))];
  const [sprints, standups] = await Promise.all([
    sprintIds.length ? Sprint.find({ _id: { $in: sprintIds } }).select('status endDate').lean() : [],
    ITStandup.countDocuments({ $or: [{ user: user._id }, ...(patterns.length ? [{ userName: { $in: patterns } }] : [])] }),
  ]);
  return countEarned({ tasks, sprints, standups, githubLogin: identity?.login });
};

module.exports = {
  EARNED_BADGES, AWARDED_BADGES, STARS_PER_MONTH, tierFor, countEarned, computeEarned,
};
