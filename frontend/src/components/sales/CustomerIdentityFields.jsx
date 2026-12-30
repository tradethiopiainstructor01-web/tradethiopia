import React from 'react';
import { FormControl, FormLabel, Input, Select } from '@chakra-ui/react';

const NAME_FIELDS = [
  ['firstName', 'First Name'],
  ['lastName', 'Last Name'],
  ['grandfatherName', 'Grandfather Name'],
];

// Required name and gender fields shared by the follow-up customer forms.
const CustomerIdentityFields = ({ customer, onChange, size = 'sm' }) => (
  <>
    {NAME_FIELDS.map(([field, label]) => (
      <FormControl key={field} isRequired>
        <FormLabel fontSize="xs" fontWeight="bold">{label}</FormLabel>
        <Input name={field} size={size} value={customer[field] || ''} onChange={onChange} placeholder={label} />
      </FormControl>
    ))}
    <FormControl isRequired>
      <FormLabel fontSize="xs" fontWeight="bold">Gender</FormLabel>
      <Select name="gender" size={size} value={customer.gender || ''} onChange={onChange}>
        <option value="">Select gender</option>
        <option value="Female">Female</option>
        <option value="Male">Male</option>
      </Select>
    </FormControl>
  </>
);

export default CustomerIdentityFields;
