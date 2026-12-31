import assert from 'node:assert/strict';
import test from 'node:test';
import { isRegisteredBy } from './studentRegistrar.js';

const user = { _id: 'A1', email: 'Admin@example.com' };

test('matches the account that registered the student', () => {
  assert.equal(isRegisteredBy({ createdBy: 'a1' }, user), true);
  assert.equal(isRegisteredBy({ createdBy: '', agentId: 'A1' }, user), true);
  assert.equal(isRegisteredBy({ createdBy: 'B2', registeredByEmail: 'admin@example.com' }, user), false);
});

test('uses the email only when no account is saved, and never matches empty values', () => {
  assert.equal(isRegisteredBy({ registeredByEmail: 'admin@example.com ' }, user), true);
  assert.equal(isRegisteredBy({ registeredByEmail: '' }, { _id: 'A1', email: '' }), false);
  assert.equal(isRegisteredBy({}, undefined), false);
});
