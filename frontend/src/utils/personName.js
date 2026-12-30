// A customer's full name is what lists, search and reports use; these helpers
// keep it in step with the first, last and grandfather name fields on forms.
export const NAME_PART_FIELDS = ['firstName', 'lastName', 'grandfatherName'];

const clean = (value) => (value ?? '').toString().trim().replace(/\s+/g, ' ');

export const joinPersonName = (person = {}) =>
  NAME_PART_FIELDS.map((field) => clean(person[field])).filter(Boolean).join(' ');

// Saved parts count only while they still match the full name (it can be edited
// or imported on its own); otherwise they are read from the full name.
export const splitPersonName = (person = {}, fullName = '') => {
  const full = clean(fullName);
  if (!full || joinPersonName(person) === full) {
    return Object.fromEntries(NAME_PART_FIELDS.map((field) => [field, clean(person[field])]));
  }
  const [firstName = '', lastName = '', ...rest] = full.split(' ');
  return { firstName, lastName, grandfatherName: rest.join(' ') };
};

// Applies one form change to a follow-up customer, rebuilding customerName if a name part changed.
export const applyCustomerChange = (customer, name, value) => {
  const next = { ...customer, [name]: value };
  if (NAME_PART_FIELDS.includes(name)) next.customerName = joinPersonName(next);
  return next;
};

const REQUIRED_CUSTOMER_FIELDS = [
  ['firstName', 'First name'],
  ['lastName', 'Last name'],
  ['grandfatherName', 'Grandfather name'],
  ['gender', 'Gender'],
  ['phone', 'Phone number'],
];

export const getMissingCustomerFields = (customer = {}) =>
  REQUIRED_CUSTOMER_FIELDS.filter(([field]) => !clean(customer[field])).map(([, label]) => label);

// Sales follow-ups must also say which training the customer wants. Email and notes are optional.
export const getMissingSalesFields = (customer = {}) => [
  ...getMissingCustomerFields(customer),
  ...(clean(customer.contactTitle) ? [] : ['Training']),
];
