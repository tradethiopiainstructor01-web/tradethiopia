// Stars and badges for IT team members.
//   Seeing:  each person sees their own; the IT Manager sees everyone's; the Team Leader everyone's but the Manager's.
//   Stars:   IT Manager or Team Leader, with a reason, at most 5 per giver per person per month.
//   Badges:  IT Manager only, with a reason; "IT Star of the Month" goes to one person a month.
//   Nobody awards themselves; the Team Leader never awards the Manager.
const mongoose = require('mongoose');
const ITAward = require('../models/ITAward');
const ITTask = require('../models/ITTask');
const User = require('../models/user.model');
const Notification = require('../models/Notification');
const { normalizeRole, isItManagerRole, isItLeaderRole, isItLeadRole } = require('../services/itRoles');
const { AWARDED_BADGES, STARS_PER_MONTH, computeEarned } = require('../services/itBadges');
const { todayStr } = require('../services/itSchedule');

const IT_TEAM_ROLES = ['admin', 'itmanager', 'itadmin', 'it', 'itstaff', 'itteamleader', 'itleader', 'itofficer'];
const isItTeam = (role) => IT_TEAM_ROLES.includes(normalizeRole(role));
const nameOf = (u = {}) => String(u.fullName || u.name || u.username || u.email || '').trim();
const thisMonth = () => todayStr().slice(0, 7);
const fail = (res, code, message) => res.status(code).json({ success: false, message });

const publicAward = (a) => ({
  _id: a._id,
  kind: a.kind,
  badgeId: a.badgeId,
  reason: a.reason,
  task: a.task,
  taskTitle: a.taskTitle,
  month: a.month,
  givenByName: a.givenByName,
  givenByRole: a.givenByRole,
  givenBy: a.givenBy,
  createdAt: a.createdAt,
});

const loadTarget = async (req, res, userId) => {
  if (!req.user) { fail(res, 401, 'Please log in.'); return null; }
  if (!mongoose.isValidObjectId(userId)) { fail(res, 400, 'Unknown person.'); return null; }
  const target = await User.findById(userId).select('fullName name username email role').lean();
  if (!target || !isItTeam(target.role)) { fail(res, 404, 'Awards are for IT team members.'); return null; }
  return target;
};

// GET /api/it-projects/awards/:userId
const getAwards = async (req, res) => {
  try {
    const target = await loadTarget(req, res, req.params.userId);
    if (!target) return;
    const self = String(target._id) === String(req.user._id);
    // Awards are private: each person sees their own; the IT Manager sees everyone's;
    // the Team Leader sees everyone's except the Manager's.
    if (!self && !isItLeadRole(req.user.role)) return fail(res, 403, 'Awards are only visible to the person and their leads.');
    if (!self && !isItManagerRole(req.user.role) && isItManagerRole(target.role)) {
      return fail(res, 403, 'You cannot open this profile.');
    }
    const [awards, earned] = await Promise.all([
      ITAward.find({ user: target._id }).sort({ createdAt: -1 }).limit(300).lean(),
      computeEarned(target),
    ]);
    const month = thisMonth();
    const myStarsThisMonth = awards.filter((a) => a.kind === 'star' && a.month === month && String(a.givenBy) === String(req.user._id)).length;
    const canAward = !self && isItLeadRole(req.user.role) && (isItManagerRole(req.user.role) || !isItManagerRole(target.role));
    res.json({
      success: true,
      data: {
        earned,
        awards: awards.map(publicAward),
        stars: awards.filter((a) => a.kind === 'star').length,
        starsThisMonth: awards.filter((a) => a.kind === 'star' && a.month === month).length,
        canGiveStar: canAward,
        starsLeft: canAward ? Math.max(0, STARS_PER_MONTH - myStarsThisMonth) : 0,
        canGiveBadge: canAward && isItManagerRole(req.user.role),
        canRemoveAny: isItManagerRole(req.user.role),
        badges: AWARDED_BADGES,
      },
    });
  } catch (error) {
    console.error('getAwards error', error);
    fail(res, 500, error.message);
  }
};

