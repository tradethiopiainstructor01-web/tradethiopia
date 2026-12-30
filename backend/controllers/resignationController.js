// HR records when someone resigns. The account becomes inactive, so everything
// that checks for active accounts keeps working; the date says why and since when.
const mongoose = require('mongoose');
const User = require('../models/user.model');

const ETHIOPIA_OFFSET = 3 * 60 * 60 * 1000;
const NOTE_LIMIT = 500;

// Only these two routes change a resignation. Other account updates may not.
const RESIGNATION_FIELDS = ['resignedAt', 'resignationNote', 'resignationRecordedBy', 'resignationHistory'];

const localDay = (date) => new Date(new Date(date).getTime() + ETHIOPIA_OFFSET).toISOString().slice(0, 10);
const isDay = (key) => /^\d{4}-\d{2}-\d{2}$/.test(key) && localDay(new Date(`${key}T12:00:00+03:00`)) === key;
const displayName = (user) => user?.fullName || user?.username || user?.email || '';

const SUMMARY = '_id username email role status fullName resignedAt resignationNote';

const historyEntry = (action, user, date, note) => ({
  action, date, note, by: user._id, byName: displayName(user), at: new Date(),
});

const findTarget = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(404).json({ success: false, message: 'Invalid user ID' });
    return null;
  }
  const user = await User.findById(req.params.id).select('_id hireDate resignedAt resignationNote');
  if (!user) res.status(404).json({ success: false, message: 'User not found' });
  return user;
};

// Body: { date: 'YYYY-MM-DD' (last working day), note }.
const markResigned = async (req, res) => {
  try {
    const key = String(req.body?.date || '').slice(0, 10);
    const note = String(req.body?.note || '').trim();
    if (!isDay(key)) return res.status(400).json({ success: false, message: 'Enter the resignation date' });
    if (key > localDay(new Date())) {
      return res.status(400).json({ success: false, message: 'The resignation date cannot be in the future. Mark it on or after the last working day.' });
    }
    if (note.length > NOTE_LIMIT) return res.status(400).json({ success: false, message: `Keep the note under ${NOTE_LIMIT} characters` });

    const user = await findTarget(req, res);
    if (!user) return undefined;
    if (String(user._id) === String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'You cannot mark your own account as resigned' });
    }
    if (user.hireDate && key < localDay(user.hireDate)) {
      return res.status(400).json({ success: false, message: 'The resignation date is before the hire date' });
    }

    const date = new Date(`${key}T12:00:00+03:00`);
    const updated = await User.findByIdAndUpdate(user._id, {
      $set: { status: 'inactive', resignedAt: date, resignationNote: note, resignationRecordedBy: req.user._id },
      $push: { resignationHistory: historyEntry('resigned', req.user, date, note) },
    }, { new: true }).select(SUMMARY);
    // Start the IT offboarding checklist separately; it can never fail HR's action (the daily job retries).
    setImmediate(() => {
      try {
        require('../services/itTemplates').startOffboarding(updated).catch((e) => console.error('offboarding start failed', e.message));
      } catch (e) {
        console.error('offboarding start failed', e.message);
      }
    });
    return res.json({ success: true, data: updated });
  } catch (error) {
    console.error('Failed to record the resignation:', error);
    return res.status(500).json({ success: false, message: 'Failed to record the resignation' });
  }
};

// For a mistake. The account stays inactive; HR activates it separately if needed.
const undoResignation = async (req, res) => {
  try {
    const user = await findTarget(req, res);
    if (!user) return undefined;
    if (!user.resignedAt) return res.status(400).json({ success: false, message: 'This account is not marked as resigned' });

    const updated = await User.findByIdAndUpdate(user._id, {
      $set: { resignedAt: null, resignationNote: '', resignationRecordedBy: null },
      $push: { resignationHistory: historyEntry('undone', req.user, user.resignedAt, user.resignationNote) },
    }, { new: true }).select(SUMMARY);
    return res.json({ success: true, data: updated });
  } catch (error) {
    console.error('Failed to undo the resignation:', error);
    return res.status(500).json({ success: false, message: 'Failed to undo the resignation' });
  }
};

// For the general account update: resignation fields cannot be written there,
// and activating a resigned person clears the resignation, keeping it in the history.
const guardAccountUpdate = async (id, updates, actor) => {
  for (const field of RESIGNATION_FIELDS) delete updates[field];
  if (updates.status !== 'active') return updates;
  const current = await User.findById(id).select('resignedAt resignationNote');
  if (!current?.resignedAt) return updates;
  return {
    ...updates,
    resignedAt: null,
    resignationNote: '',
    resignationRecordedBy: null,
    $push: { resignationHistory: historyEntry('reactivated', actor, current.resignedAt, current.resignationNote) },
  };
};

module.exports = { markResigned, undoResignation, guardAccountUpdate, RESIGNATION_FIELDS };
