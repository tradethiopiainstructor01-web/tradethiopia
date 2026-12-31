// Builds /portal-guide.json with every website build, so the AI assistant always
// knows what the portal offers — without anyone updating it by hand.
//
// It collects, from the code as it is at build time:
//   - pages: every route in App.jsx and the screen it shows
//   - menus: the items of each sidebar and where they lead
//   - guides: the how-to articles in src/guide/*.md (written with each feature)
//   - changes: recent change notes from git history ("What's new")
// The backend reads this file from the live website and refreshes the assistant's
// knowledge base by itself. The file holds no data and no secrets: only page
// names, menu labels, guides and change notes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const WRAPPERS = /^(ProtectedRoute|[A-Z]\w*Route|[A-Z]\w*Layout|LayoutWrapper|Suspense|React\.Fragment|Fragment)$/;
const NOISE_LABEL = /sidebar|toggle|collapse|expand|^log ?out$|^close|^menu$|^open menu|notifications?$|^search$|switch theme|dark mode|light mode/i;

// Friendly module names for sidebar files (others use their folder name).
const MODULES = [
  [/pages[\\/]it[\\/]/i, 'IT Workspace'],
  [/components[\\/]it[\\/]/i, null], // the old IT menu, no longer routed
  [/components[\\/]customer[\\/]/i, 'Customer Service'],
  [/ENSRA/i, 'ENSRA'],
  [/salesmanager/i, 'Sales manager'],
  [/components[\\/]sales[\\/]/i, 'Sales'],
  [/mobile/i, null], // a phone copy of the sales menu
  [/coo2[\\/]DepartmentSubSidebar/i, null],
  [/coo2/i, 'COO'],
  [/supervisor/i, 'Supervisor'],
  [/components[\\/]Sidebar\.jsx$/i, 'HR'],
];

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['node_modules', 'dist', '.git'].includes(e.name)) walk(p, out); } else out.push(p);
  }
  return out;
};

const routesFrom = (appSource) => {
  const routes = [];
  const rx = /<Route\s+path=["']([^"']+)["']\s+element=\{([\s\S]*?)\}\s*\/>/g;
  let m;
  while ((m = rx.exec(appSource))) {
    const [, p, element] = m;
    if (p === '*' || /<Navigate\b/.test(element)) continue;
    const names = [...element.matchAll(/<([A-Z][\w.]*)/g)].map((x) => x[1]).filter((n) => !WRAPPERS.test(n));
    routes.push({ path: p, screen: names[names.length - 1] || null });
  }
  return routes;
};

// The menu entry a label belongs to: its JSX tag (up to the next tag) or its
// { ... } object, so each label is matched only with its own link.
// Walks back from the label to the start of its JSX tag, skipping { ... }
// expressions (an icon={<Icon />} must not end the search), then forward to
// the tag's end. Falls back to the enclosing { ... } object for menu arrays.
const tagAround = (src, i) => {
  let depth = 0;
  let start = -1;
  for (let j = i; j >= Math.max(0, i - 3000); j -= 1) {
    const c = src[j];
    if (c === '}') depth += 1;
    else if (c === '{') { if (!depth) return null; depth -= 1; }
    else if (!depth && c === '<' && /[A-Za-z]/.test(src[j + 1] || '')) { start = j; break; }
    else if (!depth && c === '>' && src[j - 1] !== '=') return null;
  }
  if (start < 0) return null;
  depth = 0;
  for (let j = start + 1; j < Math.min(src.length, start + 6000); j += 1) {
    const c = src[j];
    if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    else if (!depth && c === '>' && src[j - 1] !== '=') return src.slice(start, j + 1);
  }
  return null;
};

const objectAround = (src, i) => {
  let depth = 0;
  let lb = -1;
  for (let j = i; j >= Math.max(0, i - 1500); j -= 1) {
    if (src[j] === '}') depth += 1;
    else if (src[j] === '{') { if (!depth) { lb = j; break; } depth -= 1; }
  }
  if (lb < 0) return null;
  depth = 0;
  for (let j = lb; j < Math.min(src.length, lb + 3000); j += 1) {
    if (src[j] === '{') depth += 1;
    else if (src[j] === '}') { depth -= 1; if (!depth) return src.slice(lb, j + 1); }
  }
  return null;
};

const firstOf = (text, rx) => { const m = text.match(rx); return m ? m[1] : null; };

