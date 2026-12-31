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
// Added or changed offline: sent once, and never silently over a colleague's newer change.
const { idempotency, guardOfflineBase } = require('../middleware/offlineSync');
const EnsraFollowup = require('../models/EnsraFollowup');
const currentFollowup = (req) => (/^[a-f0-9]{24}$/i.test(req.params.id) ? EnsraFollowup.findById(req.params.id).lean() : null);
router.use(idempotency);

router.get("/", getEnsraFollowups);
router.post("/", createEnsraFollowup);
router.put("/:id", guardOfflineBase(currentFollowup), updateEnsraFollowup);
router.delete("/:id", managersOnly, deleteEnsraFollowup);

module.exports = router;
