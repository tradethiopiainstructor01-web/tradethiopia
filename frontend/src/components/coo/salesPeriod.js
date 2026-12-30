// The period chosen on the COO sales pages. `date` is any day inside it; empty means the one running now.
export const PERIODS = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
  { key: 'all', label: 'All' },
  { key: 'custom', label: 'Custom' },
];
export const FIRST_DAY = '2020-01-01';

const DAY = 86400000;
const toKey = (time) => new Date(time).toISOString().slice(0, 10);
export const today = () => toKey(Date.now() + 3 * 3600000); // Ethiopian time
const addDays = (key, days) => toKey(Date.parse(key) + days * DAY);

// First day of the period holding `key`, or of the one `step` earlier or later.
const firstDay = (period, key, step = 0) => {
  const [year, month] = key.split('-').map(Number);
  if (period === 'week') return addDays(key, step * 7 - ((new Date(key).getUTCDay() + 6) % 7));
  if (period === 'month') return toKey(Date.UTC(year, month - 1 + step, 1));
  if (period === 'year') return toKey(Date.UTC(year + step, 0, 1));
  return addDays(key, step);
};

export const isRunning = ({ period, date }) => !date || firstDay(period, date) === firstDay(period, today());
export const move = ({ period, date }, step) => {
  const next = firstDay(period, date || today(), step);
  return { period, date: next >= firstDay(period, today()) ? '' : next };
};
export const openOn = (period, date) => (isRunning({ period, date }) ? { period, date: '' } : { period, date });

const validDay = (key) => /^20[2-9]\d-\d\d-\d\d$/.test(key || '');
export const customError = ({ from, to }) => {
  if (!validDay(from) || !validDay(to)) return 'Choose both dates.';
  if (from > to) return 'The first date must be before the last date.';
  if (to > today()) return 'The last date cannot be in the future.';
  return '';
};

// Same text for the same choice, and different for a period that has since moved on.
export const choiceKey = ({ period, date, from, to }) => (period === 'custom' ? `custom:${from}:${to}`
  : period === 'all' ? 'all' : `${period}:${firstDay(period, date || today())}`);

const show = (key, options) => new Date(key).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
const long = { day: 'numeric', month: 'short', year: 'numeric' };
export const monthOf = (key) => show(key, { month: 'long', year: 'numeric' });

const spanLabel = (from, to) => {
  if (from === to) return show(from, long);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${+from.slice(8)} – ${show(to, long)}`;
  return `${show(from, from.slice(0, 4) === to.slice(0, 4) ? { day: 'numeric', month: 'short' } : long)} – ${show(to, long)}`;
};

// "December 2026", "21 – 27 Dec 2026"
export const rangeLabel = ({ period, from, to }) => {
  if (period === 'day') return show(from, { weekday: 'short', ...long });
  if (period === 'month') return monthOf(from);
  if (period === 'year') return from.slice(0, 4);
  return period === 'all' ? 'All time' : spanLabel(from, to);
};

export const choiceLabel = (choice) => {
  const { period } = choice;
  if (period === 'custom' || period === 'all') return rangeLabel(choice);
  const from = firstDay(period, choice.date || today());
  return rangeLabel({ period, from, to: addDays(firstDay(period, from, 1), -1) });
};

// What the growth figures are compared with. A running period only compares the part that has passed.
export const compareLabel = ({ period, from, to, current }) => {
  if (period === 'all') return undefined;
  if (period === 'custom') {
    const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
    return days === 1 ? 'the day before' : `the ${days} days before`;
  }
  if (current) return { day: 'yesterday by this time', week: 'the same days last week', month: 'the same days last month', year: 'the same days last year' }[period];
  return { day: 'the day before', week: 'the week before', month: monthOf(firstDay('month', from, -1)), year: String(from.slice(0, 4) - 1) }[period];
};
