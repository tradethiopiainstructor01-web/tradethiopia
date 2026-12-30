// Details every sales follow-up customer must have.
const REQUIRED_FIELDS = {
  firstName: 'first name',
  lastName: 'last name',
  grandfatherName: 'grandfather name',
  gender: 'gender',
  phone: 'phone number',
  contactTitle: 'training',
};
const NAME_FIELDS = ['firstName', 'lastName', 'grandfatherName'];

const clean = (value) => (value ?? '').toString().trim().replace(/\s+/g, ' ');

// Name parts of a customer. Saved parts count only while they still match
// customerName; otherwise they are read from it (older or since-renamed records).
const resolveNameParts = (customer = {}) => {
  const parts = NAME_FIELDS.map((field) => clean(customer[field]));
  const fullName = clean(customer.customerName);
  const matches = !fullName || parts.filter(Boolean).join(' ') === fullName;
  const words = fullName.split(' ');
  const [firstName = '', lastName = '', grandfatherName = ''] = matches
    ? parts
    : [words[0], words[1], words.slice(2).join(' ')];
  return { firstName, lastName, grandfatherName };
};

const getMissingFields = (customer = {}) => {
  const values = {
    ...resolveNameParts(customer),
    gender: customer.gender,
    phone: customer.phone,
    contactTitle: customer.contactTitle || customer.courseName,
  };
  return Object.keys(REQUIRED_FIELDS).filter((field) => !clean(values[field]));
};

const describeMissingFields = (fields) =>
  `Please provide the customer's ${fields.map((field) => REQUIRED_FIELDS[field]).join(', ')}.`;

module.exports = { resolveNameParts, getMissingFields, describeMissingFields };
