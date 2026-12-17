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

router.get("/", getTrainingFollowups);
router.get("/incomplete-count", getIncompleteTrainingCount);
router.get("/weekly-popular", getWeeklyPopularTrainings);
router.post("/", createTrainingFollowup);
router.put("/:id", updateTrainingFollowup);
router.delete("/:id", managersOnly, deleteTrainingFollowup);

module.exports = router;