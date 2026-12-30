import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCustomerChange, getMissingCustomerFields, getMissingSalesFields, splitPersonName } from './personName.js';

test('typing name parts builds the full name', () => {
  let c = { customerName: '' };
  c = applyCustomerChange(c, 'firstName', 'Haile Mariam ');
  c = applyCustomerChange(c, 'lastName', 'Kebede');
  c = applyCustomerChange(c, 'grandfatherName', 'Alemu');
  assert.equal(c.customerName, 'Haile Mariam Kebede Alemu');
  assert.equal(splitPersonName(c, c.customerName).firstName, 'Haile Mariam');
});

test('a full name changed on its own replaces outdated parts', () => {
  const parts = splitPersonName({ firstName: 'Abebe', lastName: 'Kebede' }, 'Sara Bekele Alemu');
  assert.deepEqual(parts, { firstName: 'Sara', lastName: 'Bekele', grandfatherName: 'Alemu' });
});

test('lists every missing required field', () => {
  assert.deepEqual(getMissingCustomerFields({ firstName: 'A', lastName: ' ', phone: '09' }), ['Last name', 'Grandfather name', 'Gender']);
});

test('sales follow-ups also need a training', () => {
  const customer = { firstName: 'A', lastName: 'B', grandfatherName: 'C', gender: 'Male', phone: '09' };
  assert.deepEqual(getMissingSalesFields(customer), ['Training']);
  assert.deepEqual(getMissingSalesFields({ ...customer, contactTitle: 'Import Export' }), []);
});
