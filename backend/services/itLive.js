// Lets open IT pages notice changes without a reload: every write to IT data raises a
// counter in the database, and the pages ask for the counters every few seconds.
// (The live server refuses WebSockets, and a counter in the database works with any
// number of servers.)
const mongoose = require('mongoose');
const ITChange = require('../models/ITChange');

const bump = async (topic) => {
  if (mongoose.connection.readyState !== 1) return;
  try {
    await ITChange.updateOne({ _id: topic }, { $inc: { n: 1 }, $set: { at: new Date() } }, { upsert: true });
  } catch (error) {
    console.error('itLive bump failed:', error.message); // never fail the real write
  }
};

/** False when the database reports that a write changed nothing. */
const changedSomething = (result) => {
  if (!result || typeof result !== 'object') return Boolean(result);
  const counts = ['modifiedCount', 'upsertedCount', 'deletedCount', 'insertedCount'].filter((k) => typeof result[k] === 'number');
  return counts.length === 0 || counts.some((k) => result[k] > 0);
};

/** Mongoose plugin: schema.plugin(liveUpdates, 'tasks'). */
const liveUpdates = (schema, topic) => {
  const after = async (result) => { if (changedSomething(result)) await bump(topic); };
  const always = async () => bump(topic);
  schema.post('save', always);
  schema.post('insertMany', always);
  schema.post('bulkWrite', after);
  schema.post(['updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany'], { query: true, document: false }, after);
  // The result can be null for an upsert that returns the old document.
  schema.post(['findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete'], always);
  schema.post('deleteOne', { document: true, query: false }, always);
};

const RECENT_MS = 20 * 1000;

/** { seq: { tasks: 12, ... }, recent: ['tasks'] } — recent: changed while a page may still have been loading. */
const currentChanges = async (now = Date.now()) => {
  const rows = await ITChange.find({}).lean();
  return {
    seq: Object.fromEntries(rows.map((r) => [r._id, r.n])),
    recent: rows.filter((r) => now - new Date(r.at).getTime() < RECENT_MS).map((r) => r._id),
  };
};

module.exports = { liveUpdates, currentChanges, changedSomething };
