const { EventEmitter } = require('events');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Emits 'change' (document id) for writes made through Mongoose, and 'bulkChange'
// when a query-level write cannot be traced to specific ids.
const attachListEvents = (schema) => {
  const events = new EventEmitter();
  const emitDocumentChange = (doc) => {
    if (doc?._id) events.emit('change', String(doc._id));
  };
  schema.post('save', emitDocumentChange);
  schema.post(['findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete'], emitDocumentChange);
  schema.post('insertMany', (docs) => (docs || []).forEach(emitDocumentChange));
  schema.post(['updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany'], function emitQueryChange() {
    const id = this.getFilter?.()?._id;
    let ids = null;
    if (Array.isArray(id?.$in)) ids = id.$in;
    else if (typeof id === 'string' || id?._bsontype) ids = [id];
    if (ids) ids.forEach((value) => events.emit('change', String(value)));
    else events.emit('bulkChange');
  });
  return events;
};

// Snapshots live in the user's cache folder because /tmp is emptied on reboot.
// Falls back to the temp folder where the home folder is not writable (Vercel).
let snapshotFolder = null;
const getSnapshotFolder = () => {
  if (snapshotFolder) return snapshotFolder;
  snapshotFolder = os.tmpdir();
  if (!process.env.VERCEL) {
    try {
      const folder = path.join(os.homedir(), '.cache', 'tradethiopia');
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
      fs.accessSync(folder, fs.constants.W_OK);
      snapshotFolder = folder;
    } catch (_) { /* keep the temp folder */ }
  }
  return snapshotFolder;
};

const CHUNK_SIZE = 500;
const CHUNK_WORKERS = 4;
const CHUNK_ATTEMPTS = 5;

const withRetry = async (task, retryDelayMs) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= CHUNK_ATTEMPTS) throw error;
      await new Promise((resolve) => { setTimeout(resolve, retryDelayMs * attempt); });
    }
  }
};

// Reads a big list in small parts, so a dropped connection repeats one part only.
const loadInChunks = async (loadIds, loadMany, retryDelayMs = 1000) => {
  const ids = (await withRetry(loadIds, retryDelayMs)).map(String);
  const chunks = [];
  for (let start = 0; start < ids.length; start += CHUNK_SIZE) chunks.push(ids.slice(start, start + CHUNK_SIZE));
  const results = new Array(chunks.length);
  let next = 0;
  await Promise.all(Array.from({ length: CHUNK_WORKERS }, async () => {
    while (next < chunks.length) {
      const index = next;
      next += 1;
      results[index] = await withRetry(() => loadMany(chunks[index]), retryDelayMs);
    }
  }));
  return results.flat();
};

