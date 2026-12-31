// Page awareness. The browser sends ids and labels only; the server decides
// what the page is and loads any record again, as the person, with the
// portal's permission checks. Pages in private modules are not shared with a
// Free key.
const MODULE_ROUTES = [
  ['it', /^\/it(\/|$|\?)/],
  ['hr', /^\/(hr|employee|payroll|my-payroll|leave|attendance|candidate|warnings?|employee-warnings|hrprofile|users?)/i],
  ['finance', /^\/(finance|payments?|costs?|purchase|commission|budget|tax|invoice)/i],
  ['customers', /^\/(customer|sales|salesmanager|cdashboard|followup|b2b|buyers?|sellers?|tradex|enisra|ensra|tessbin|reception|student)/i],
];

const moduleOfRoute = (route) => {
  const r = String(route || '');
  for (const [mod, rx] of MODULE_ROUTES) if (rx.test(r)) return mod;
  return 'general';
};

const RECORD_TYPES = ['it_task', 'it_project'];
const ID = /^[a-f0-9]{24}$/i;
const clip = (v, n) => String(v || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);

// Cleans what the browser sent. Unknown fields are dropped.
const sanitizeContext = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const route = clip(raw.route, 200).split('#')[0];
  if (!route.startsWith('/')) return null;
  const ctx = { route, module: moduleOfRoute(route), pageTitle: clip(raw.pageTitle, 80) || undefined };
  if (raw.record && RECORD_TYPES.includes(raw.record.type) && ID.test(String(raw.record.id || ''))) {
    ctx.record = { type: raw.record.type, id: String(raw.record.id), label: clip(raw.record.label, 80) || undefined };
  }
  if (Array.isArray(raw.selectedIds)) {
    const ids = raw.selectedIds.map(String).filter((id) => ID.test(id)).slice(0, 50);
    if (ids.length) ctx.selectedIds = ids;
  }
  if (raw.filters && typeof raw.filters === 'object') {
    const filters = {};
    for (const [k, v] of Object.entries(raw.filters).slice(0, 10)) {
      if (['string', 'number', 'boolean'].includes(typeof v)) filters[clip(k, 30)] = clip(v, 60);
    }
    if (Object.keys(filters).length) ctx.filters = filters;
  }
  const sel = clip(raw.selectedText, 2000);
  if (sel) ctx.selectedText = sel;
  return ctx;
};

// Whether the page's content may go to the model with the current key.
const contextAllowed = (ctx, settings) => !ctx || settings.keyTier === 'paid' || !settings.blockedOnFree.includes(ctx.module);

module.exports = { moduleOfRoute, sanitizeContext, contextAllowed };
