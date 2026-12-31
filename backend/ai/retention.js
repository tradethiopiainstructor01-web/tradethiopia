// Keeps chat history useful without letting it grow for ever.
//
// - Chats nobody has used for `chatRetentionDays` are removed (0 = keep them).
// - Each person keeps at most `maxChatsPerUser` chats; the oldest unpinned go first.
// - Pinned chats are never removed by the clean-up.
// - Old action records go after a year; the audit log keeps the changes for good.
// Work is done in small batches so the shared database is never hit hard.
const mongoose = require('mongoose');
const AiConversation = require('../models/AiConversation');
const AiMessage = require('../models/AiMessage');
const AiAction = require('../models/AiAction');

const DAY = 24 * 60 * 60 * 1000;
const BATCH = 200;
const ACTION_KEEP_DAYS = 365;

const removeConversations = async (ids) => {
  if (!ids.length) return 0;
  await AiMessage.deleteMany({ conversation: { $in: ids } });
  const r = await AiConversation.deleteMany({ _id: { $in: ids }, pinned: { $ne: true } });
  return r.deletedCount || 0;
};

/** Trims one person's chats to the cap. Returns how many were removed. */
const enforceUserCap = async (userId, settings) => {
  const cap = settings.maxChatsPerUser;
  if (!(cap > 0)) return 0;
  const extra = await AiConversation.find({ user: userId, pinned: { $ne: true } })
    .sort({ lastMessageAt: -1 }).skip(cap).limit(BATCH).select('_id').lean();
  return removeConversations(extra.map((c) => c._id));
};

/** Removes chats past the retention period and old action records. */
const sweep = async (settings) => {
  const out = { chats: 0, actions: 0 };
  if (settings.chatRetentionDays > 0) {
    const before = new Date(Date.now() - settings.chatRetentionDays * DAY);
    for (let i = 0; i < 10; i += 1) {
      const old = await AiConversation.find({ lastMessageAt: { $lt: before }, pinned: { $ne: true } }).limit(BATCH).select('_id').lean();
      if (!old.length) break;
      out.chats += await removeConversations(old.map((c) => c._id));
    }
  }
  const r = await AiAction.deleteMany({ createdAt: { $lt: new Date(Date.now() - ACTION_KEEP_DAYS * DAY) }, status: { $ne: 'pending' } });
  out.actions = r.deletedCount || 0;
  return out;
};

/** How much history is stored: counts and an estimate of the text size. */
const storageSummary = async () => {
  const [chats, messages, pinned, sizes, oldest, top] = await Promise.all([
    AiConversation.estimatedDocumentCount(),
    AiMessage.estimatedDocumentCount(),
    AiConversation.countDocuments({ pinned: true }),
    AiMessage.aggregate([{ $group: { _id: null, chars: { $sum: { $strLenCP: { $ifNull: ['$text', ''] } } } } }]),
    AiConversation.findOne().sort({ lastMessageAt: 1 }).select('lastMessageAt').lean(),
    AiConversation.aggregate([
      { $group: { _id: '$user', chats: { $sum: 1 }, messages: { $sum: '$messageCount' } } },
      { $sort: { chats: -1 } },
      { $limit: 10 },
    ]),
  ]);
  return {
    chats,
    messages,
    pinned,
    // Text plus about 0.5 KB of record overhead per message.
    approxMB: Math.round((((sizes[0]?.chars || 0) * 1.1) + messages * 512) / 1024 / 1024 * 10) / 10,
    oldestChatAt: oldest?.lastMessageAt || null,
    topUsers: top,
  };
};

// The periodic clean-up: soon after start, then every 6 hours. Never blocks a request.
let timer = null;
const startCleanup = (getSettings) => {
  if (timer || process.env.NODE_ENV === 'test') return;
  const run = async () => {
    if (mongoose.connection.readyState !== 1) return;
    try {
      const r = await sweep(await getSettings());
      if (r.chats || r.actions) console.log(`[ai] clean-up removed ${r.chats} old chats and ${r.actions} old action records`);
    } catch (error) {
      console.error('[ai] clean-up failed:', error.message);
    }
  };
  setTimeout(run, 5 * 60 * 1000).unref?.();
  timer = setInterval(run, 6 * 60 * 60 * 1000);
  timer.unref?.();
};

module.exports = { enforceUserCap, sweep, storageSummary, startCleanup, removeConversations };
