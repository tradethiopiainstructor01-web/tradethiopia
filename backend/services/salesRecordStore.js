// Keeps the fields the COO pages need in memory and on disk. The first load is large, so later
// ones only fetch records that changed, and a slow database never holds up the page.
const fs = require('fs');
const path = require('path');
const v8 = require('v8');
const SalesCustomer = require('../models/SalesCustomer');
const SalesTarget = require('../models/SalesTarget');
const User = require('../models/user.model');

const FRESH_MS = 30000;
const WAIT_MS = 4000;
const RETRY_MS = 5000;
const PAGE_SIZE = 400; // small enough to arrive before a weak connection drops
const PAGE_TIMEOUT_MS = 15000;
const PAGE_TRIES = 6;
const OVERLAP_MS = 2 * 60 * 1000;
// Not a .json or .js file: nodemon would restart the server each time it is saved.
const FILE = path.join(__dirname, '..', '.cache', 'sales-records.bin');

// Imported contact lists that nobody owns are not sales work.
const SCOPE = { $nor: [{ agentId: null, followupStatus: 'Imported' }] };
// Only whether these are filled in matters here, so the text itself is never copied.
const isFilled = (field) => ({ $substrCP: [{ $trim: { input: { $toString: { $ifNull: [`$${field}`, ''] } } } }, 0, 1] });
const FIELDS = {
  ...Object.fromEntries(['agentId', 'createdBy', 'createdAt', 'updatedAt', 'date', 'saleDate', 'completedAt', 'lastFollowupAt', 'followupStatus',
    'callStatus', 'courseName', 'productInterest', 'coursePrice', 'activities.at', 'activities.by',
    'activities.type', 'activities.changes.field'].map((field) => [field, 1])),
  phone: isFilled('phone'),
  note: isFilled('note'),
};

let saved = null;
let syncing = null;
let unfinished = null;
let keepOnDisk = false;

// Database ids become text so the copy can be written to disk and read back unchanged.
const plain = (value) => {
  if (Array.isArray(value)) return value.map(plain);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  if (value._bsontype) return String(value);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]));
};

const fetchRecords = async (match, ...stages) => plain(await SalesCustomer.aggregate(
  [{ $match: { $and: [SCOPE, match] } }, ...stages, { $project: FIELDS }],
  { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) },
));
const byId = (rows) => new Map(rows.map((row) => [String(row._id), row]));

const fetchPage = async (after) => {
  const { Types } = SalesCustomer.base;
  const from = after ? { _id: { $gt: Types.ObjectId.isValid(after) ? new Types.ObjectId(after) : after } } : {};
  for (let tries = 1; ; tries += 1) {
    try {
      return await fetchRecords(from, { $sort: { _id: 1 } }, { $limit: PAGE_SIZE });
    } catch (error) {
      if (tries >= PAGE_TRIES) throw error;
    }
  }
};

// Loaded in pages that survive a dropped connection: the next attempt carries on.
const loadEverything = async () => {
  if (!unfinished) unfinished = { records: new Map(), after: null, asOf: new Date() };
  const load = unfinished;
  for (;;) {
    const rows = await fetchPage(load.after);
    rows.forEach((row) => load.records.set(String(row._id), row));
    if (rows.length < PAGE_SIZE) break;
    load.after = rows[rows.length - 1]._id;
  }
  unfinished = null;
  return { records: load.records, asOf: load.asOf };
};

const loadRecords = async (asOf) => {
  if (saved) {
    const [changed, total] = await Promise.all([
      fetchRecords({ updatedAt: { $gte: new Date(saved.asOf - OVERLAP_MS) } }),
      SalesCustomer.countDocuments(SCOPE),
    ]);
    const records = new Map([...saved.records, ...byId(changed)]);
    // A different total means something was deleted, so start again.
    if (records.size === total) return { records, asOf };
  }
  return loadEverything();
};

// A copy made from another database, or with other fields, must never be shown.
const signature = () => JSON.stringify([SalesCustomer.db.host, SalesCustomer.db.name, SCOPE, FIELDS]);

const writeCopy = async (data) => {
  if (!keepOnDisk) return;
  try {
    await fs.promises.mkdir(path.dirname(FILE), { recursive: true });
    // Written beside the old copy first, so a crash cannot leave half a file.
    const draft = `${FILE}.${process.pid}`;
    await fs.promises.writeFile(draft, v8.serialize({ signature: signature(), data }));
    await fs.promises.rename(draft, FILE);
  } catch (error) {
    console.error('Sales data copy was not saved:', error.message);
  }
};

const readCopy = async () => {
  try {
    const copy = v8.deserialize(await fs.promises.readFile(FILE));
    return copy.signature === signature() ? copy.data : null;
  } catch {
    return null; // none yet, or unreadable: load from the database
  }
};

const sync = () => {
  if (!syncing) {
    const asOf = new Date();
    syncing = Promise.all([
      loadRecords(asOf),
      User.find({}).select('fullName username email role status').lean(),
      SalesTarget.find({}).lean(),
    ]).then(([loaded, users, targets]) => {
      saved = { ...loaded, users: plain(users), targets: plain(targets) };
      writeCopy(saved);
      return saved;
    }).finally(() => { syncing = null; });
  }
  return syncing;
};

const isFresh = () => Boolean(saved) && Date.now() - saved.asOf < FRESH_MS;
const view = () => ({ ...saved, records: [...saved.records.values()], syncing: !isFresh() });

// Answers at once from the copy and updates it in the background.
// `wait` gives the database a few seconds first, for when someone presses Refresh.
const getSalesData = async ({ wait = false } = {}) => {
  if (isFresh()) return view();
  const latest = sync();
  if (!saved) {
    await latest;
    return view();
  }
  const settled = latest.catch((error) => console.error('Sales data refresh failed:', error.message));
  if (wait) {
    let timer;
    await Promise.race([settled, new Promise((resolve) => { timer = setTimeout(resolve, WAIT_MS); })]);
    clearTimeout(timer);
  }
  return view();
};

// Called once when the server starts.
const preload = async () => {
  keepOnDisk = true;
  if (!saved) {
    const copy = await readCopy();
    if (!saved) saved = copy;
  }
  for (;;) {
    try {
      await sync();
      return;
    } catch (error) {
      console.error('Sales data preload failed, trying again:', error.message);
      await new Promise((resolve) => { setTimeout(resolve, RETRY_MS); });
    }
  }
};

module.exports = { getSalesData, preload };
