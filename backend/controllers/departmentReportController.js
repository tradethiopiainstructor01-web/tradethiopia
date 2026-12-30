const DepartmentReport = require('../models/DepartmentReport');
const Notification = require('../models/Notification');
const User = require('../models/user.model');
const service = require('../services/departmentReportService');

const REMINDER_GAP = 20 * 60 * 60 * 1000; // at most about one reminder a day

const displayName = (user) => user.fullName || user.username || user.email || 'Unknown user';
const monthName = (month) => new Date(`${month}-01`).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const fail = (res, status, message) => res.status(status).json({ success: false, message });

const handle = (label, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    console.error(`${label}:`, error);
    fail(res, 500, label);
  }
};

// The report is already saved when this runs, so a failed notification must not report a failure.
const notify = async (users, text, link, metadata) => {
  try {
    if (users.length) {
      await Notification.insertMany(users.map((user) => ({ user, text, type: 'department-report', category: 'department-report', link, metadata })));
    }
  } catch (error) {
    console.error('Department report notification:', error.message);
  }
};

const readMonth = (value, res) => {
  const month = String(value || service.currentMonth());
  if (service.isValidMonth(month)) return month;
  fail(res, 400, 'Choose this month or an earlier one');
  return null;
};

const activeUsers = () => User.find({ status: 'active' }).select('fullName username email role').lean();

exports.requireLeader = (req, res, next) => {
  req.department = service.departmentOf(req.user.role);
  if (!req.department) return fail(res, 403, 'Only department heads can write a department report');
  return next();
};

exports.getMine = handle('Failed to load the report', async (req, res) => {
  const month = readMonth(req.query.month, res);
  if (!month) return;
  const [report, recorded] = await Promise.all([
    DepartmentReport.findById(`${month}:${req.department}`).lean(),
    service.recordedFigures(req.department, month),
  ]);
  res.json({ success: true, department: req.department, month, report, recorded });
});

exports.submitMine = handle('Failed to send the report', async (req, res) => {
  const month = readMonth(req.body.month, res);
  if (!month) return;
  const { content, error } = service.readContent(req.body);
  if (error) return fail(res, 400, error);

  const { department } = req;
  const _id = `${month}:${department}`;
  const version = Number(req.body.version) || 0; // the version the writer had open
  const author = { submittedBy: req.user._id, submittedByName: displayName(req.user), submittedAt: new Date() };
  let report = null;

  if (!version) {
    report = await DepartmentReport.create({ _id, department, month, ...content, ...author }).catch((err) => {
      if (err.code === 11000) return null;
      throw err;
    });
  } else {
    const old = await DepartmentReport.findOne({ _id, version }).lean();
    if (old) {
      const previous = Object.fromEntries([...service.FIELDS, 'submittedBy', 'submittedByName', 'submittedAt', 'version'].map((key) => [key, old[key]]));
      report = await DepartmentReport.findOneAndUpdate(
        { _id, version },
        { $set: { ...content, ...author, version: version + 1 }, $push: { history: previous } },
        { new: true },
      );
    }
  }
  // Two heads of the same department wrote at the same time: never overwrite the first one silently.
  if (!report) return fail(res, 409, 'A colleague has sent a newer version of this report. Reload it to see their changes. Your text is still here, so copy what you need first.');

  const executives = (await activeUsers()).filter((u) => u.role === 'COO').map((u) => u._id);
  await notify(executives, `${department} ${version ? 'updated' : 'sent'} its ${monthName(month)} report`,
    `/coo-dashboard?view=departments&month=${month}`, { month, department });
  res.json({ success: true, report });
});

exports.list = handle('Failed to load department reports', async (req, res) => {
  const month = readMonth(req.query.month, res);
  if (!month) return;
  const [reports, users, reminders, recorded] = await Promise.all([
    DepartmentReport.find({ month }).lean(),
    activeUsers(),
    Notification.find({ type: 'department-report', 'metadata.reminder': true, 'metadata.month': month }).select('metadata createdAt').lean(),
    Promise.all(service.DEPARTMENTS.map((department) => service.recordedFigures(department, month))),
  ]);
  res.json({
    success: true,
    month,
    departments: service.DEPARTMENTS.map((department, index) => ({
      department,
      leaders: users.filter((u) => service.departmentOf(u.role) === department).map(displayName),
      report: reports.find((r) => r.department === department) || null,
      recorded: recorded[index],
      remindedAt: reminders.filter((n) => n.metadata.department === department).map((n) => n.createdAt).sort((a, b) => b - a)[0] || null,
    })),
  });
});

exports.review = handle('Failed to save the review', async (req, res) => {
  const feedback = typeof req.body.feedback === 'string' ? req.body.feedback.trim() : '';
  if (feedback.length > 2000) return fail(res, 400, 'Feedback can have up to 2000 characters');
  const version = Number(req.body.version);
  const report = await DepartmentReport.findOneAndUpdate(
    { _id: String(req.params.id), version },
    { $set: { feedback, reviewedBy: req.user._id, reviewedByName: displayName(req.user), reviewedAt: new Date(), reviewedVersion: version } },
    { new: true },
  );
  if (!report) return fail(res, 409, 'This report has changed. Close it and open it again to read the latest version.');
  await notify([report.submittedBy], `Your ${monthName(report.month)} report was reviewed${feedback ? `: ${feedback.slice(0, 120)}` : ''}`,
    `/department-report?month=${report.month}`, { month: report.month, department: report.department });
  res.json({ success: true, report });
});

exports.remind = handle('Failed to send reminders', async (req, res) => {
  const month = readMonth(req.body.month, res);
  if (!month) return;
  const wanted = req.body.department ? [String(req.body.department)] : service.DEPARTMENTS;
  const [reports, users, recent] = await Promise.all([
    DepartmentReport.find({ month }).select('department').lean(),
    activeUsers(),
    Notification.find({ type: 'department-report', 'metadata.reminder': true, 'metadata.month': month, createdAt: { $gte: new Date(Date.now() - REMINDER_GAP) } })
      .select('metadata').lean(),
  ]);
  const skip = new Set([...reports.map((r) => r.department), ...recent.map((n) => n.metadata.department)]);
  const docs = wanted.filter((department) => !skip.has(department)).flatMap((department) => users
    .filter((u) => service.departmentOf(u.role) === department)
    .map((u) => ({
      user: u._id,
      text: `Please send the ${department} report for ${monthName(month)}`,
      type: 'department-report',
      category: 'department-report',
      link: `/department-report?month=${month}`,
      metadata: { reminder: true, month, department },
    })));
  if (docs.length) await Notification.insertMany(docs);
  res.json({ success: true, reminded: [...new Set(docs.map((d) => d.metadata.department))], people: docs.length });
});
