const assert = require('node:assert/strict');
const test = require('node:test');
const SalesCustomer = require('../models/SalesCustomer');
const { resolveNameParts, getMissingFields } = require('../utils/customerIdentity');
const { createCustomer, updateCustomer } = require('../controllers/salesCustomerController');

const user = { _id: '64b000000000000000000001', id: '64b000000000000000000001', role: 'admin' };
const run = async (handler, body) => {
  const res = { code: 200, status(code) { this.code = code; return this; }, json() {} };
  let error;
  await handler({ body, params: { id: 'x' }, user }, res, (err) => { error = err; });
  return { code: res.code, message: error?.message };
};
const updateExisting = async (existing, body) => {
  const original = SalesCustomer.findById;
  const doc = new SalesCustomer({ createdBy: user._id, agentId: user.id, ...existing });
  let saved = false;
  doc.save = async () => { saved = true; throw new Error('stop after save'); };
  SalesCustomer.findById = async () => doc;
  try { return { ...await run(updateCustomer, body), saved, doc }; } finally { SalesCustomer.findById = original; }
};
const complete = { customerName: 'Sara Bekele Alemu', gender: 'Female', phone: '0911', contactTitle: 'Import Export' };

test('name parts follow the full name', () => {
  assert.deepEqual(resolveNameParts({ customerName: 'Sara Bekele Alemu', firstName: 'Abebe' }),
    { firstName: 'Sara', lastName: 'Bekele', grandfatherName: 'Alemu' });
  assert.deepEqual(getMissingFields(complete), []);
  assert.deepEqual(getMissingFields({ customerName: 'Sara' }), ['lastName', 'grandfatherName', 'gender', 'phone', 'contactTitle']);
});

test('the server refuses a new customer with any required detail missing', async () => {
  for (const change of [{ gender: '' }, { phone: ' ' }, { customerName: 'Sara Bekele' }, { contactTitle: '' }, { customerName: '' }]) {
    const result = await run(createCustomer, { ...complete, ...change });
    assert.equal(result.code, 400);
    assert.match(result.message, /Please provide/);
  }
});

test('updates cannot remove a required detail or complete an incomplete customer', async () => {
  assert.equal((await updateExisting(complete, { gender: '' })).code, 400);
  assert.equal((await updateExisting(complete, { phone: '' })).code, 400);
  const completing = await updateExisting({ customerName: 'Sara' }, { followupStatus: 'Completed', paymentScreenshot: 'data:image/png;base64,AA' });
  assert.equal(completing.code, 400);
  assert.match(completing.message, /last name/);
});

test('older incomplete customers still accept unrelated updates', async () => {
  const result = await updateExisting({ customerName: 'Sara' }, { callStatus: 'Called' });
  assert.equal(result.saved, true);
});
