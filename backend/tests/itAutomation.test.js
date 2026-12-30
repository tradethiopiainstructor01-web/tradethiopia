const test = require('node:test');
const assert = require('node:assert/strict');
const ITTask = require('../models/ITTask');
const User = require('../models/user.model');
const { applyEvents, eventsFromWebhook, keysIn, mergedBranch } = require('../services/itAutomation');
const { publicBase } = require('../services/itAutopilot');

const BRANCH = 'ESC-5-update-readme';
const at = (min) => new Date(Date.UTC(2026, 11, 30, 9, min)).toISOString();
const commit = (id, message, min) => ({ id, message, timestamp: at(min), url: '', author: { username: 'abysinya' } });
const push = (ref, commits) => eventsFromWebhook('push', { ref: `refs/heads/${ref}`, commits, repository: { default_branch: 'main' }, sender: { login: 'abysinya' } });
const pull = (action, extra = {}) => eventsFromWebhook('pull_request', { action, repository: { default_branch: 'main' }, pull_request: { number: 7, title: 'Update the readme', head: { ref: BRANCH, sha: 'a2' }, base: { ref: 'main' }, user: { login: 'abysinya' }, created_at: at(20), updated_at: at(20), ...extra } });

const setup = () => {
  const task = { issueKey: 'ESC-5', taskName: 'Update the readme', assignedTo: [], status: 'pending', workflowStatus: 'assigned', approvalStatus: 'draft', devLinks: [], auditLog: [], comments: [], save: async () => {} };
  const project = { _id: 'p', repo: { fullName: 'o/r', defaultBranch: 'main', automation: {} }, markModified() {}, save: async () => {} };
  ITTask.find = () => { const q = Promise.resolve([task]); q.select = () => ({ lean: async () => [task] }); return q; };
  User.find = () => ({ select: () => ({ lean: async () => [] }) });
  return { task, send: (events) => applyEvents(project, events) };
};

test('branch pushed → in progress, pull request → in review, merged → done', async () => {
  const { task, send } = setup();
  await send(push(BRANCH, []));
  assert.equal(task.workflowStatus, 'in_progress');
  await send(push(BRANCH, [commit('a1', 'readme', 10)]));
  await send(pull('opened'));
  assert.deepEqual([task.workflowStatus, task.approvalStatus], ['submitted', 'pending_approval']);
  await send(pull('closed', { merged: true, merged_at: at(30) }));
  assert.deepEqual([task.workflowStatus, task.status, task.approvalStatus], ['completed', 'done', 'approved']);
});

test('a branch merged without a pull request is done too', async () => {
  const merge = setup();
  await merge.send(push(BRANCH, [commit('a1', 'readme', 10)]));
  await merge.send(push('main', [commit('a1', 'readme', 10), commit('m1', `Merge branch '${BRANCH}'`, 15)]));
  assert.equal(merge.task.status, 'done');

  const forward = setup();
  await forward.send(push(BRANCH, [commit('a1', 'one', 10), commit('a2', 'two', 11)]));
  await forward.send(push('main', [commit('a1', 'one', 10)]));
  assert.equal(forward.task.workflowStatus, 'in_progress', 'only part of the branch is on main');
  await forward.send(push('main', [commit('a2', 'two', 11)]));
  assert.equal(forward.task.status, 'done');
});

test('things that must not finish a task', async () => {
  const { task, send } = setup();
  await send(push('main', [commit('x1', 'ESC-5 small fix on main', 10)]));
  assert.equal(task.workflowStatus, 'in_progress');
  await send(push(BRANCH, [commit('x2', `Merge branch 'main' into ${BRANCH}`, 12)]));
  assert.equal(task.workflowStatus, 'in_progress');
  await send(pull('closed', { merged: true, merged_at: at(30), base: { ref: 'dev' } }));
  assert.notEqual(task.status, 'done');
  await send(pull('closed', { merged: false }));
  assert.notEqual(task.status, 'done');
});

test('after a return, new commits on the open pull request ask for review again', async () => {
  const { task, send } = setup();
  await send(pull('opened'));
  Object.assign(task, { workflowStatus: 'rejected', status: 'pending', rejectedAt: new Date(at(25)) });
  await send(pull('opened').map((e) => ({ ...e, id: 'again', fromSync: true })));
  assert.equal(task.workflowStatus, 'rejected', 'old activity does not undo the return');
  await send(pull('synchronize', { updated_at: at(40) }));
  assert.equal(task.workflowStatus, 'submitted');
});

test('keys and addresses are read strictly', () => {
  assert.deepEqual(keysIn('feature/esc-5_readme ESC-51'), ['ESC-5', 'ESC-51']);
  assert.equal(mergedBranch('Merge pull request #3 from trade1234/ESC-5-x'), 'trade1234/ESC-5-x');
  assert.equal(mergedBranch('Revert "ESC-5"'), '');
  assert.equal(publicBase('abc.us-east-1.awsapprunner.com'), 'https://abc.us-east-1.awsapprunner.com');
  assert.equal(publicBase('evil.example.com'), '');
  assert.equal(publicBase('localhost:5000'), '');
});
