const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only';

// The notes board was readable and changeable by anyone; now only signed-in staff.
const express = require('express');
const router = require('../routes/noteRoutes');

test('notes need a login, for reading and for changing', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/notes', router);
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/notes`;
    for (const [method, path] of [['GET', '/'], ['POST', '/'], ['PUT', '/64f1a2b3c4d5e6f708192a3b'], ['DELETE', '/64f1a2b3c4d5e6f708192a3b']]) {
      const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });
      assert.equal(res.status, 401, `${method} ${path}`);
    }
  } finally {
    server.close();
  }
});
