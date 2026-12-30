const express = require("express");
const {
  createEnsraFollowup,
  getEnsraFollowups,
  updateEnsraFollowup,
  deleteEnsraFollowup,
} = require("../controllers/ensraFollowupController");

const { protect } = require('../middleware/auth');
const { managersOnly } = require('../middleware/recordAccess');

const router = express.Router();
router.use(protect);

router.get("/", getEnsraFollowups);
router.post("/", createEnsraFollowup);
router.put("/:id", updateEnsraFollowup);
router.delete("/:id", managersOnly, deleteEnsraFollowup);

module.exports = router;
