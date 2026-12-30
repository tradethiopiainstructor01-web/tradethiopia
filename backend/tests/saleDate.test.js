const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-only-secret';

const User = require('../models/user.model');
const SalesCustomer = require('../models/SalesCustomer');
const oversight = require('../services/salesOversightService');

// Wednesday 23 December 2026, 10:00 in Ethiopia.
const now = new Date('2026-12-23T07:00:00Z');
const at = (text) => new Date(`${text}+03:00`);

test('the sale date is a day in Ethiopia, not in the future and at most 60 days ago', () => {
  assert.equal(oversight.readSaleDate('', now).date, now, 'no answer means sold now');
  assert.equal(oversight.readSaleDate('2026-12-23', now).date, now, 'today keeps the exact time');
  assert.equal(oversight.readSaleDate('2026-12-14', now).date.toISOString(), at('2026-12-14T12:00:00').toISOString());
  assert.equal(oversight.readSaleDate('2026-10-24', now).error, undefined);
  assert.match(oversight.readSaleDate('2026-10-23', now).error, /60 days/);
  assert.match(oversight.readSaleDate('2026-12-24', now).error, /future/);
  assert.match(oversight.readSaleDate('2026-02-30', now).error, /valid/);
  assert.match(oversight.readSaleDate('soon', now).error, /valid/);
});

test('a sale counts on its sale date, and entries two working days late are flagged', () => {
  const sale = (id, saleDate, completedAt) => ({ _id: id, agentId: 'a', followupStatus: 'Completed', coursePrice: 100, saleDate, completedAt });
  const records = [
    sale('same', at('2026-12-23T09:00:00'), at('2026-12-23T09:00:00')),
    sale('nextDay', at('2026-12-22T12:00:00'), at('2026-12-23T09:30:00')),
    // Saturday to Monday is one working day: Sunday is not counted.
    sale('weekend', at('2026-12-19T12:00:00'), at('2026-12-21T09:00:00')),
    sale('late', at('2026-12-14T12:00:00'), at('2026-12-23T10:00:00')),
    // Older sales have no sale date, so nobody can say they were late.
    { _id: 'old', agentId: 'a', followupStatus: 'Completed', coursePrice: 100, completedAt: at('2026-12-02T10:00:00') },
  ];
  assert.equal(oversight.completedOn(records[3]).toISOString(), at('2026-12-14T12:00:00').toISOString());

  const week = oversight.periodOptions({ period: 'week' }, now);
  const listed = oversight.listSales(records, 'a', week);
  assert.deepEqual(listed.map((s) => s.id), ['same', 'nextDay'], 'Saturday is last week, and the late sale belongs to the week it was sold');

  const month = oversight.periodOptions({ period: 'month' }, now);
  const lateDays = Object.fromEntries(oversight.listSales(records, 'a', month).map((s) => [s.id, s.lateDays]));
  assert.deepEqual(lateDays, { same: 0, nextDay: 0, weekend: 0, late: 8, old: 0 });
  assert.equal(oversight.summarizeEntry(records, month).get('a').late, 1);
});

test('five or more sales entered within 30 minutes are one batch', () => {
  const entered = (id, time, agentId = 'a') => ({ _id: id, agentId, followupStatus: 'Completed', completedAt: at(`2026-12-23T${time}:00`) });
  const records = [
    ...['10:38', '10:41', '10:42', '10:44', '10:46', '10:48', '10:49', '10:49'].map((time, i) => entered(`b${i}`, time)),
    entered('later', '11:30'),
    // Four quick sales are normal, and another person's sales are separate.
    ...['10:38', '10:39', '10:40', '10:41'].map((time, i) => entered(`o${i}`, time, 'other')),
  ];
  const month = oversight.periodOptions({ period: 'month' }, now);
  const entry = oversight.summarizeEntry(records, month);
  assert.equal(entry.get('a').batched, 8);
  assert.deepEqual(entry.get('a').batches.map(({ count, minutes }) => ({ count, minutes })), [{ count: 8, minutes: 11 }]);
  assert.equal(entry.get('other').batched, 0);
  const listed = oversight.listSales(records, 'a', month);
  assert.equal(listed.find((s) => s.id === 'later').batch, null);
  assert.equal(listed.find((s) => s.id === 'b0').batch.count, 8);
});