// POST /api/it-projects/awards { userId, kind: 'star'|'badge', badgeId?, reason, taskId? }
const giveAward = async (req, res) => {
  try {
    const target = await loadTarget(req, res, req.body?.userId);
    if (!target) return;
    const giver = req.user;
    if (!isItLeadRole(giver.role)) return fail(res, 403, 'Only the IT Manager or Team Leader can give awards.');
    if (String(target._id) === String(giver._id)) return fail(res, 400, 'You cannot give yourself an award.');
    if (!isItManagerRole(giver.role) && isItManagerRole(target.role)) return fail(res, 403, 'The Team Leader cannot give awards to the IT Manager.');

    const kind = req.body?.kind === 'badge' ? 'badge' : 'star';
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 5) return fail(res, 400, 'Write a short reason, so they know what it was for.');
    if (reason.length > 300) return fail(res, 400, 'Keep the reason under 300 characters.');
    const month = thisMonth();

    let badgeId = '';
    if (kind === 'badge') {
      if (!isItManagerRole(giver.role)) return fail(res, 403, 'Only the IT Manager gives badges. The Team Leader gives stars.');
      const badge = AWARDED_BADGES.find((b) => b.id === req.body?.badgeId);
      if (!badge) return fail(res, 400, 'Pick a badge.');
      badgeId = badge.id;
      if (badge.onePerMonth && await ITAward.exists({ kind: 'badge', badgeId, month })) {
        return fail(res, 409, `${badge.name} has already been given this month.`);
      }
    } else {
      const given = await ITAward.countDocuments({ kind: 'star', user: target._id, givenBy: giver._id, month });
      if (given >= STARS_PER_MONTH) return fail(res, 409, `You have given ${nameOf(target)} ${STARS_PER_MONTH} stars this month already.`);
    }

    let task = null;
    if (req.body?.taskId) {
      if (!mongoose.isValidObjectId(req.body.taskId)) return fail(res, 400, 'Unknown task.');
      task = await ITTask.findById(req.body.taskId).select('taskName issueKey').lean();
      if (!task) return fail(res, 404, 'Task not found.');
    }

    const award = await ITAward.create({
      user: target._id,
      userName: nameOf(target),
      kind,
      badgeId,
      reason,
      task: task?._id || null,
      taskTitle: task ? `${task.issueKey ? `${task.issueKey} ` : ''}${task.taskName || ''}`.trim() : '',
      month,
      givenBy: giver._id,
      givenByName: nameOf(giver),
      givenByRole: String(giver.role || ''),
    });

    const label = kind === 'star' ? 'a star' : `the ${AWARDED_BADGES.find((b) => b.id === badgeId).name} badge`;
    await Notification.create({
      user: target._id,
      text: `${nameOf(giver)} gave you ${label}: "${reason}"`,
      type: 'it_award',
      category: 'it',
      link: '/it?tab=profile',
      metadata: { title: kind === 'star' ? 'You got a star' : 'You earned a badge', awardId: award._id },
    }).catch(() => {});

    res.status(201).json({ success: true, data: publicAward(award) });
  } catch (error) {
    console.error('giveAward error', error);
    fail(res, 500, error.message);
  }
};

// DELETE /api/it-projects/awards/item/:awardId: the giver or the IT Manager.
const removeAward = async (req, res) => {
  try {
    if (!req.user) return fail(res, 401, 'Please log in.');
    if (!mongoose.isValidObjectId(req.params.awardId)) return fail(res, 404, 'Award not found.');
    const award = await ITAward.findById(req.params.awardId);
    if (!award) return fail(res, 404, 'Award not found.');
    if (String(award.givenBy) !== String(req.user._id) && !isItManagerRole(req.user.role)) {
      return fail(res, 403, 'Only the person who gave it, or the IT Manager, can remove it.');
    }
    await award.deleteOne();
    res.json({ success: true });
  } catch (error) {
    console.error('removeAward error', error);
    fail(res, 500, error.message);
  }
};

/** Stars and badges given in a month, for the Monthly review. */
const awardsInMonth = async (userId, month) => {
  const list = await ITAward.find({ user: userId, month }).sort({ createdAt: -1 }).lean();
  return {
    stars: list.filter((a) => a.kind === 'star').length,
    badges: list.filter((a) => a.kind === 'badge').map((a) => AWARDED_BADGES.find((b) => b.id === a.badgeId)?.name || a.badgeId),
    list: list.map(publicAward),
  };
};

module.exports = { getAwards, giveAward, removeAward, awardsInMonth };
