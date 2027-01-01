const express = require("express");
const {
  createTrainingFollowup,
  getTrainingFollowups,
  getIncompleteTrainingCount,
  getWeeklyPopularTrainings,
  updateTrainingFollowup,
  deleteTrainingFollowup,
} = require("../controllers/trainingFollowupController");

const { protect } = require('../middleware/auth');
const { managersOnly } = require('../middleware/recordAccess');

const router = express.Router();
router.use(protect);
// Added or changed offline: saved once, and never silently over a colleague's newer change.
const { idempotency, guardOfflineBase } = require('../middleware/offlineSync');
const CurrentTrainingFollowup = require('../models/TrainingFollowup');
const currentTrainingFollowup = (req) => (/^[a-f0-9]{24}$/i.test(req.params.id) ? CurrentTrainingFollowup.findById(req.params.id).lean() : null);
router.use(idempotency);

router.get("/", getTrainingFollowups);
router.get("/incomplete-count", getIncompleteTrainingCount);
router.get("/weekly-popular", getWeeklyPopularTrainings);
router.post("/", createTrainingFollowup);
router.put("/:id", guardOfflineBase(currentTrainingFollowup), updateTrainingFollowup);
router.delete("/:id", managersOnly, deleteTrainingFollowup);

module.exports = router;