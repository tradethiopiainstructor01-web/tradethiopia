import test from 'node:test';
import assert from 'node:assert/strict';
import { addisHour, greetingOf, phaseOf } from './skyTime.js';

test('uses Addis Ababa time, also across midnight', () => {
  assert.equal(addisHour(new Date('2026-12-31T05:30:00Z')), 8);
  assert.equal(addisHour(new Date('2026-12-31T22:30:00Z')), 1);
});

test('sky and greeting follow the hour', () => {
  assert.deepEqual([4, 5, 9, 17, 19].map(phaseOf), ['night', 'morning', 'day', 'evening', 'night']);
  assert.deepEqual([5, 12, 17, 2].map((h) => greetingOf(h).en), ['Good morning', 'Good afternoon', 'Good evening', 'Good evening']);
});