test('the sale date is saved when a sale is completed, and checked', async (t) => {
  const agent = { _id: '2'.repeat(24), id: '2'.repeat(24), role: 'sales', username: 'hana' };
  t.mock.method(User, 'findById', () => ({ select: async () => agent, then: (ok) => ok(agent) }));
  // Every sales customer needs a full name, gender, phone and training.
  const details = { gender: 'Male', phone: '0911000000', contactTitle: 'Import Export' };
  const record = new SalesCustomer({ ...details, customerName: 'Abebe Kebede Alemu', createdBy: agent._id, agentId: agent._id, followupStatus: 'Pending' });
  t.mock.method(SalesCustomer, 'findById', async () => record);
  // The student registration copy is not part of this test; skip its database lookups.
  t.mock.method(require('../services/salesRegistrationMatch'), 'findSalesRegistration', async () => { throw new Error('not in this test'); });
  // Side jobs (reminders, the activity log) have no database here: answer them at once instead of waiting.
  t.mock.method(require('../models/Notification'), 'insertMany', async () => []);
  const saved = [];
  t.mock.method(SalesCustomer.prototype, 'save', async function save() { saved.push(this); return this; });

  const app = express();
  app.use(express.json());
  app.use('/sales-customers', require('../routes/salesCustomerRoutes'));
  const server = app.listen(0);
  const call = async (method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/sales-customers${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ id: agent._id }, process.env.JWT_SECRET)}` },
      body: JSON.stringify(body),
    });
    return res.status;
  };
  // A completed sale needs a payment slip; the slip is a stand-in image.
  const daysAgo = (days) => new Date(Date.now() + 3 * 3600000 - days * 86400000).toISOString().slice(0, 10);

  try {
    assert.equal(await call('PUT', `/${'3'.repeat(24)}`, { followupStatus: 'Completed', saleDate: daysAgo(-2) }), 400);
    assert.equal(saved.length, 0, 'a sale with a future date is not saved');

    assert.equal(await call('PUT', `/${'3'.repeat(24)}`, { followupStatus: 'Completed', saleDate: daysAgo(3), paymentScreenshot: 'data:image/png;base64,AAAA' }), 200);
    assert.equal(oversight.localDay(record.saleDate), daysAgo(3));
    assert.ok(Date.now() - record.completedAt < 60000, 'the entry time is kept');
    const { field, from, to } = record.activities.at(-1).changes.find((c) => c.field === 'saleDate');
    assert.deepEqual({ field, from, to }, { field: 'saleDate', from: '', to: daysAgo(3) });

    // A later edit sends the record back whole; its old date must not move the sale.
    const first = record.saleDate;
    assert.equal(await call('PUT', `/${'3'.repeat(24)}`, { followupStatus: 'Completed', note: 'Paid', saleDate: daysAgo(1) }), 200);
    assert.equal(record.saleDate, first);

    assert.equal(await call('POST', '', { ...details, customerName: 'Sara Bekele Alemu', followupStatus: 'Completed', saleDate: daysAgo(1), paymentScreenshot: 'data:image/png;base64,AAAA' }), 201);
    assert.equal(oversight.localDay(saved.at(-1).saleDate), daysAgo(1));
    assert.equal(await call('POST', '', { ...details, customerName: 'Kebede Alemu Bekele', followupStatus: 'Pending', saleDate: daysAgo(1) }), 201);
    assert.equal(saved.at(-1).saleDate, undefined, 'only completed sales have a sale date');
  } finally {
    server.close();
  }
});
