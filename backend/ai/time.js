// Dates for the assistant, in Addis Ababa time (UTC+3, no daylight saving).
const ADDIS_OFFSET_MS = 3 * 60 * 60 * 1000;

// YYYY-MM-DD in Addis Ababa.
const addisDay = (date = new Date()) => new Date(date.getTime() + ADDIS_OFFSET_MS).toISOString().slice(0, 10);

const addisLabel = (date) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Addis_Ababa', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
}).format(date);

// Next Addis Ababa midnight: when the portal's own daily allowance resets.
const nextAddisMidnight = (now = new Date()) => {
  const local = new Date(now.getTime() + ADDIS_OFFSET_MS);
  local.setUTCHours(24, 0, 0, 0);
  return new Date(local.getTime() - ADDIS_OFFSET_MS);
};

// Google resets daily Gemini quotas at midnight Pacific time.
const nextPacificMidnight = (now = new Date()) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(now).map((p) => [p.type, p.value]));
  const secondsIntoDay = Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
  return new Date(Math.ceil((now.getTime() + (86400 - secondsIntoDay) * 1000) / 1000) * 1000);
};

module.exports = { addisDay, addisLabel, nextAddisMidnight, nextPacificMidnight };
