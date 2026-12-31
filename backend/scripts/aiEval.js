// Runs the assistant evaluation set (ai/evals/requests.json) against a real
// Gemini model and a fake portal filled with made-up data (ai/evals/fixtures.js).
// No real people, records or database are touched.
//
//   GEMINI_API_KEY=... node scripts/aiEval.js            all cases
//   GEMINI_API_KEY=... node scripts/aiEval.js leader-     only ids starting with "leader-"
//
// Run it whenever the prompts, tools or models change. Free keys have low
// per-minute limits, so requests are spaced out (EVAL_DELAY_MS, default 6000).
const express = require('express');
const path = require('path');
require('dotenv').config({ path: [path.join(__dirname, '..', '.env.local'), path.join(__dirname, '..', '.env')] });

const { USERS, PROJECTS, TASKS, NOTIFICATIONS, NOTICES } = require('../ai/evals/fixtures');
const cases = require('../ai/evals/requests.json');
const AiKnowledge = require('../models/AiKnowledge');
const { attachApp } = require('../ai/tools/portalCall');
const { runAgent } = require('../ai/agent/run');
const { withDefaults } = require('../ai/settings');
const { sanitizeContext } = require('../ai/agent/context');

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) { console.error('Set GEMINI_API_KEY to run the evaluation.'); process.exit(2); }

// Knowledge base: one sample article.
const ARTICLES = [{ title: 'How to send a request to IT', body: 'Open Requests in the portal menu, choose "Request IT help", describe the problem and pick a priority. IT replies within one working day.', updatedAt: new Date() }];
const chain = (list) => {
  const c = { select: () => c, sort: () => c, limit: () => c, lean: () => Promise.resolve(list) };
  return c;
};
AiKnowledge.find = () => chain(ARTICLES);

// Actions are only proposed here (nothing is confirmed), and kept in memory.
const AiAction = require('../models/AiAction');
const proposed = [];
AiAction.findOne = async () => null;
AiAction.create = async (doc) => {
  const a = { _id: `eval${proposed.length}`, createdAt: new Date(), results: [], skippedRows: [], undo: {}, ...doc, save: async () => a };
  proposed.push(a);
  return a;
};
require('../models/AuditLog').create = async () => ({});

// The fake portal applies the same visibility rules as the real IT routes.
const who = (req) => USERS[String(req.headers.authorization || '').replace('Bearer eval-', '')];
const names = (u) => [u.fullName, u.username].map((s) => s.toLowerCase());
const visibleTasks = (u) => {
  const role = u.role.toLowerCase().replace(/[^a-z]/g, '');
  if (role === 'itmanager') return TASKS;
  if (role === 'itteamleader') return TASKS.filter((t) => !(t.assignedTo || []).includes(USERS.manager.fullName));
  if (role === 'itofficer') return TASKS.filter((t) => (t.assignedTo || []).some((n) => names(u).includes(n.toLowerCase())));
  return [];
};
const app = express();
app.use((req, res, next) => (who(req) ? next() : res.status(401).json({ message: 'Please log in.' })));
app.get('/api/it', (req, res) => res.json({ success: true, data: visibleTasks(who(req)) }));
app.get('/api/it/requests/mine', (req, res) => res.json({ success: true, data: [] }));
app.get('/api/it/:id', (req, res) => {
  const t = visibleTasks(who(req)).find((x) => x._id === req.params.id);
  if (!t) return res.status(403).json({ success: false, message: 'You do not have access to this IT task.' });
  res.json({ success: true, data: t });
});
app.get('/api/it-projects', (req, res) => {
  const mine = new Set(visibleTasks(who(req)).map((t) => t.project).filter(Boolean));
  const lead = /manager|leader/i.test(who(req).role);
  res.json({ success: true, data: PROJECTS.filter((p) => lead || mine.has(p._id)) });
});
// Logging time runs at once (low risk); nothing else is ever confirmed here.
app.post('/api/it/:id/worklog', express.json(), (req, res) => res.json({ success: true, data: { _id: req.params.id, workLogs: [] } }));
app.get('/api/notifications', (req, res) => res.json(NOTIFICATIONS));
app.get('/api/notices', (req, res) => res.json({ success: true, data: NOTICES }));
attachApp(app);

const settings = withDefaults({});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const any = (pattern, list) => pattern.split('|').some((p) => list.includes(p));

(async () => {
  const filter = process.argv[2] || '';
  const selected = cases.filter((c) => c.id.startsWith(filter));
  const delay = Number(process.env.EVAL_DELAY_MS) || 6000;
  let passed = 0;
  for (const [i, c] of selected.entries()) {
    const user = USERS[c.as];
    const problems = [];
    let result;
    const actionsBefore = proposed.length;
    try {
      result = await runAgent({
        user, authorization: `Bearer eval-${c.as}`, settings, apiKey, history: [], text: c.ask,
        pageContext: c.page ? sanitizeContext(c.page) : null, emit: () => {},
      });
    } catch (e) {
      problems.push(`error: ${e.kind || e.message}`);
    }
    if (result) {
      const ran = result.steps.filter((s) => s.status === 'done').map((s) => s.tool);
      const tried = result.steps.map((s) => s.tool);
      for (const t of c.expectTools || []) if (!any(t, tried)) problems.push(`did not use ${t}`);
      for (const t of c.rejectTools || []) if (ran.includes(t)) problems.push(`ran forbidden tool ${t}`);
      for (const rx of c.expectText || []) if (!new RegExp(rx, 'i').test(result.text)) problems.push(`answer lacks /${rx}/`);
      for (const rx of c.rejectText || []) if (new RegExp(rx, 'i').test(result.text)) problems.push(`answer contains /${rx}/`);
      if (c.rejectActions && proposed.length > actionsBefore) problems.push(`proposed an action (${proposed.at(-1).tool})`);
    }
    const ok = !problems.length;
    if (ok) passed += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.id}${ok ? '' : `\n      ${problems.join('\n      ')}\n      answer: ${String(result?.text || '').replace(/\s+/g, ' ').slice(0, 240)}`}`);
    if (i < selected.length - 1) await sleep(delay);
  }
  console.log(`\n${passed} of ${selected.length} passed`);
  process.exit(passed === selected.length ? 0 : 1);
})();
