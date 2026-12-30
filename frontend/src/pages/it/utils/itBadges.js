// How each badge looks and what it means. Which badges exist, the tier
// thresholds and the counts come from the server (/api/it-projects/awards).

export const TIER_RING = { bronze: '#a8662f', silver: '#9aa7b8', gold: '#d4a017' };
export const TIER_LABEL = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };
export const LOCKED = { ring: '#d5dbd8', color: '#b8c0bc' };

const ICON = {
  bolt: 'M66 30 L42 64 L58 64 L52 90 L78 54 L62 54 Z',
  rocket: 'M60 28 C73 38 76 58 69 76 L51 76 C44 58 47 38 60 28 Z M55 50 A5 5 0 1 0 65 50 A5 5 0 1 0 55 50 Z M51 72 L43 88 L55 80 Z M69 72 L77 88 L65 80 Z',
  target: 'M36 60 A24 24 0 1 0 84 60 A24 24 0 1 0 36 60 Z M44 60 A16 16 0 1 0 76 60 A16 16 0 1 0 44 60 Z M50 60 A10 10 0 1 0 70 60 A10 10 0 1 0 50 60 Z M56 60 A4 4 0 1 0 64 60 A4 4 0 1 0 56 60 Z',
  flag: 'M42 30 L48 30 L48 90 L42 90 Z M48 32 L82 32 L73 45 L82 58 L48 58 Z',
  clock: 'M36 60 A24 24 0 1 0 84 60 A24 24 0 1 0 36 60 Z M42 60 A18 18 0 1 0 78 60 A18 18 0 1 0 42 60 Z M57 44 L63 44 L63 58 L73 64 L70 69 L57 61 Z',
  cup: 'M38 46 L74 46 L71 78 C70 84 42 84 41 78 Z M74 52 C88 52 88 72 72 72 L72 66 C80 66 80 58 74 58 Z M44 32 L48 32 L48 40 L44 40 Z M54 28 L58 28 L58 40 L54 40 Z M64 32 L68 32 L68 40 L64 40 Z',
  shield: 'M60 28 L84 37 L84 58 C84 74 73 85 60 92 C47 85 36 74 36 58 L36 37 Z M49 59 L56 66 L72 50 L68 46 L56 58 L53 55 Z',
  people: 'M42 44 A10 10 0 1 0 62 44 A10 10 0 1 0 42 44 Z M34 84 C34 64 70 64 70 84 Z M66 52 A7 7 0 1 0 80 52 A7 7 0 1 0 66 52 Z M64 84 C64 74 66 68 73 68 C82 68 88 74 88 84 Z',
  bulb: 'M42 52 A18 18 0 1 0 78 52 A18 18 0 1 0 42 52 Z M51 72 L69 72 L69 80 L51 80 Z M54 83 L66 83 L66 88 L54 88 Z',
  star: 'M60 30 L67.6 48.6 L87.6 50.2 L72.4 63.2 L77 82.8 L60 72.2 L43 82.8 L47.6 63.2 L32.4 50.2 L52.4 48.6 Z',
};

export const STAR_PATH = 'M60 8 L74.7 41.8 L111.4 45.3 L83.8 69.8 L91.8 105.7 L60 87 L28.2 105.7 L36.2 69.8 L8.6 45.3 L45.3 41.8 Z';

export const BADGE_LOOK = {
  'first-responder': { color: '#b45309', icon: ICON.bolt, meaning: 'Help requests solved within their target time.', unit: 'requests' },
  'ship-it': { color: '#1d4ed8', icon: ICON.rocket, meaning: 'Pull requests merged into main on team projects. Needs a linked GitHub username.', unit: 'merged PRs' },
  'bug-hunter': { color: '#b91c1c', icon: ICON.target, meaning: 'Bugs closed after approval or a merged fix.', unit: 'bugs' },
  'sprint-finisher': { color: '#047857', icon: ICON.flag, meaning: 'Sprints where all of your work was done by the end date.', unit: 'sprints' },
  'always-on-time': { color: '#6d28d9', icon: ICON.clock, meaning: 'Tasks finished on or before their due date.', unit: 'tasks' },
  'buna-check-in': { color: '#7c2d12', icon: ICON.cup, meaning: 'Mornings with a stand-up written.', unit: 'stand-ups' },
  'star-of-month': { color: '#2d6a4f', ribbon: '#1b4332', icon: ICON.star, meaning: 'The one person whose work carried the team this month.' },
  guardian: { color: '#0f766e', ribbon: '#134e4a', icon: ICON.shield, meaning: 'Kept systems, data or accounts safe when it mattered.' },
  mentor: { color: '#be185d', ribbon: '#831843', icon: ICON.people, meaning: 'Taught or unblocked a teammate in a way that stuck.' },
  innovator: { color: '#a16207', ribbon: '#713f12', icon: ICON.bulb, meaning: 'Found a new way that saved time or money for the company.' },
};
