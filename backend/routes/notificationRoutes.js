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

// The desktop app's background check, which works while the app sits in the tray.
// It uses its own token (see desktopEvents.feedToken), which only these routes accept.
router.post("/desktop/feed-token", protect, (req, res) => {
  res.json({ success: true, token: require("../services/desktopEvents").feedToken(req.user._id) });
});
const feedAuth = async (req, res, next) => {
  const header = String(req.headers.authorization || "");
  req.feed = await require("../services/desktopEvents").feedUser(header.startsWith("Bearer ") ? header.slice(7) : "");
  if (!req.feed) return res.status(401).json({ success: false, message: "Sign in to the portal again" });
  next();
};
router.get("/desktop/feed", feedAuth, async (req, res) => {
  try {
    res.json({ success: true, ...(await require("../services/desktopEvents").desktopFeed(req.feed, req.query.since)) });
  } catch (error) {
    res.status(500).json({ success: false, message: "Could not load notifications" });
  }
});
// "Send test alert": the card is on screen (reported by the app itself).
router.post("/desktop/feed/shown/:id", feedAuth, async (req, res) => {
  try {
    await require("../services/alertCheck").recordReceipt(req.feed.user._id, req.params.id, "shown");
    res.json({ success: true });
  } catch (error) {
    res.status(error.status || 500).json({ success: false });
  }
});

// "Send test alert": managers check that alerts reach people, and see what happened to each.
const ALERT_CHECKERS = ['admin', 'CEO', 'COO', 'HR', 'IT Manager', 'IT Team Leader'];
const checkRoute = (action) => async (req, res) => {
  try {
    res.json({ success: true, ...(await action(req)) });
  } catch (error) {
    if (!error.status) console.error("alert check", error);
    res.status(error.status || 500).json({ success: false, message: error.status ? error.message : "Could not complete the alert check." });
  }
};
router.get("/alert-check/people", protect, authorize(...ALERT_CHECKERS), checkRoute(async () => ({ people: await require("../services/alertCheck").listPeople() })));
router.get("/alert-check/recent", protect, authorize(...ALERT_CHECKERS), checkRoute(async () => ({ checks: await require("../services/alertCheck").recentChecks() })));
router.post("/alert-check", protect, authorize(...ALERT_CHECKERS), checkRoute(async (req) => require("../services/alertCheck").sendChecks(req.user, req.body?.userIds, { urgent: req.body?.urgent === true })));
// The person who received it reports that it was on screen, or that they opened it.
router.post("/alert-check/:id/:stage", protect, checkRoute(async (req) => ({ check: await require("../services/alertCheck").recordReceipt(req.user._id, req.params.id, req.params.stage) })));

router.get("/", protect, getNotifications);
router.put("/mark-all-read", protect, markAllAsRead);
router.put("/:id", protect, markAsRead);
router.post("/notify-hr", protect, notifyHR);
// Allow admins/COO/COO2 to send broadcasts
router.post("/broadcast", protect, authorize('admin', 'COO', 'coo', 'COO2', 'coo2'), broadcastNotification);

module.exports = router;
