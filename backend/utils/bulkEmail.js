const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// Recipients go in BCC so customers never see each other's addresses. The sender
// is always the company account; replies go to the employee who sent the message.
const buildBulkEmail = ({ recipients, subject, body, from, replyTo }) => ({
  from,
  to: from,
  bcc: [...new Set(recipients.filter(Boolean))],
  replyTo: replyTo || undefined,
  subject: String(subject),
  text: String(body),
  html: `<p>${escapeHtml(body).replace(/\r?\n/g, '<br>')}</p>`,
});

module.exports = { buildBulkEmail };
