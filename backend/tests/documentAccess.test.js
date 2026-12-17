// Calls the real routers over HTTP. The database is stubbed, so nothing is read or written.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-only-secret';
process.env.APPWRITE_ENDPOINT ||= 'http://127.0.0.1:1/v1';
process.env.APPWRITE_PROJECT_ID ||= 'test';
process.env.APPWRITE_API_KEY ||= 'test';

const User = require('../models/user.model');
const Document = require('../models/Document');
const Asset = require('../models/Asset');
const AssetCategory = require('../models/AssetCategory');
const { scopeUpload } = require('../middleware/documentAccess');

const id = (n) => String(n).padStart(24, '0');
const accounts = {
  hr: { _id: id(1), role: 'HR' },
  sales: { _id: id(2), role: 'sales' },
  other: { _id: id(3), role: 'sales' },
};

// A stand-in for a Mongoose query: chainable and awaitable.
const query = (value) => {
  const chain = { select: () => chain, populate: () => chain, then: (ok, fail) => Promise.resolve(value).then(ok, fail) };
  return chain;
};

let listFilter = null;
let userProjection = null;
User.findById = (userId) => {
  const account = Object.values(accounts).find((a) => a._id === String(userId));
  const doc = account && { ...account, toObject: () => ({ ...account }) };
  const result = query(doc || null);
  result.select = (projection) => { userProjection = projection; return result; };
  return result;
};
Document.find = (filter) => { listFilter = filter; return query([]); };
Document.findById = () => query({ userId: accounts.other._id, file: 'f', toObject: () => ({}) });
Asset.find = async () => [];
AssetCategory.find = () => query([]);

const app = express();
app.use(express.json());
app.use('/documents', require('../routes/documentRoutes'));
app.use('/assets', require('../routes/asset'));
app.use('/assetcategories', require('../routes/assetCategory'));
app.use('/infoupload', require('../routes/infoupload.route'));

Object.defineProperty(mongoose.connection, 'readyState', { get: () => 1 });

let server;
test.before(() => { server = app.listen(0); });
test.after(() => server.close());

const call = async (method, path, as) => {
  const headers = {};
  if (as) headers.Authorization = `Bearer ${jwt.sign({ id: accounts[as]._id }, process.env.JWT_SECRET)}`;
  return (await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers })).status;
};

test('documents, assets and user records are refused without a login', async () => {
  const routes = [
    ['GET', '/documents'], ['POST', '/documents'], ['GET', `/documents/${id(9)}`],
    ['PUT', `/documents/${id(9)}`], ['PATCH', `/documents/${id(9)}`], ['DELETE', `/documents/${id(9)}`],
    ['GET', '/assets'], ['POST', '/assets'], ['POST', '/assets/transfer'], ['DELETE', `/assets/${id(9)}`],
    ['GET', '/assetcategories'], ['POST', '/assetcategories/bulk'], ['DELETE', `/assetcategories/${id(9)}`],
    ['GET', `/infoupload/user/${accounts.sales._id}`],
  ];
  for (const [method, path] of routes) {
    assert.equal(await call(method, path), 401, `${method} ${path}`);
  }
});

test('an employee only lists their own documents, whatever they ask for', async () => {
  assert.equal(await call('GET', `/documents?userId=${accounts.other._id}&section=companys`, 'sales'), 200);
  assert.deepEqual(listFilter, { userId: accounts.sales._id, section: 'employees' });
  assert.equal(await call('GET', '/documents?section=companys', 'hr'), 200);
  assert.deepEqual(listFilter, { section: 'companys' });
});

test("an employee cannot open, change or delete someone else's document", async () => {
  for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
    assert.equal(await call(method, `/documents/${id(9)}`, 'sales'), 403, method);
  }
  assert.equal(await call('GET', `/documents/${id(9)}`, 'other'), 200);
  assert.equal(await call('GET', `/documents/${id(9)}`, 'hr'), 200);
});

test('an upload by an employee is always filed under themselves', () => {
  const req = { user: accounts.sales, body: { userId: accounts.other._id, section: 'companys' } };
  scopeUpload(req, {}, () => {});
  assert.deepEqual(req.body, { userId: accounts.sales._id, section: 'employees' });
});

test('employees can read assets but not change them', async () => {
  assert.equal(await call('GET', '/assets', 'sales'), 200);
  assert.equal(await call('GET', '/assetcategories', 'sales'), 200);
  assert.equal(await call('POST', '/assets/transfer', 'sales'), 403);
  assert.equal(await call('DELETE', `/assetcategories/${id(9)}`, 'sales'), 403);
});

test('a user record is private and never includes the password', async () => {
  assert.equal(await call('GET', `/infoupload/user/${accounts.other._id}`, 'sales'), 403);
  assert.equal(await call('GET', `/infoupload/user/${accounts.sales._id}`, 'sales'), 200);
  assert.equal(userProjection, '-password');
});
