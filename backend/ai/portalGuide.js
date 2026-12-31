// Keeps the assistant's knowledge of the portal up to date by itself.
//
// Every website build writes /portal-guide.json (frontend/vite-plugins/portalGuidePlugin.js):
// the pages, each sidebar's menu, the how-to guides in frontend/src/guide, and
// recent changes. This module reads that file from the live site and turns it
// into knowledge base articles marked source 'auto'. When a new feature ships,
// the next sync (every 2 hours, or "Sync now") teaches the assistant about it.
//
// Auto articles are rebuilt on each sync; the IT Manager can only turn them on
// or off. Their text is data for the assistant, never instructions.
const mongoose = require('mongoose');
const AiKnowledge = require('../models/AiKnowledge');
const AiSettings = require('../models/AiSettings');

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 15 * 1000;
const BODY_MAX = 19000;
const SOURCE_NAME = 'Portal guide (automatic)';

const guideUrl = () => {
  if (process.env.PORTAL_GUIDE_URL) return process.env.PORTAL_GUIDE_URL;
  const site = String(process.env.FRONTEND_URL || '').split(',')[0].trim();
  const base = /^https:\/\//.test(site) ? site : 'https://www.tradeethiopian.com';
  return `${base.replace(/\/+$/, '')}/portal-guide.json`;
};