// In-memory copy of a whole collection list. Reading thousands of records from
// Atlas can take longer than a client timeout on slow links, so list requests are
// answered from memory. Change events patch single records immediately; after the
// TTL a stale copy is served while a background reload runs.
//
// With `snapshotName`, the list is also saved to disk so a restart
// (nodemon reload, serverless cold start) serves the saved copy instantly while
// the fresh list loads in the background.
//
// Give `loadIds` instead of `load` to read a big list in parts through `loadMany`.
const createListCache = ({ name, load, loadIds, loadMany, events, ttlMs = 2 * 60 * 1000, snapshotName, retryDelayMs }) => {
  const state = { byId: null, loadedAt: 0, loadTookMs: 0, loading: null, dirtyIds: new Set(), patches: new Set(), mustReload: false };
  // Keyed by database so different environments never share a snapshot.
  const snapshotFile = snapshotName && process.env.MONGO_URI
    ? path.join(getSnapshotFolder(), `tradethiopia-${snapshotName}-${crypto.createHash('sha1').update(process.env.MONGO_URI).digest('hex').slice(0, 12)}.json`)
    : null;
  let snapshotRead = null;
  let snapshotTimer = null;

  const readSnapshot = () => {
    if (!snapshotFile) return Promise.resolve();
    snapshotRead ??= fs.promises.readFile(snapshotFile, 'utf8')
      .then((text) => {
        const docs = JSON.parse(text);
        if (!state.byId && Array.isArray(docs)) {
          state.byId = new Map(docs.map((doc) => [String(doc._id), doc]));
          state.loadedAt = 0; // Always refresh a saved copy in the background.
          console.log(`${name} cache restored from snapshot (${state.byId.size} records)`);
        }
      })
      .catch((error) => {
        if (error.code !== 'ENOENT') console.warn(`${name} snapshot could not be read:`, error.message);
      });
    return snapshotRead;
  };

  const saveSnapshot = () => {
    if (!snapshotFile || snapshotTimer) return;
    snapshotTimer = setTimeout(async () => {
      snapshotTimer = null;
      if (!state.byId) return;
      const tempFile = `${snapshotFile}.${process.pid}.tmp`;
      try {
        await fs.promises.writeFile(tempFile, JSON.stringify([...state.byId.values()]), { mode: 0o600 });
        await fs.promises.rename(tempFile, snapshotFile);
      } catch (error) {
        console.warn(`${name} snapshot could not be saved:`, error.message);
      }
    }, 3000);
    snapshotTimer.unref?.();
  };

  // Re-reads changed records with one query (loadMany) and applies them.
  const patchMany = async (ids) => {
    if (!state.byId || !ids.length) return;
    const docs = await loadMany(ids);
    const found = new Map(docs.map((doc) => [String(doc._id), doc]));
    ids.forEach((id) => {
      if (found.has(id)) state.byId.set(id, found.get(id));
      else state.byId.delete(id);
    });
    saveSnapshot();
  };

  // Changes made in the same tick (e.g. insertMany) are patched together.
  let queuedIds = null;
  const onChange = (id) => {
    // Re-read after a reload finishes too, in case its snapshot predates this write.
    if (state.loading) state.dirtyIds.add(id);
    if (!queuedIds) {
      queuedIds = new Set();
      const pending = Promise.resolve()
        .then(() => {
          const ids = [...queuedIds];
          queuedIds = null;
          return patchMany(ids);
        })
        .catch((error) => {
          console.warn(`${name} cache patch failed:`, error.message);
          state.mustReload = true;
        })
        .finally(() => state.patches.delete(pending));
      state.patches.add(pending);
    }
    queuedIds.add(id);
  };

  const reload = () => {
    if (state.loading) return state.loading;
    state.dirtyIds.clear();
    state.mustReload = false;
    state.loading = (async () => {
      const startedAt = Date.now();
      const docs = await (loadIds ? loadInChunks(loadIds, loadMany, retryDelayMs) : load());
      state.loadTookMs = Date.now() - startedAt;
      state.byId = new Map(docs.map((doc) => [String(doc._id), doc]));
      state.loadedAt = Date.now();
      const dirtyIds = [...state.dirtyIds];
      state.dirtyIds.clear();
      await patchMany(dirtyIds).catch(() => { state.mustReload = true; });
      saveSnapshot();
      return state.byId;
    })().finally(() => { state.loading = null; });
    return state.loading;
  };

  const refreshInBackground = () => {
    reload().catch((error) => console.warn(`${name} cache refresh failed:`, error.message));
  };

  const get = async () => {
    if (!state.byId) await readSnapshot();
    // Untraceable local writes must be visible on the next read, so wait for them.
    if (!state.byId || state.mustReload) return reload();
    // On a slow link, back-to-back reloads would fill the connection; space them out.
    if (Date.now() - state.loadedAt > Math.max(ttlMs, state.loadTookMs * 3)) refreshInBackground();
    // Writes that just finished must be visible to the read that follows them.
    if (state.patches.size) await Promise.all([...state.patches]);
    return state.byId;
  };

  const warm = async () => {
    await readSnapshot();
    return reload()
      .then((docs) => console.log(`${name} cache ready (${docs.size} records)`))
      .catch((error) => console.warn(`${name} cache warm-up failed:`, error.message));
  };

  if (events) {
    events.on('change', onChange);
    events.on('bulkChange', () => { state.mustReload = true; });
  }

  // refresh: re-read specific records after a change this cache cannot observe itself.
  return { get, warm, peek: () => state.byId, refresh: (ids) => ids.forEach((id) => onChange(String(id))) };
};

module.exports = { attachListEvents, createListCache };
