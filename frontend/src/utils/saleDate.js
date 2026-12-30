// The day a sale happened, as the agent enters it. Days are counted in Ethiopia,
// the same way the server checks them.
const ETHIOPIA_OFFSET = 3 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
export const SALE_DATE_DAYS_BACK = 60;

export const todayInEthiopia = () => new Date(Date.now() + ETHIOPIA_OFFSET).toISOString().slice(0, 10);
export const earliestSaleDate = () => new Date(Date.now() + ETHIOPIA_OFFSET - SALE_DATE_DAYS_BACK * DAY).toISOString().slice(0, 10);

export const saleDateProblem = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return 'Choose the day the sale was made.';
  if (value > todayInEthiopia()) return 'The sale date cannot be in the future.';
  if (value < earliestSaleDate()) return `The sale date can be at most ${SALE_DATE_DAYS_BACK} days ago.`;
  return '';
};

// The server's reason when it refuses a save, instead of "status code 400".
export const serverMessage = (error, fallback) => error?.response?.data?.message || error?.message || fallback;
