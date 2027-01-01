import test from 'node:test';
import assert from 'node:assert/strict';
import { offlineRule, outcome, rebase, sendable, newItem, isNetworkFailure, apiPath } from './rules.mjs';

const ID = '64f1a2b3c4d5e6f708192a3b';

test('only a person\'s own task work may wait offline', () => {
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, { description: 'x' }).kind, 'update');
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, { subtasks: [], labels: ['a'] }).ok, true);
  assert.equal(offlineRule('POST', `/api/it/${ID}/workflow`, { workflowStatus: 'in_progress' }).kind, 'workflow');
  assert.equal(offlineRule('POST', `/api/it/${ID}/comments`, { body: 'hi' }).kind, 'comment');
  assert.equal(offlineRule('POST', `/api/it/${ID}/worklog`, { hours: 2 }).kind, 'worklog');

  // These change what other people get, so they need the internet.
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, { assignedTo: ['Sara'] }).ok, false);
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, { description: 'x', priority: 'high' }).ok, false);
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, {}).ok, false);
  assert.equal(offlineRule('POST', `/api/it/${ID}/delegate`, { to: 'Sara' }).ok, false);
  assert.equal(offlineRule('POST', `/api/it/${ID}/approve`, {}).ok, false);
  assert.equal(offlineRule('DELETE', `/api/it/${ID}`).ok, false);
  assert.equal(offlineRule('POST', '/api/payroll/run', {}).ok, false);
  assert.equal(offlineRule('PUT', '/api/it/not-an-id', { description: 'x' }).ok, false);
});

test('the server\'s answer decides what happens to a queued change', () => {
  assert.equal(outcome(200, {}), 'done');
  assert.equal(outcome(201, {}), 'done');
  assert.equal(outcome(409, { conflict: true }), 'conflict');
  assert.equal(outcome(409, { inProgress: true }), 'retry');
  assert.equal(outcome(503, {}), 'retry');
  assert.equal(outcome(401, {}), 'login');
  assert.equal(outcome(403, { message: 'not yours any more' }), 'rejected');
  assert.equal(outcome(404, {}), 'rejected');
  assert.equal(isNetworkFailure({ message: 'Network Error' }), true);
  assert.equal(isNetworkFailure({ response: { status: 500 } }), false);
});

test('changes go oldest first, only the signed-in person\'s, never ones waiting for a decision', () => {
  const rule = offlineRule('POST', `/api/it/${ID}/comments`, {});
  const a = newItem({ method: 'post', path: 'a', userId: 'abel', rule, now: 2 });
  const b = newItem({ method: 'post', path: 'b', userId: 'abel', rule, now: 1 });
  const c = newItem({ method: 'post', path: 'c', userId: 'sara', rule, now: 0 });
  const d = { ...newItem({ method: 'post', path: 'd', userId: 'abel', rule, now: 0 }), state: 'conflict' };
  assert.deepEqual(sendable([a, b, c, d], 'abel').map((i) => i.path), ['b', 'a']);
  assert.equal(a.method, 'POST');
  assert.notEqual(a.id, b.id);
});

test('after a save, later changes to the same task build on it (no false conflict)', () => {
  const update = offlineRule('PUT', `/api/it/${ID}`, { description: 'x' });
  const comment = offlineRule('POST', `/api/it/${ID}/comments`, {});
  const later = newItem({ method: 'put', path: 'p', userId: 'abel', rule: update, base: 'T0' });
  const other = newItem({ method: 'put', path: 'p', userId: 'abel', rule: { ...update, taskId: 'other', recordId: 'other' }, base: 'T0' });
  const note = newItem({ method: 'post', path: 'c', userId: 'abel', rule: comment });
  const next = rebase([later, other, note], ID, 'T1');
  assert.equal(next[0].base, 'T1');
  assert.equal(next[1].base, 'T0', 'another task keeps its own base');
  assert.equal(next[2].base, null, 'comments are not conflict-checked');
});

test('Customer Service may add to a follow-up\'s history offline', () => {
  assert.equal(offlineRule('POST', `/api/followups/${ID}/notes`, { text: 'Called, will pay Monday' }).kind, 'followupNote');
  assert.equal(offlineRule('POST', `/api/followups/${ID}/communications`, { channel: 'Phone call', note: '' }).kind, 'followupLog');
  assert.equal(offlineRule('PATCH', `/api/followups/${ID}/attempts`, { type: 'call' }).kind, 'followupAttempt');
  assert.equal(offlineRule('PATCH', `/api/followups/${ID}/lastCalled`).kind, 'followupCalled');
  const note = offlineRule('POST', `/api/followups/${ID}/notes`, { text: 'x' });
  assert.equal(note.resource, 'followup');
  assert.equal(note.recordId, ID);
  assert.equal(note.conflictChecked, false);

  assert.equal(offlineRule('POST', `/api/followups/${ID}/notes`, { text: '  ' }).ok, false);
  assert.equal(offlineRule('PATCH', `/api/followups/${ID}/attempts`, { type: 'visit' }).ok, false);
  // Changing what others work on, or orders and stock, needs the internet.
  assert.equal(offlineRule('PATCH', `/api/followups/${ID}/priority`, { priority: 'High' }).ok, false);
  assert.equal(offlineRule('POST', `/api/followups/${ID}/process-order`, { items: [1] }).ok, false);
  assert.equal(offlineRule('DELETE', `/api/followups/${ID}`).ok, false);
});

