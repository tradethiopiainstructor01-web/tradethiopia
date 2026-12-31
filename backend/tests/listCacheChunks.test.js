const assert = require('node:assert/strict');
const test = require('node:test');
const { createListCache } = require('../utils/listCache');

const ids = Array.from({ length: 1203 }, (_, index) => `id${index}`);
const toDocs = (list) => list.map((_id) => ({ _id }));

test('a big list loads in parts, in order, and repeats only the part that failed', async () => {
  const calls = [];
  let failures = 2;
  const cache = createListCache({
    name: 'Test', retryDelayMs: 1, loadIds: async () => ids,
    loadMany: async (part) => {
      calls.push(part[0]);
      if (part[0] === 'id500' && failures > 0) { failures -= 1; throw new Error('read ECONNRESET'); }
      return toDocs(part);
    },
  });
  assert.deepEqual([...(await cache.get()).keys()], ids);
  assert.deepEqual(calls.sort(), ['id0', 'id1000', 'id500', 'id500', 'id500']);
});

test('a part that keeps failing reports the error and the next request tries again', async () => {
  let broken = true;
  const cache = createListCache({
    name: 'Test', retryDelayMs: 1, loadIds: async () => ids.slice(0, 3),
    loadMany: async (part) => { if (broken) throw new Error('offline'); return toDocs(part); },
  });
  await assert.rejects(cache.get(), /offline/);
  broken = false;
  assert.equal((await cache.get()).size, 3);
});
