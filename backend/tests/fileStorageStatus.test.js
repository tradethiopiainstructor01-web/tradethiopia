const test = require('node:test');
const assert = require('node:assert/strict');
const { checkFileStorage, readAnswer, resetCache } = require('../services/fileStorageStatus');

test('a blocked file store is reported, a working one is not', async () => {
  assert.deepEqual(readAnswer(402, { type: 'outstanding_invoice' }), { available: false, reason: 'billing' });
  assert.deepEqual(readAnswer(401, { message: 'This project is in readonly mode.' }), { available: false, reason: 'billing' });
  assert.equal(readAnswer(404, { type: 'storage_file_not_found' }).available, true);
  assert.equal(readAnswer(403, { message: 'Project is paused' }).available, false);

  resetCache();
  const blocked = async () => ({ status: 402, json: async () => ({ type: 'outstanding_invoice' }) });
  assert.equal((await checkFileStorage({ fetchImpl: blocked, now: 1000 })).available, false);
  // Kept for a minute, then asked again.
  const fine = async () => ({ status: 404, json: async () => ({}) });
  assert.equal((await checkFileStorage({ fetchImpl: fine, now: 30000 })).available, false);
  assert.equal((await checkFileStorage({ fetchImpl: fine, now: 70000 })).available, true);

  resetCache();
  const offline = async () => { throw new Error('network down'); };
  const unreachable = await checkFileStorage({ fetchImpl: offline, now: 1000 });
  assert.equal(unreachable.available, true);
  assert.equal(unreachable.unchecked, true);
});
