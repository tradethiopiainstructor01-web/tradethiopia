const test = require('node:test');
const assert = require('node:assert/strict');
const { countEarned, tierFor } = require('../services/itBadges');

const day = 86400000;
const t0 = new Date('2026-12-01T08:00:00Z').getTime();
const at = (d) => new Date(t0 + d * day);

test('tiers climb from bronze to gold and say what is next', () => {
  assert.deepEqual(tierFor(0, [5, 25, 100]), { tier: null, nextTier: 'bronze', nextAt: 5 });
  assert.deepEqual(tierFor(30, [5, 25, 100]), { tier: 'silver', nextTier: 'gold', nextAt: 100 });
  assert.deepEqual(tierFor(150, [5, 25, 100]), { tier: 'gold', nextTier: null, nextAt: null });
});

test('earned badges are counted from real work only', () => {
  const sprintA = 's1';
  const tasks = [
    // request solved inside its target, one solved late, one still open
    { status: 'done', intakeStatus: 'accepted', resolvedAt: at(1), sla: { resolutionDueAt: at(2) } },
    { status: 'done', intakeStatus: 'accepted', resolvedAt: at(5), sla: { resolutionDueAt: at(2) } },
    { status: 'pending', intakeStatus: 'accepted' },
    // bug closed through a merged PR by this person, and the same PR linked twice
    { status: 'done', issueType: 'bug', resolvedAt: at(3), endDate: at(4), sprint: sprintA,
      devLinks: [{ kind: 'pr', state: 'merged', actor: 'Abby-Dev', url: 'u/1' }, { kind: 'pr', state: 'merged', actor: 'abby-dev', url: 'u/1' }] },
    // PR by someone else, and one merged elsewhere: not counted for Ship It
    { status: 'done', resolvedAt: at(3), endDate: at(1), sprint: sprintA,
      devLinks: [{ kind: 'pr', state: 'merged', actor: 'other', url: 'u/2' }, { kind: 'pr', state: 'merged_other', actor: 'abby-dev', url: 'u/3' }] },
  ];
  const sprints = [{ _id: sprintA, status: 'completed', endDate: at(3) }, { _id: 's2', status: 'completed', endDate: at(3) }];
  const byId = Object.fromEntries(countEarned({ tasks, sprints, standups: 21, githubLogin: 'abby-dev' }).map((b) => [b.id, b]));
  assert.equal(byId['first-responder'].count, 1);
  assert.equal(byId['ship-it'].count, 1);
  assert.equal(byId['bug-hunter'].count, 1);
  assert.equal(byId['sprint-finisher'].count, 1);
  assert.equal(byId['always-on-time'].count, 1); // the bug was on time; the other task (due day 1, done day 3) was late
  assert.equal(byId['buna-check-in'].tier, 'bronze');
});
