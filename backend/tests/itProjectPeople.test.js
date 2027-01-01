const test = require('node:test');
const assert = require('node:assert/strict');
const Project = require('../models/Project');
const people = require('../services/itProjectPeople');

const id = (n) => String(n).padStart(24, '0');
const staff = [
  { _id: id(1), fullName: 'Nathnael Solomon', username: 'tradeIT4', role: 'IT Team Leader' },
  { _id: id(2), fullName: 'Sara Bekele', username: 'sara', role: 'IT Officer' },
  { _id: id(3), fullName: 'Abel Kebede', username: 'abel', role: 'IT Manager' },
];

test('an assignee is found by id or by any of their names, once', () => {
  const find = people.lookupFrom(staff);
  assert.equal(find('tradeit4')._id, id(1));
  assert.equal(find(' Sara Bekele ')._id, id(2));
  assert.equal(find(id(3))._id, id(3));
  assert.equal(find('Somebody Resigned'), null);
  const onTask = people.peopleOnTask({ assignedTo: ['sara', 'Sara Bekele', 'Old Name'], taskLeader: 'tradeIT4' }, find);
  assert.deepEqual(onTask.map((u) => u._id).sort(), [id(1), id(2)]);
  assert.equal(people.isItPerson({ role: 'sales' }), false);
});

test('the lead is a real person on the team', () => {
  const find = people.lookupFrom(staff);
  const project = { lead: 'abel', leadUser: null, members: [{ user: id(2), name: 'Sara Bekele' }] };
  const lead = people.settleLead(project, find);
  assert.equal(lead._id, id(3));
  assert.equal(project.lead, 'Abel Kebede');
  assert.equal(String(project.leadUser), id(3));
  const added = people.addMembers(project, [lead, staff[1]], 'Project lead');
  assert.equal(added.length, 1);
  assert.equal(project.members.length, 2);

  const gone = { lead: 'Left Company', leadUser: id(99), members: [] };
  assert.equal(people.settleLead(gone, find), null);
  assert.equal(gone.lead, '');
  const typed = { lead: 'Someone typed', leadUser: null, members: [] };
  people.settleLead(typed, find);
  assert.equal(typed.lead, 'Someone typed');
});

test('giving someone an issue puts them on the project team', async (t) => {
  let saved = 0;
  const project = { _id: id(50), members: [{ user: id(1), name: 'Nathnael Solomon' }], repo: {}, save: async () => { saved += 1; } };
  t.mock.method(Project, 'findById', async () => project);
  const added = await people.joinTaskPeople({ project: id(50), assignedTo: ['sara'], taskLeader: 'tradeIT4' }, { people: staff });
  assert.equal(added.length, 1);
  assert.equal(String(project.members[1].user), id(2));
  assert.equal(saved, 1);
  assert.deepEqual(await people.joinTaskPeople({ project: id(50), assignedTo: ['sara'] }, { people: staff }), []);
  assert.equal(saved, 1);
  assert.deepEqual(await people.joinTaskPeople({ project: id(50), taskKind: 'quick', assignedTo: ['abel'] }, { people: staff }), []);
});