test('Sales may change a customer offline, but not complete a sale or upload documents', () => {
  const edit = offlineRule('PUT', `/api/sales-customers/${ID}`, { callStatus: 'Called', followupStatus: 'Prospect', note: 'x' });
  assert.equal(edit.kind, 'salesUpdate');
  assert.equal(edit.conflictChecked, true);
  assert.equal(offlineRule('PUT', `/api/salescustomers/${ID}`, { note: 'x' }).ok, true);
  assert.equal(offlineRule('PUT', `/api/sales-customers/${ID}`, { note: 'x', passportPhoto: '__stored_document__' }).ok, true);

  assert.equal(offlineRule('PUT', `/api/sales-customers/${ID}`, { followupStatus: 'Completed' }).ok, false);
  assert.equal(offlineRule('PUT', `/api/sales-customers/${ID}`, { note: 'x', saleDate: '2026-12-31' }).ok, false);
  assert.equal(offlineRule('PUT', `/api/sales-customers/${ID}`, { paymentScreenshot: 'data:image/png;base64,AAA' }).ok, false);
  assert.equal(offlineRule('PUT', `/api/salescustomers/${ID}/assign`, { agentId: ID }).ok, false);
  assert.equal(offlineRule('POST', '/api/sales-customers', { customerName: 'New' }).ok, false);
});

test('requests made with the shared client map to API paths', () => {
  assert.equal(apiPath(`/followups/${ID}/notes`), `/api/followups/${ID}/notes`);
  assert.equal(apiPath(`/api/it/${ID}`), `/api/it/${ID}`);
  assert.equal(apiPath(`https://x.example.com/api/it/${ID}`), `/api/it/${ID}`);
});

test('a saved change moves the base of later changes to the same record only', () => {
  const later = [
    { recordId: 'a', state: 'pending', conflictChecked: true, base: 'old' },
    { recordId: 'b', state: 'pending', conflictChecked: true, base: 'old' },
    { taskId: 'a', state: 'pending', conflictChecked: true, base: 'old' }, // queued by an older version
  ];
  assert.deepEqual(rebase(later, 'a', 'new').map((i) => i.base), ['new', 'old', 'new']);
});

test('Reception may register a walk-in offline', () => {
  const lead = offlineRule('POST', '/api/sales-customers', { customerName: 'Abebe', phone: '0911', source: 'Reception' });
  assert.equal(lead.kind, 'receptionLead');
  assert.equal(lead.recordId, null);
  assert.equal(lead.conflictChecked, false);
  // Only Reception's walk-in form; agents' new customers and assignments need the internet.
  assert.equal(offlineRule('POST', '/api/sales-customers', { customerName: 'Abebe' }).ok, false);
  assert.equal(offlineRule('PUT', `/api/sales-customers/${ID}`, { agentId: ID, followupStatus: 'Completed' }).ok, false);
});

test('HR: own requests and recruitment offline, never a password, never hiring', () => {
  const request = { category: 'leave', subcategory: 'annual', formData: JSON.stringify({ startDate: '2027-01-05' }) };
  assert.equal(offlineRule('POST', '/api/employee-requests', request).kind, 'employeeRequest');
  assert.equal(offlineRule('POST', '/api/employee-requests', { ...request, formData: JSON.stringify({ laptopPassword: 'secret' }) }).ok, false);
  assert.equal(offlineRule('POST', '/api/employee-requests', { ...request, formData: '{not json' }).ok, false);
  assert.equal(offlineRule('PATCH', `/api/employee-requests/${ID}/hr-decision`, { decision: 'approved' }).ok, false);

  assert.equal(offlineRule('POST', '/api/candidate-pool', { fullName: 'Sara', department: 'IT' }).kind, 'candidateAdd');
  const edit = offlineRule('PUT', `/api/candidate-pool/${ID}`, { fullName: 'Sara', currentStage: 'Interview' });
  assert.equal(edit.kind, 'candidateUpdate');
  assert.equal(edit.conflictChecked, true);
  assert.equal(offlineRule('PUT', `/api/candidate-pool/${ID}`, { hiredStatus: 'rejected' }).ok, true);
  assert.equal(offlineRule('PUT', `/api/candidate-pool/${ID}`, { hiredStatus: 'hired' }).ok, false);
  assert.equal(offlineRule('DELETE', `/api/candidate-pool/${ID}`).ok, false);
  assert.equal(offlineRule('POST', '/api/candidate-pool/import', { records: [] }).ok, false);
});

