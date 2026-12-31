const assert = require('node:assert/strict');
const test = require('node:test');
const { buildTeamFinder } = require('../utils/registrarTeams');

const teamOf = buildTeamFinder([
  { _id: 'u1', role: 'salesmanager', email: 'S@example.com', fullName: 'Sara Sales', username: 'sara' },
  { _id: 'u2', role: 'CustomerSuccessManager', email: 'c@example.com', fullName: 'Chaltu Bekele', username: 'same' },
  { _id: 'u3', role: 'tessbinadmin', email: 't@example.com', fullName: 'Tesfaye Alemu' },
  { _id: 'u4', role: 'SocialmediaManager', email: 'm@example.com', fullName: 'Media Person', username: 'same' },
]);

test('the saved account decides, then email, then name', () => {
  assert.equal(teamOf({ createdBy: 'u1', registeredBy: 'Customer Success' }), 'Sales');
  assert.equal(teamOf({ agentId: 'u2' }), 'Customer Service');
  assert.equal(teamOf({ createdBy: 'u3' }), 'TESBINN');
  assert.equal(teamOf({ createdBy: 'u4' }), 'Other');
  assert.equal(teamOf({ createdBy: 'deleted', registeredByEmail: 's@example.com ' }), 'Sales');
  assert.equal(teamOf({ registeredBy: ' chaltu  bekele' }), 'Customer Service');
});

test('general names are recognised and unknown people are Other', () => {
  for (const name of ['Customer Success', 'Unknown CS member', 'Customer Service followup']) assert.equal(teamOf({ registeredBy: name }), 'Customer Service', name);
  for (const name of ['sales1', 'Sales followup team']) assert.equal(teamOf({ registeredBy: name }), 'Sales', name);
  for (const name of ['', 'Abebe', 'same']) assert.equal(teamOf({ registeredBy: name }), 'Other', name);
});
