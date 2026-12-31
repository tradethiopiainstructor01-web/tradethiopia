const clean = (value) => (value?._id || value || '').toString().trim().toLowerCase();

// Whether this user registered the student. The saved account decides; the email
// is used only for older records that have no account on them.
export const isRegisteredBy = (student, user) => {
  const userId = clean(user?._id || user?.id);
  const registrarId = clean(student?.createdBy) || clean(student?.agentId);
  if (registrarId) return Boolean(userId) && registrarId === userId;
  const email = clean(user?.email);
  return Boolean(email) && clean(student?.registeredByEmail) === email;
};