test('Finance: new drafts offline; approving, posting and paying need the internet', () => {
  for (const resource of ['invoices', 'bills', 'expenses', 'journalEntries', 'payments', 'customers', 'vendors']) {
    assert.equal(offlineRule('POST', `/api/finance-erp/${resource}`, { amount: 10 }).kind, 'financeDraft', resource);
  }
  assert.equal(offlineRule('POST', '/api/finance-erp/invoices', { status: 'draft' }).ok, true);
  assert.equal(offlineRule('POST', '/api/finance-erp/invoices', { status: 'posted' }).ok, false);
  assert.equal(offlineRule('POST', '/api/finance-erp/accounts', { code: '1000' }).ok, false);
  assert.equal(offlineRule('POST', '/api/finance-erp/workflow/sales-order', { items: [] }).ok, false);
  assert.equal(offlineRule('POST', `/api/finance-erp/invoices/${ID}/post`, {}).ok, false);
  assert.equal(offlineRule('POST', `/api/finance-erp/bills/${ID}/pay`, { amount: 5 }).ok, false);
  assert.equal(offlineRule('PUT', `/api/finance-erp/invoices/${ID}`, { amount: 5 }).ok, false);
});

test('Social Media: the KPI report for a period, checked against a colleague\'s', () => {
  const report = offlineRule('POST', '/api/social-kpi-reports', { periodType: 'weekly', periodKey: '2027-W01', metrics: [] });
  assert.equal(report.kind, 'socialKpi');
  assert.equal(report.conflictChecked, true);
  assert.equal(report.recordId, 'weekly:2027-W01', 'later reports for the same period build on it');
  assert.equal(offlineRule('POST', '/api/social-kpi-reports', { metrics: [] }).ok, false);
  // Account logins are never kept on the computer.
  assert.equal(offlineRule('POST', '/api/social-account-credentials', { password: 'x' }).ok, false);
  assert.equal(offlineRule('PUT', `/api/social-account-credentials/${ID}`, { password: 'x' }).ok, false);
});

test('ENISRA: add and change follow-ups offline; packages and sales need the internet', () => {
  assert.equal(offlineRule('POST', '/api/ensra-followups', { companyName: 'Abay PLC' }).kind, 'ensraAdd');
  const edit = offlineRule('PUT', `/api/ensra-followups/${ID}`, { salaryRange: '10-15k' });
  assert.equal(edit.kind, 'ensraUpdate');
  assert.equal(edit.conflictChecked, true);
  assert.equal(offlineRule('DELETE', `/api/ensra-followups/${ID}`).ok, false);
  assert.equal(offlineRule('POST', '/api/packages', { name: 'Gold' }).ok, false);
  assert.equal(offlineRule('POST', '/api/package-sales', { amount: 100 }).ok, false);
});

test('Training, B2B, notes and department reports offline', () => {
  assert.equal(offlineRule('POST', '/api/training-followups', { customerName: 'Hana' }).kind, 'trainingAdd');
  assert.equal(offlineRule('PUT', `/api/training-followups/${ID}`, { progress: 'Week 2' }).conflictChecked, true);
  assert.equal(offlineRule('DELETE', `/api/training-followups/${ID}`).ok, false);

  assert.equal(offlineRule('POST', '/api/buyers', { companyName: 'X' }).kind, 'b2bAdd');
  assert.equal(offlineRule('POST', '/api/sellers', { companyName: 'Y' }).kind, 'b2bAdd');
  assert.equal(offlineRule('PUT', `/api/sellers/${ID}`, { phone: '1' }).kind, 'b2bUpdate');
  assert.equal(offlineRule('POST', '/api/b2b/match', { scope: 'all' }).ok, false);
  assert.equal(offlineRule('POST', `/api/buyers/${ID}/packages`, {}).ok, false);

  assert.equal(offlineRule('POST', '/api/notes', { title: 'Call list', content: 'x' }).kind, 'noteAdd');
  assert.equal(offlineRule('POST', '/api/notes', { title: '', content: 'x' }).ok, false);
  assert.equal(offlineRule('PUT', `/api/notes/${ID}`, { title: 'a', content: 'b' }).conflictChecked, true);
  assert.equal(offlineRule('DELETE', `/api/notes/${ID}`).ok, false);

  const report = offlineRule('PUT', '/api/department-reports/mine', { month: '2027-01', version: 2, summary: 'x' });
  assert.equal(report.kind, 'deptReport');
  assert.equal(report.recordId, 'report:2027-01');
  assert.equal(offlineRule('PUT', '/api/department-reports/mine', { version: 2 }).ok, false);
  assert.equal(offlineRule('PUT', '/api/department-reports/abc/review', { version: 1 }).ok, false);
});
