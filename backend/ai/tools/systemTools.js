// The portal's own health, from the system logs (IT dashboard → System logs).
// For the IT Manager and admin: "is anything wrong?", "why did saving fail this morning?".
// The report holds counts, error texts and page addresses, never people's names.
const { register } = require('./registry');
const { healthDigest } = require('../../services/systemLogs');

register({
  name: 'system_health',
  module: 'system',
  risk: 'read',
  roles: ['admin', 'itmanager', 'itadmin'],
  description: 'Health report of the Trade Ethiopia portal from its system logs: errors (server errors, crashes, errors on people\'s screens in the website or desktop app), slow requests and failed sign-ins in the last N hours (default 24), compared with the period before, with the most frequent errors and where they happen. Use it when asked whether anything is wrong, about errors, outages, slowness or sign-in problems. Explain the likely cause and what to do in plain words; point to the System logs tab (/it?tab=system-logs) for details.',
  params: { type: 'object', properties: { hours: { type: 'integer', minimum: 1, maximum: 744 } } },
  label: () => 'Checking the system logs',
  handler: async (a) => healthDigest(a.hours || 24),
});
