// AI assistant portal guide: the website's guide becomes knowledge articles,
// re-syncs replace them, removed ones go, the on/off choice stays, and a bad
// or empty guide changes nothing. Runs without a database (models stubbed).
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const AiKnowledge = require('../models/AiKnowledge');
const AiSettings = require('../models/AiSettings');
const portalGuide = require('../ai/portalGuide');

let articles = [];
let settings = {};
AiKnowledge.bulkWrite = async (ops) => {
  for (const { updateOne: { filter, update } } of ops) {
    const found = articles.find((a) => a.autoKey === filter.autoKey);
    if (found) Object.assign(found, update.$set);
    else articles.push({ autoKey: filter.autoKey, ...update.$setOnInsert, ...update.$set });
  }
};
AiKnowledge.deleteMany = async (f) => {
  const before = articles.length;
  articles = articles.filter((a) => !(a.source === f.source && !f.autoKey.$nin.includes(a.autoKey)));
  return { deletedCount: before - articles.length };
};
AiKnowledge.exists = async (f) => articles.some((a) => a.source === f.source);
AiKnowledge.countDocuments = async (f) => articles.filter((a) => a.source === f.source).length;
const one = (v) => ({ select: () => ({ lean: async () => v }) });
AiSettings.findOne = () => one(settings);
AiSettings.updateOne = async (f, u) => { settings = { ...settings, ...u.$set }; };

const guide = (over = {}) => ({
  version: 1,
  buildId: 'b1',
  builtAt: '2026-12-31T10:00:00Z',
  routes: [{ path: '/it', screen: 'ITDashboard' }, { path: '*', screen: 'NotFound' }],
  menus: [
    { module: 'IT Workspace', items: [{ label: 'Projects', section: 'projects' }] },
    { module: 'HR', items: [{ label: 'Attendance', to: '/attendance' }, { label: 'Bad', to: '//evil.example' }] },
  ],
  guides: [{ key: 'it-requests', title: 'Asking IT for help', module: 'IT', tags: ['it'], body: '## Where\nThe Need IT help? card.' }],
  changes: [{ date: '2026-12-30', text: 'Offline work for IT tasks' }, { date: '2026-12-30', text: 'Rotate the API key for mail' }],
  ...over,
});

test('builds articles for guides, menus, pages and changes', () => {
  const list = portalGuide.articlesFrom(guide());
  const keys = list.map((a) => a.autoKey);
  assert.deepEqual(keys, ['guide:it-requests', 'menu:it-workspace', 'menu:hr', 'pages:all', 'changes:recent']);
  const it = list.find((a) => a.autoKey === 'menu:it-workspace');
  assert.match(it.body, /\[\/it\?tab=projects\]\(\/it\?tab=projects\)/);
  const hr = list.find((a) => a.autoKey === 'menu:hr');
  assert.match(hr.body, /\/attendance/);
  assert.doesNotMatch(hr.body, /evil/, 'only same-site links');
  const pages = list.find((a) => a.autoKey === 'pages:all');
  assert.doesNotMatch(pages.body, /- \*/, 'the catch-all route is left out');
  const news = list.find((a) => a.autoKey === 'changes:recent');
  assert.match(news.body, /Offline work/);
  assert.doesNotMatch(news.body, /API key/, 'secret-sounding changes are left out');
});

test('sync adds, updates, removes and keeps the on/off choice', async () => {
  articles = [{ autoKey: 'x', source: 'manual', title: 'Manual' }];
  settings = {};
  let r = await portalGuide.syncPortalGuide({ fetchGuide: async () => guide() });
  assert.equal(r.ok, true);
  assert.equal(r.count, 5);
  assert.equal(settings.guideSync.ok, true);
  assert.equal(settings.guideSync.buildId, 'b1');

  articles.find((a) => a.autoKey === 'menu:hr').enabled = false;
  r = await portalGuide.syncPortalGuide({ fetchGuide: async () => guide() });
  assert.equal(r.unchanged, true, 'the same build is not synced twice');

  r = await portalGuide.syncPortalGuide({ fetchGuide: async () => guide({ buildId: 'b2', guides: [], changes: [] }) });
  assert.equal(r.ok, true);
  assert.equal(r.removed, 2);
  assert.ok(!articles.some((a) => a.autoKey === 'guide:it-requests'));
  assert.equal(articles.find((a) => a.autoKey === 'menu:hr').enabled, false, 'turned-off article stays off');
  assert.ok(articles.some((a) => a.autoKey === 'x'), 'manual articles are never touched');
});

test('a failing or empty guide changes nothing', async () => {
  const before = articles.length;
  let r = await portalGuide.syncPortalGuide({ force: true, fetchGuide: async () => { throw new Error('The portal guide could not be loaded (HTTP 404).'); } });
  assert.equal(r.ok, false);
  assert.match(settings.guideSync.message, /404/);
  r = await portalGuide.syncPortalGuide({ force: true, fetchGuide: async () => ({ version: 1, buildId: 'b3', routes: [] }) });
  assert.equal(r.ok, false);
  assert.equal(articles.length, before);
});

test('readGuide refuses an HTML page and unknown formats', async () => {
  const realFetch = global.fetch;
  try {
    global.fetch = async () => new Response('<!doctype html><html></html>', { status: 200 });
    await assert.rejects(portalGuide.readGuide('https://example.test/portal-guide.json'), /not ready/);
    global.fetch = async () => new Response(JSON.stringify({ version: 9 }), { status: 200 });
    await assert.rejects(portalGuide.readGuide('https://example.test/portal-guide.json'), /unknown format/);
    global.fetch = async () => new Response('nope', { status: 404 });
    await assert.rejects(portalGuide.readGuide('https://example.test/portal-guide.json'), /HTTP 404/);
  } finally {
    global.fetch = realFetch;
  }
});

test('the guide address comes from the site, never plain http', () => {
  const keep = { ...process.env };
  delete process.env.PORTAL_GUIDE_URL;
  process.env.FRONTEND_URL = 'http://localhost:5173';
  assert.equal(portalGuide.guideUrl(), 'https://www.tradeethiopian.com/portal-guide.json');
  process.env.FRONTEND_URL = 'https://portal.example.com/';
  assert.equal(portalGuide.guideUrl(), 'https://portal.example.com/portal-guide.json');
  process.env = keep;
});
