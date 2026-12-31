const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const LOCAL_DNS = ['127.0.0.53'];

// Runs connectDB with fake mongoose and dns; `outcomes` are the results of each connect call.
const run = async (outcomes) => {
  let servers = LOCAL_DNS;
  const attempts = [];
  const mongoose = {
    connection: { on: () => {}, readyState: 0 },
    disconnect: async () => {},
    connect: async (uri) => {
      attempts.push({ scheme: uri.split('://')[0], servers });
      const outcome = outcomes.shift();
      if (outcome instanceof Error) throw outcome;
      return { connection: { host: 'db' } };
    },
  };
  const dns = { getServers: () => servers, setServers: (next) => { servers = next; } };
  const quiet = { log() {}, warn() {}, error() {} };
  const context = {
    module: { exports: {} },
    console: quiet,
    process: { env: { MONGO_URI: 'mongodb+srv://user:pass@db.example.net/app', MONGO_ATLAS_SEED_LIST: 'a.example.net:27017' } },
    require: (name) => ({ mongoose, dns }[name] || { init: async () => {} }),
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../config/db.js'), 'utf8'), context);
  const error = await context.module.exports.connectDB().then(() => null, (reason) => reason);
  return { attempts, error, servers };
};

const dnsError = () => Object.assign(new Error('querySrv ETIMEOUT'), { syscall: 'querySrv', code: 'ETIMEOUT' });

test('a slow database never switches the DNS servers', async () => {
  const { attempts, error, servers } = await run([new Error('Server selection timed out'), new Error('Server selection timed out')]);
  assert.match(error.message, /timed out/);
  assert.deepEqual(attempts.map(({ scheme }) => scheme), ['mongodb+srv', 'mongodb']);
  assert.ok(attempts.every((attempt) => attempt.servers === LOCAL_DNS));
  assert.equal(servers, LOCAL_DNS);
});

test('public DNS is tried when the local lookup fails, then local DNS is restored', async () => {
  for (const last of [undefined, dnsError()]) {
    const { attempts, error, servers } = await run([dnsError(), new Error('unreachable'), last]);
    assert.equal(attempts.length, 3);
    assert.equal(attempts[2].servers[0], '8.8.8.8');
    assert.equal(servers, LOCAL_DNS);
    assert.equal(Boolean(error), Boolean(last));
  }
});
