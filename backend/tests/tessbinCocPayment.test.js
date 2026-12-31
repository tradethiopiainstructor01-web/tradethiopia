const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const stored = { _id: 'student1', fullName: 'Original student', learningDepartment: 'Coffee Cupping', cocPaymentStatus: 'Unpaid', cocPaymentScreenshot: 'old-receipt', educationFile: 'existing-document' };
  const writes = [];
  const model = {
    findById: () => ({ lean: async () => stored }),
    findByIdAndUpdate: (id, update) => {
      writes.push(update);
      return { select: async () => ({ ...stored, ...update.$set }) };
    },
  };
  const created = [];
  model.findOne = () => ({ sort: () => ({ select: () => ({ lean: async () => null }) }), then: (resolve) => resolve(null) });
  model.exists = async () => null;
  model.create = async (payload) => { created.push(payload); return { _id: 'new-student', ...payload }; };
  const context = { module: { exports: {} }, Buffer, console, require: (name) => {
    if (name === '../models/StudentRegistration') return model;
    if (name === '../models/TrainingFollowup') return { findOne: async () => null, create: async () => ({}) };
    if (name === '../utils/salesActivity') return { logRegistrationSlipChange: () => {} };
    if (name === 'crypto') return require('node:crypto');
    return name === '../utils/listCache' ? { createListCache: () => ({}) } : {};
  } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../controllers/studentRegistrationController.js'), 'utf8'), context);
  const call = async (handler, body, role = 'tessbinadmin') => {
    const result = { status: 200 };
    const response = { status(code) { result.status = code; return this; }, json(data) { result.body = data; } };
    await context.module.exports[handler]({ body, params: { id: stored._id }, user: { _id: 'staff1', role, fullName: 'Tessbin staff', email: 'tessbin@example.com' } }, response);
    return result;
  };
  return { call, writes, stored, created };
}

test('Tessbin cannot edit other student fields, delete, or sync registrations', async () => {
  const { call, writes } = setup();
  for (const role of ['tessbinadmin', 'Tessbin Admin', 'tessbin', 'tessbin_admin']) {
    for (const field of ['fullName', 'classCompleted', 'paymentStatus', 'educationFile']) {
      const result = await call('updateStudentRegistration', { [field]: 'changed', cocPaymentStatus: 'Paid' }, role);
      assert.equal(result.status, 403);
    }
    for (const handler of ['deleteStudentRegistration', 'handleSyncAllFollowupStudents']) {
      assert.equal((await call(handler, {}, role)).status, 403);
    }
  }
  assert.equal(writes.length, 0);
});

test('Tessbin updates only COC payment fields and can remove a receipt', async () => {
  const { call, writes, stored } = setup();
  const result = await call('updateStudentRegistration', { cocPaymentStatus: 'Paid', cocPaymentBank: 'CBE', cocPaymentScreenshot: '' });
  assert.equal(result.status, 200);
  assert.equal(result.body.data.cocPaymentStatus, 'Paid');
  assert.equal(result.body.data.cocPaymentScreenshot, '');
  assert.equal(result.body.data.fullName, stored.fullName);
  assert.equal(result.body.data.educationFile, stored.educationFile);
  assert.deepEqual(Object.keys(writes[0].$set).sort(), ['cocPaymentBank', 'cocPaymentScreenshot', 'cocPaymentStatus', 'updatedBy', 'updatedByEmail'].sort());
});

test('COC endpoint validates values, course eligibility, and access', async () => {
  const { call, writes, stored } = setup();
  for (const body of [{ cocPaymentStatus: 'Invalid' }, { cocPaymentBank: {} }, { cocPaymentScreenshot: 'not an image' }]) {
    assert.equal((await call('updateStudentCocPayment', body)).status, 400);
  }
  assert.equal((await call('updateStudentCocPayment', { cocPaymentStatus: 'Paid' }, 'unrelated-user')).status, 403);
  stored.learningDepartment = 'Barista';
  const baristaResult = await call('updateStudentCocPayment', { cocPaymentStatus: 'Paid' });
  assert.equal(baristaResult.status, 200);
  assert.equal(baristaResult.body.data.cocPaymentStatus, 'Paid');
  assert.equal(writes.length, 1);
});

test('Tessbin can mark COC completion and undo it without changing other fields', async () => {
  const { call, writes } = setup();
  for (const completed of [true, false]) {
    const result = await call('updateStudentCocCompletion', { classCompleted: completed });
    assert.equal(result.status, 200);
    assert.equal(result.body.data.classCompleted, completed);
    assert.equal(result.body.data.classCompletionStatus, completed ? 'Completed' : 'Not Completed');
  }
  for (const update of writes) {
    assert.deepEqual(Object.keys(update.$set).sort(), ['classCompleted', 'classCompletionStatus', 'updatedBy', 'updatedByEmail'].sort());
  }
});

