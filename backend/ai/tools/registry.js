// The assistant's tool registry. A module adds tools by calling register();
// the agent core never changes. Every call is checked again here, on the server:
// the role list, the module privacy rule and the input schema. The portal's own
// route then applies its permission checks (see portalCall.js).
const { validate, forModel } = require('./schema');
const { normalizeRole } = require('../access');

const RISKS = ['read', 'low', 'medium', 'high'];
const tools = new Map();

const register = (def) => {
  const required = ['name', 'description', 'module', 'risk', def.risk === 'read' ? 'handler' : 'prepare'];
  for (const k of required) if (!def[k]) throw new Error(`Tool ${def.name || '?'} is missing ${k}`);
  if (!/^[a-z][a-z0-9_]{2,60}$/.test(def.name)) throw new Error(`Bad tool name ${def.name}`);
  if (!RISKS.includes(def.risk)) throw new Error(`Bad risk for ${def.name}`);
  if (tools.has(def.name)) throw new Error(`Tool ${def.name} registered twice`);
  tools.set(def.name, {
    roles: null, // null = anyone who may use the assistant
    params: { type: 'object', properties: {} },
    label: () => def.name,
    ...def,
  });
};

const getTool = (name) => tools.get(name) || null;
const allTools = () => [...tools.values()];

const isAction = (tool) => tool.risk !== 'read';

// Why a person may not use a tool, or null.
const toolBlock = (tool, user, settings) => {
  if (!tool) return 'unknown';
  if (isAction(tool) && (settings.actionsEnabled === false || (settings.disabledTools || []).includes(tool.name))) return 'not_enabled';
  if (tool.roles && !tool.roles.includes(normalizeRole(user?.role))) return 'role';
  if (settings.keyTier !== 'paid' && settings.blockedOnFree.includes(tool.module)) return 'privacy';
  return null;
};

const toolsForUser = (user, settings) => allTools().filter((t) => !toolBlock(t, user, settings));

const declarationsFor = (list) => list.map((t) => ({
  name: t.name,
  description: t.description,
  parametersJsonSchema: forModel(t.params),
}));

const MAX_RESULT_CHARS = 14000;

// Keeps results small for the model; says so when it had to cut.
const shrink = (data) => {
  let text = JSON.stringify(data ?? null);
  if (text.length <= MAX_RESULT_CHARS) return { data, truncated: false };
  if (Array.isArray(data?.items)) {
    const copy = { ...data, items: [...data.items] };
    while (copy.items.length > 1 && JSON.stringify(copy).length > MAX_RESULT_CHARS) copy.items.pop();
    copy.note = `Only the first ${copy.items.length} of ${data.items.length} items are shown. Ask the user to narrow the request.`;
    return { data: copy, truncated: true };
  }
  text = text.slice(0, MAX_RESULT_CHARS);
  return { data: { partial: text, note: 'The result was too long and was cut. Say that not everything was read.' }, truncated: true };
};

const BLOCK_MESSAGES = {
  unknown: 'There is no such tool.',
  not_enabled: 'The IT Manager has switched this kind of action off for the assistant.',
  role: 'Your role does not allow this in the portal.',
  privacy: 'This module is blocked for the current AI key, to keep private data away from a free AI service.',
};

// Runs one tool call. Never throws: returns { ok, data } or { ok: false, error, kind }.
const runTool = async (name, rawArgs, ctx) => {
  const tool = getTool(name);
  const block = toolBlock(tool, ctx.user, ctx.settings);
  if (block) return { ok: false, kind: block === 'role' || block === 'privacy' ? 'permission' : 'invalid', error: BLOCK_MESSAGES[block] };
  const checked = validate(tool.params, rawArgs);
  if (!checked.ok) return { ok: false, kind: 'invalid', error: checked.error };
  // Changes never run here: they become an action that is previewed (and, for
  // medium and high risk, confirmed by the person) first.
  if (isAction(tool)) return require('../actions').propose(tool, checked.value, ctx);
  const timeoutMs = tool.timeoutMs || 20000;
  let timer;
  try {
    const result = await Promise.race([
      tool.handler(checked.value, ctx),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('The tool took too long.'), { kind: 'timeout' })), timeoutMs); }),
    ]);
    return { ok: true, ...shrink(result) };
  } catch (error) {
    return { ok: false, kind: error.kind || 'failed', error: String(error.message || 'The tool failed.').slice(0, 300) };
  } finally {
    clearTimeout(timer);
  }
};

const _reset = () => tools.clear(); // tests only

module.exports = { register, getTool, allTools, toolsForUser, toolBlock, declarationsFor, runTool, isAction, _reset, BLOCK_MESSAGES };