const menuFrom = (src) => {
  const items = [];
  const seen = new Set();
  const rx = /(?<![\w-])(?:label|name|title)\s*[=:]\s*\{?\s*["'`]([^"'`{}]{2,60})["'`]/g;
  let m;
  while ((m = rx.exec(src))) {
    const label = m[1].trim();
    if (NOISE_LABEL.test(label) || seen.has(label)) continue;
    const tag = tagAround(src, m.index);
    const entry = tag || objectAround(src, m.index) || '';
    const to = firstOf(entry, /(?<![\w-])(?:to|path|href)\s*[=:]\s*\{?\s*["'`]([^"'`$]+)["'`]/);
    const section = firstOf(entry, /(?:setActive(?:Section|Tab)|onSelectSection|handleTabChange|onNavigate)\(\s*["']([\w-]+)["']/)
      || firstOf(entry, /(?<![\w-])(?:section|tab|key|id)\s*[=:]\s*["']([\w-]+)["']/);
    // A plain { label } entry in a menu array still names a screen; a bare
    // JSX label with no link is usually a heading or tooltip.
    if (!to && !section && (tag || !/^\{\s*(?:label|name|title)\s*:/.test(entry))) continue;
    seen.add(label);
    items.push({ label, to: to || null, section: to ? null : section });
  }
  return items;
};

const frontMatter = (text) => {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: text.trim() };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const v = kv[2].trim();
    meta[kv[1]] = v.startsWith('[') ? v.slice(1, -1).split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean) : v.replace(/^["']|["']$/g, '');
  }
  return { meta, body: text.slice(m[0].length).trim() };
};

const changesFromGit = (cwd) => {
  try {
    const out = execSync('git log --no-merges --since=120.days --pretty=format:%cs%x09%s -n 150', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const seen = new Set();
    const list = [];
    for (const line of out.split('\n')) {
      const [date, subject] = line.split('\t');
      const s = String(subject || '').trim();
      if (!s || seen.has(s) || /^(merge|wip|fixup|squash|revert|bump|chore|update readme|typo)/i.test(s) || s.length < 12) continue;
      seen.add(s);
      list.push({ date, text: s.slice(0, 200) });
    }
    return list.slice(0, 80);
  } catch {
    return []; // no git in this build environment: the rest of the guide still works
  }
};

export const buildPortalGuide = (root) => {
  const src = path.join(root, 'src');
  const appSource = fs.readFileSync(path.join(src, 'App.jsx'), 'utf8');
  const routes = routesFrom(appSource);

  const menus = [];
  for (const file of walk(src).filter((f) => /sidebar[^\\/]*\.jsx$/i.test(f))) {
    const rel = path.relative(src, file);
    const mapped = MODULES.find(([rx]) => rx.test(rel));
    if (mapped && mapped[1] === null) continue;
    const moduleName = mapped ? mapped[1] : path.basename(file, '.jsx').replace(/sidebar/i, '').replace(/([a-z])([A-Z])/g, '$1 $2') || 'Other';
    const items = menuFrom(fs.readFileSync(file, 'utf8'));
    if (items.length) menus.push({ module: moduleName, file: rel.replace(/\\/g, '/'), items });
  }

  const guideDir = path.join(src, 'guide');
  const guides = fs.existsSync(guideDir)
    ? fs.readdirSync(guideDir).filter((f) => f.endsWith('.md')).sort().map((f) => {
      const { meta, body } = frontMatter(fs.readFileSync(path.join(guideDir, f), 'utf8'));
      return {
        key: f.replace(/\.md$/, ''),
        title: meta.title || f.replace(/\.md$/, ''),
        module: meta.module || 'general',
        audience: Array.isArray(meta.audience) ? meta.audience : [],
        tags: Array.isArray(meta.tags) ? meta.tags : [],
        body: body.slice(0, 18000),
      };
    })
    : [];

  const changes = changesFromGit(root);
  const content = { routes, menus, guides, changes };
  const buildId = crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 16);
  return { version: 1, buildId, builtAt: new Date().toISOString(), ...content };
};

export default function portalGuidePlugin() {
  let root = process.cwd();
  return {
    name: 'portal-guide',
    apply: 'build',
    configResolved(config) { root = config.root; },
    generateBundle() {
      try {
        const guide = buildPortalGuide(root);
        this.emitFile({ type: 'asset', fileName: 'portal-guide.json', source: JSON.stringify(guide) });
        console.log(`[portal-guide] ${guide.routes.length} pages, ${guide.menus.length} menus, ${guide.guides.length} guides, ${guide.changes.length} changes`);
      } catch (error) {
        // Never break the website build because of the guide.
        console.warn('[portal-guide] skipped:', error.message);
      }
    },
  };
}
