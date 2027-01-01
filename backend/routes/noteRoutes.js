const express = require('express');
const { createNote, getNotes, updateNote, deleteNote } = require('../controllers/noteController.js');

const { protect } = require('../middleware/auth');
const { idempotency, guardOfflineBase } = require('../middleware/offlineSync');
const Note = require('../models/NoteModel');

const router = express.Router();
// The notes board is for signed-in staff only (these routes were open to anyone).
router.use(protect);
// Written offline: saved once, and never silently over a colleague's newer edit.
router.use(idempotency);
const currentNote = (req) => (/^[a-f0-9]{24}$/i.test(req.params.id) ? Note.findById(req.params.id).lean() : null);

// Route to get all notes or search notes
router.get('/', getNotes);

// Route to create a new note
router.post('/', createNote);

// Route to update a specific note
router.put('/:id', guardOfflineBase(currentNote), updateNote);

// Route to delete a specific note
router.delete('/:id', deleteNote);

module.exports = router;