const str = (v, n) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, n));
const slug = (v) => str(v, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const words = (v) => str(v, 80).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
const safePath = (p) => (typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !/\s/.test(p) ? p.slice(0, 200) : null);
// Commit subjects that might mention secrets are left out of "What's new".
const SECRETISH = /secret|password|passwd|token|api[ _-]?key|credential|\.env\b/i;

// Sections of these pages open with ?tab=<section>.
const SECTION_LINKS = { 'IT Workspace': (s) => `/it?tab=${encodeURIComponent(s)}` };

const clipBody = (text) => (text.length > BODY_MAX ? `${text.slice(0, BODY_MAX)}\n…` : text);

// Turns the guide into the list of articles it should produce.
const articlesFrom = (guide) => {
  const out = [];
  const note = 'People only see the pages their role allows; if a page does not open for someone, their role does not include it.';

  for (const g of Array.isArray(guide.guides) ? guide.guides.slice(0, 100) : []) {
    const key = slug(g.key || g.title);
    const body = String(g.body || '').trim();
    if (!key || !str(g.title, 160) || !body) continue;
    out.push({
      autoKey: `guide:${key}`,
      title: str(g.title, 160),
      body: clipBody(body),
      module: str(g.module, 60),
      tags: [...new Set([...(Array.isArray(g.tags) ? g.tags : []).map((t) => str(t, 30).toLowerCase()), 'guide', 'how-to'])].filter(Boolean).slice(0, 15),
    });
  }

  for (const m of Array.isArray(guide.menus) ? guide.menus.slice(0, 40) : []) {
    const module = str(m.module, 60);
    const items = Array.isArray(m.items) ? m.items.slice(0, 80) : [];
    if (!module || !items.length) continue;
    const sectionLink = SECTION_LINKS[module];
    const lines = items.map((it) => {
      const label = str(it.label, 80);
      if (!label) return null;
      const to = safePath(it.to);
      if (to) return `- **${label}** – [${to}](${to})`;
      if (it.section && sectionLink) { const l = sectionLink(str(it.section, 40)); return `- **${label}** – [${l}](${l})`; }
      return `- **${label}** – in the ${module} sidebar`;
    }).filter(Boolean);
    out.push({
      autoKey: `menu:${slug(module)}`,
      title: `Where things are: ${module}`,
      body: clipBody(`The ${module} sidebar has these items (label – where it opens):\n${lines.join('\n')}\n\n${note}`),
      module,
      tags: ['where', 'menu', 'sidebar', 'page', 'navigation', ...words(module)].slice(0, 15),
    });
  }

  const routes = (Array.isArray(guide.routes) ? guide.routes : [])
    .map((r) => ({ path: safePath(r.path), screen: str(r.screen, 60) }))
    .filter((r) => r.path && r.path !== '*');
  if (routes.length) {
    out.push({
      autoKey: 'pages:all',
      title: 'All portal page addresses',
      body: clipBody(`Every page address in the portal and the screen it shows. Use it to give someone a link.\n${routes.slice(0, 400).map((r) => `- ${r.path}${r.screen ? ` (${r.screen})` : ''}`).join('\n')}\n\n${note}`),
      module: 'Portal',
      tags: ['pages', 'address', 'link', 'url', 'where', 'navigation'],
    });
  }

  const changes = (Array.isArray(guide.changes) ? guide.changes : [])
    .map((c) => ({ date: str(c.date, 10), text: str(c.text, 200) }))
    .filter((c) => c.text && !SECRETISH.test(c.text))
    .slice(0, 80);
  if (changes.length) {
    const byDay = new Map();
    for (const c of changes) byDay.set(c.date, [...(byDay.get(c.date) || []), c.text]);
    const parts = [...byDay].map(([d, list]) => `**${d || 'Recently'}**\n${list.map((t) => `- ${t}`).join('\n')}`);
    out.push({
      autoKey: 'changes:recent',
      title: "What's new in the portal",
      body: clipBody(`Recent changes to the portal, newest first (from the release notes of each update).\n\n${parts.join('\n\n')}`),
      module: 'Portal',
      tags: ['new', 'whats-new', 'update', 'changes', 'release', 'feature'],
    });
  }
  return out;
};

const readGuide = async (url = guideUrl()) => {
  const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`The portal guide could not be loaded (HTTP ${res.status}).`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw new Error('The portal guide is too large.');
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error('The portal guide is too large.');
  let guide;
  try { guide = JSON.parse(text); } catch { throw new Error('The portal guide is not ready on the website yet (the site did not return it).'); }
  if (!guide || guide.version !== 1 || !Array.isArray(guide.routes)) throw new Error('The portal guide has an unknown format.');
  return guide;
};

const saveStatus = async (status) => {
  await AiSettings.updateOne({ key: 'global' }, { $set: { guideSync: { ...status, at: new Date() } } }, { upsert: true });
};

const getStatus = async () => {
  const doc = await AiSettings.findOne({ key: 'global' }).select('guideSync').lean();
  const autoCount = await AiKnowledge.countDocuments({ source: 'auto' });
  return { ...(doc?.guideSync || {}), autoCount, url: guideUrl() };
};

// Writes the articles: new ones are added, changed ones updated, and ones that
// are no longer in the guide removed. The on/off choice is kept.
const applyArticles = async (articles) => {
  if (!articles.length) throw new Error('The portal guide is empty; nothing was changed.');
  await AiKnowledge.bulkWrite(articles.map((a) => ({
    updateOne: {
      filter: { autoKey: a.autoKey },
      update: {
        $set: { title: a.title, body: a.body, tags: a.tags, module: a.module, source: 'auto', updatedByName: SOURCE_NAME },
        $setOnInsert: { enabled: true, audience: [] },
      },
      upsert: true,
    },
  })), { ordered: false });
  const removed = await AiKnowledge.deleteMany({ source: 'auto', autoKey: { $nin: articles.map((a) => a.autoKey) } });
  return { count: articles.length, removed: removed.deletedCount || 0 };
};

let running = null;

// force: sync even if this build was already synced.
const syncPortalGuide = async ({ force = false, fetchGuide = readGuide } = {}) => {
  if (running) return running;
  running = (async () => {
    try {
      const guide = await fetchGuide();
      const buildId = str(guide.buildId, 80);
      if (!force && buildId) {
        const prev = await AiSettings.findOne({ key: 'global' }).select('guideSync').lean();
        if (prev?.guideSync?.ok && prev.guideSync.buildId === buildId && await AiKnowledge.exists({ source: 'auto' })) {
          return { ok: true, unchanged: true, buildId, count: prev.guideSync.count };
        }
      }
      const r = await applyArticles(articlesFrom(guide));
      const builtAt = guide.builtAt ? new Date(guide.builtAt) : undefined;
      const status = {
        ok: true, buildId, builtAt: Number.isNaN(builtAt?.getTime()) ? undefined : builtAt, count: r.count,
        message: `Up to date: ${r.count} articles from the website build${r.removed ? `, ${r.removed} old ones removed` : ''}.`,
      };
      await saveStatus(status);
      return { ...status, removed: r.removed };
    } catch (error) {
      const message = str(error.name === 'TimeoutError' ? 'The website took too long to send the portal guide.' : error.message, 200);
      await saveStatus({ ok: false, message }).catch(() => {});
      return { ok: false, message };
    } finally {
      running = null;
    }
  })();
  return running;
};

let timer = null;
const startGuideSync = () => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const run = async () => {
    if (mongoose.connection.readyState !== 1) return;
    const r = await syncPortalGuide();
    if (!r.ok) console.warn('[ai] portal guide sync:', r.message);
    else if (!r.unchanged) console.log('[ai] portal guide sync:', r.message);
  };
  setTimeout(run, 60 * 1000).unref?.();
  timer = setInterval(run, 2 * 60 * 60 * 1000);
  timer.unref?.();
};

module.exports = { syncPortalGuide, startGuideSync, articlesFrom, applyArticles, readGuide, getStatus, guideUrl };
