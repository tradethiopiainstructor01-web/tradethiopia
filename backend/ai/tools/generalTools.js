// Read-only tools anyone allowed to use the assistant may call.
const { register } = require('./registry');
const { portalCall } = require('./portalCall');
const AiKnowledge = require('../../models/AiKnowledge');
const { normalizeRole } = require('../access');

const clip = (v, n) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, n));
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const safeLink = (l) => (typeof l === 'string' && l.startsWith('/') && !l.startsWith('//') ? l : undefined);

register({
  name: 'my_notifications',
  module: 'general',
  risk: 'read',
  description: 'The signed-in person\'s portal notifications, newest first. By default only unread ones.',
  params: { type: 'object', properties: { includeRead: { type: 'boolean' }, limit: { type: 'integer', minimum: 1, maximum: 30 } } },
  label: () => 'Reading your notifications',
  handler: async (a, ctx) => {
    const res = await portalCall(ctx, { url: '/api/notifications', query: a.includeRead ? { includeRead: 'true' } : undefined });
    const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
    return {
      unread: list.filter((n) => !n.read).length,
      items: list.slice(0, a.limit || 15).map((n) => ({
        text: clip(n.metadata?.title ? `${n.metadata.title}: ${n.text}` : n.text, 240),
        type: n.category || n.type,
        read: Boolean(n.read),
        at: day(n.createdAt),
        link: safeLink(n.link),
      })),
    };
  },
});

register({
  name: 'company_notices',
  module: 'general',
  risk: 'read',
  description: 'Active company notices from the notice board, pinned first. Optional search words.',
  params: { type: 'object', properties: { search: { type: 'string', maxLength: 80 }, limit: { type: 'integer', minimum: 1, maximum: 20 } } },
  label: () => 'Reading the notice board',
  handler: async (a, ctx) => {
    const res = await portalCall(ctx, { url: '/api/notices', query: a.search ? { search: a.search } : undefined });
    const list = Array.isArray(res?.data) ? res.data : [];
    return {
      count: list.length,
      items: list.slice(0, a.limit || 8).map((n) => ({
        title: clip(n.title, 140),
        summary: clip(n.content, 300),
        by: n.authorName || undefined,
        department: n.department || undefined,
        pinned: Boolean(n.isPinned),
        at: day(n.createdAt),
        seen: Boolean(n.hasViewed),
      })),
    };
  },
});

const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Articles this person may read: enabled, and for everyone or for their role.
const audienceFilter = (user) => ({ enabled: true, $or: [{ audience: { $size: 0 } }, { audience: normalizeRole(user?.role) }] });

register({
  name: 'search_knowledge',
  module: 'general',
  risk: 'read',
  description: 'Search the knowledge base: how-to guides, where every page and menu item is, what is new in the portal (all kept up to date automatically from each portal update), plus articles the IT Manager writes about rules, contacts and the team. Use it for any "how do I", "where is", "what is new" or "what does this do" question before answering, and before saying you do not know.',
  params: { type: 'object', properties: { query: { type: 'string', maxLength: 120 } }, required: ['query'] },
  label: (a) => `Checking the knowledge base for "${clip(a.query, 30)}"`,
  handler: async ({ query }, ctx) => {
    const base = audienceFilter(ctx.user);
    let docs = await AiKnowledge.find({ ...base, $text: { $search: query } }, { score: { $meta: 'textScore' } })
      .sort({ score: { $meta: 'textScore' } }).limit(3).lean().catch(() => []);
    if (!docs.length) {
      const rx = new RegExp(escapeRegex(query.split(/\s+/).filter((w) => w.length > 2)[0] || query), 'i');
      docs = await AiKnowledge.find({ ...base, $and: [{ $or: [{ title: rx }, { body: rx }, { tags: rx }] }] }).limit(3).lean();
    }
    return {
      count: docs.length,
      items: docs.map((d) => ({ title: d.title, text: String(d.body || '').slice(0, 6000), updated: day(d.updatedAt), source: d.source === 'auto' ? 'portal guide' : 'IT Manager' })),
    };
  },
});

module.exports = { audienceFilter };
