const express = require("express");
const {
  getNotifications,
  markAsRead,
  markAllAsRead,
  broadcastNotification,
  notifyHR,
} = require("../controllers/notificationController.js");
const { protect } = require("../middleware/auth");
const { authorize } = require("../middleware/roleAuth");

const webPush = require("../services/webPush");

const router = express.Router();

// Device notifications (work while the website is closed).
const pushRoute = (action) => async (req, res) => {
  try {
    res.json({ success: true, ...(await action(req)) });
  } catch (error) {
    if (!error.status) console.error("push route", error);
    res.status(error.status || 500).json({ success: false, message: error.status ? error.message : "Could not change notifications." });
  }
};
router.get("/push/key", protect, pushRoute(async () => ({ publicKey: (await webPush.getKeys()).publicKey })));
router.post("/push/subscribe", protect, pushRoute(async (req) => {
  await webPush.subscribe(req.user._id, req.body?.subscription);
  if (req.body?.welcome) {
    void webPush.sendToUser(req.user._id, { title: "Notifications are on", body: "You will see new tasks here, even when the website is closed.", url: "/it?tab=mywork", tag: "welcome" }).catch((e) => console.error("web push failed", e.message));
  }
  return {};
}));
router.post("/push/unsubscribe", protect, pushRoute(async (req) => { await webPush.unsubscribe(req.user._id, req.body?.endpoint); return {}; }));

// The desktop app's published files, for the public "Desktop app" page (no personal data).
router.get("/desktop/downloads", async (req, res) => {
  res.json({ success: true, downloads: await require("../services/desktopEvents").findDownloads() });
});

// The Windows desktop app: whether this person already uses it, and where to download it.
router.get("/desktop/status", protect, async (req, res) => {
  res.json({ success: true, ...(await require("../services/desktopEvents").desktopStatus(req.user)) });
});

// The desktop app: unread notifications it may have missed (only the signed-in person's own).
router.get("/desktop/recent", protect, async (req, res) => {
  try {
    res.json({ success: true, notifications: await require("../services/desktopEvents").recentForDesktop(req.user._id, req.query.since) });
  } catch (error) {
    res.status(500).json({ success: false, message: "Could not load notifications" });
  }
});

router.get("/", protect, getNotifications);
router.put("/mark-all-read", protect, markAllAsRead);
router.put("/:id", protect, markAsRead);
router.post("/notify-hr", protect, notifyHR);
// Allow admins/COO/COO2 to send broadcasts
router.post("/broadcast", protect, authorize('admin', 'COO', 'coo', 'COO2', 'coo2'), broadcastNotification);

module.exports = router;
