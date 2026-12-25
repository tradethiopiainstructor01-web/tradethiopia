// The server decides who may write a report; this list only decides who sees the menu link.
const LEADER_ROLES = ['salesmanager', 'customersuccessmanager', 'finance', 'supervisor', 'hr', 'itmanager', 'itadmin', 'itteamleader', 'itleader',
  'socialmediamanager', 'tradextv', 'tetv', 'enisra', 'tessbinadmin'];

export const REPORT_PATH = '/department-report';
export const isReportLeader = (user) => LEADER_ROLES.includes(String(user?.role || '').toLowerCase().replace(/[^a-z0-9]/g, ''));

export const REPORT_FIELDS = [
  { key: 'summary', label: 'Summary of the month', hint: 'The main result in a few sentences.', required: true },
  { key: 'achievements', label: 'What went well', hint: 'Results, finished work, good news.' },
  { key: 'challenges', label: 'Problems', hint: 'What slowed the team down.' },
  { key: 'plans', label: 'Plan for next month', hint: 'The most important things to do next.' },
  { key: 'support', label: 'Help needed from the COO', hint: 'Decisions, budget, people or tools. Leave empty if none.' },
];

export const monthName = (key) => new Date(`${key}-01`).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// This month and the eleven before it, in Ethiopian time.
export const recentMonths = () => {
  const now = new Date(Date.now() + 3 * 3600000);
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
};

export const shortDate = (value) => new Date(value).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