test('completion endpoint rejects invalid values, extra fields, unrelated users and courses', async () => {
  const { call, writes, stored } = setup();
  for (const value of ['true', null, 1, undefined]) {
    assert.equal((await call('updateStudentCocCompletion', { classCompleted: value })).status, 400);
  }
  assert.equal((await call('updateStudentCocCompletion', { classCompleted: true, fullName: 'Changed' })).status, 403);
  assert.equal((await call('updateStudentCocCompletion', { classCompleted: true }, 'unrelated-user')).status, 403);
  stored.learningDepartment = 'Barista';
  const baristaCompletion = await call('updateStudentCocCompletion', { classCompleted: true });
  assert.equal(baristaCompletion.status, 200);
  assert.equal(baristaCompletion.body.data.classCompleted, true);
});

const slip = `data:image/jpeg;base64,${Buffer.from('slip').toString('base64')}`;
const newStudent = {
  firstName: ' Abebe ', lastName: 'Kebede', grandfatherName: 'Alemu', gender: 'Male', phone: '0911223344', email: 'abebe@example.com',
  learningDepartment: 'Barista', cocPaymentBank: 'CBE', cocPaymentScreenshot: slip,
};

test('Tessbin admin registers a COC student and cannot set other fields', async () => {
  for (const role of ['tessbinadmin', 'Tessbin Admin', 'tessbin_admin']) {
    const { call, created } = setup();
    const result = await call('createStudentRegistration', {
      ...newStudent, fullName: 'Other name', cocPaymentStatus: 'Unpaid', studentId: 'MINE', paymentStatus: 'Paid', classCompleted: true, registeredBy: 'Someone else', syncToSalesFollowup: true,
    }, role);
    assert.equal(result.status, 201, result.body.error);
    assert.equal(created.length, 1);
    assert.equal(created[0].fullName, 'Abebe Kebede Alemu');
    assert.equal(created[0].cocPaymentStatus, 'Paid');
    assert.equal(created[0].cocPaymentBank, 'CBE');
    assert.equal(created[0].registeredBy, 'Tessbin staff');
    assert.notEqual(created[0].studentId, 'MINE');
    assert.notEqual(created[0].paymentStatus, 'Paid');
    assert.equal(created[0].classCompleted, false);
  }
});

test('Tessbin admin can add training details and documents, which are validated', async () => {
  const image = `data:image/jpeg;base64,${Buffer.from('image').toString('base64')}`;
  const full = {
    ...newStudent, program: 'Barista', readinessStatus: 'Ready', examDate: '2027-01-15', status: 'Pending', notes: 'n'.repeat(500),
    nationalIdFrontImage: image, nationalIdBackImage: image, passportPhoto: image, cocPaymentScreenshot: image,
    educationFile: '', educationFileName: '', paymentOption: 'Half Payment', paymentBank: 'CBE', fsNumber: 'FS1', paymentScreenshot: image,
  };
  const { call, created } = setup();
  const result = await call('createStudentRegistration', full);
  assert.equal(result.status, 201, result.body.error);
  for (const field of ['program', 'readinessStatus', 'status', 'notes', 'nationalIdFrontImage', 'nationalIdBackImage', 'passportPhoto', 'cocPaymentScreenshot', 'paymentOption', 'paymentBank', 'fsNumber', 'paymentScreenshot']) {
    assert.equal(created[0][field], full[field], field);
  }
  assert.equal(created[0].examDate.toISOString().slice(0, 10), '2027-01-15');
  assert.equal(created[0].paymentStatus, 'Waiting');
  for (const change of [{ passportPhoto: 'x' }, { paymentScreenshot: 'x' }, { educationFile: 'x', educationFileName: 'a.pdf' }, { notes: 'n'.repeat(2001) }]) {
    assert.equal((await call('createStudentRegistration', { ...full, ...change })).status, 400);
  }
  assert.equal(created.length, 1);
});

test('COC registration needs the admin role and complete, valid details', async () => {
  const { call, created } = setup();
  assert.equal((await call('createStudentRegistration', newStudent, 'tessbin')).status, 403);
  for (const field of ['firstName', 'lastName', 'grandfatherName', 'gender', 'phone', 'email', 'learningDepartment', 'cocPaymentBank', 'cocPaymentScreenshot']) {
    assert.equal((await call('createStudentRegistration', { ...newStudent, [field]: '' })).status, 400, field);
  }
  for (const change of [{ phone: '123' }, { email: 'not-an-email' }, { clientLocalId: { $ne: null } }, { cocPaymentScreenshot: 'not an image' }]) {
    assert.equal((await call('createStudentRegistration', { ...newStudent, ...change })).status, 400);
  }
  assert.equal(created.length, 0);
});
