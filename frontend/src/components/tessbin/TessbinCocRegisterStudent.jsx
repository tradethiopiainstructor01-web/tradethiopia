import { useState } from 'react';
import { Box, Button, FormControl, FormLabel, Heading, HStack, Input, Modal, ModalBody, ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalOverlay, Select, SimpleGrid, Text, Textarea, VStack, useToast } from '@chakra-ui/react';
import { createStudentRegistration } from '../../services/studentRegistrationService';
import ETHIOPIAN_BANKS from '../../utils/ethiopianBanks';
import shrinkImage from '../../utils/shrinkImage';
import { NAME_PART_FIELDS, joinPersonName } from '../../utils/personName';
import { TESSBIN_DEPARTMENTS } from '../../utils/tessbinDepartments';
import { DEFAULT_TRAINING_TITLES, TRAINING_TO_DEPARTMENT_MAP } from '../../utils/trainingTitles';
import CocPaymentFields from './CocPaymentFields';
import RegistrationImageField from './RegistrationImageField';
import useCocReceipt from './useCocReceipt';

const DEPARTMENTS = TESSBIN_DEPARTMENTS.filter((name) => name !== 'All Departments');
const SHIFTS = ['Morning', 'Afternoon', 'Night', 'Weekend', 'VIP'];
const READINESS = ['Not assessed', 'In preparation', 'Ready', 'Needs support', 'Not ready'];
const STATUSES = ['Active', 'Pending', 'Completed', 'Paused'];
const EDUCATION_TYPES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const FORM_ID = 'coc-register-student';

const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

// clientLocalId stays the same while the window is open, so saving again after a
// lost connection returns the first registration instead of adding a second one.
const newForm = () => ({
  clientLocalId: `coc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  firstName: '', lastName: '', grandfatherName: '', gender: '', phone: '', email: '',
  learningDepartment: '', program: '', preferredTimeSlot: 'Morning', readinessStatus: 'Not assessed',
  enrollmentDate: today(), trainingEndDate: '', examDate: '', status: 'Active',
  nationalIdFrontImage: '', nationalIdBackImage: '', passportPhoto: '', educationFile: '', educationFileName: '',
  cocPaymentStatus: 'Paid', cocPaymentBank: '', cocPaymentScreenshot: '',
  paymentOption: 'Full Payment', paymentBank: '', fsNumber: '', paymentScreenshot: '',
  notes: '',
});

const clean = (value) => (value || '').trim().replace(/\s+/g, ' ').toLowerCase();
const phoneKey = (value) => (value || '').replace(/\D/g, '').slice(-9);
const options = (values) => values.map((value) => <option key={value} value={value}>{value}</option>);

function Section({ title, children }) {
  return <Box><Heading as="h3" size="sm" mb={3}>{title}</Heading>{children}</Box>;
}

// Mounted only while open, so every opening starts with an empty form.
export default function TessbinCocRegisterStudent({ students, onRegistered, onClose }) {
  const [form, setForm] = useState(newForm);
  const [saving, setSaving] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const toast = useToast();
  const set = (name, value) => setForm((previous) => ({ ...previous, [name]: value }));
  const receipt = useCocReceipt({ disabled: saving, onLoaded: async (data) => set('cocPaymentScreenshot', await shrinkImage(data)) });
  const busy = saving || receipt.reading || readingFile;
  const showError = (description) => toast({ title: 'Student not registered', description, status: 'error', duration: 5000, isClosable: true });
  const field = (name) => ({ value: form[name], isDisabled: saving, onChange: (event) => set(name, event.target.value) });
  const picture = (name, label) => <RegistrationImageField label={label} value={form[name]} disabled={saving} onChange={(value) => set(name, value)} />;
  const close = () => { if (!busy) onClose(); };

  const chooseTraining = (event) => {
    const program = event.target.value;
    setForm((previous) => ({ ...previous, program, learningDepartment: previous.learningDepartment || TRAINING_TO_DEPARTMENT_MAP[program] || '' }));
  };

  const chooseEducationFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const type = EDUCATION_TYPES[file.name.split('.').pop().toLowerCase()];
    if (!type || !file.size || file.size > 5 * 1024 * 1024 || file.name.length > 200) {
      toast({ title: 'Choose one PDF or Word file up to 5 MB', status: 'warning', duration: 4000, isClosable: true });
      return;
    }
    setReadingFile(true);
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read this file. Please try again.'));
        reader.readAsDataURL(file);
      });
      setForm((previous) => ({ ...previous, educationFile: `data:${type};base64,${data.split(',')[1]}`, educationFileName: file.name }));
    } catch (error) {
      toast({ title: error.message, status: 'error', duration: 4000, isClosable: true });
    } finally { setReadingFile(false); }
  };

  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (NAME_PART_FIELDS.some((name) => !form[name].trim())) { showError('Enter the first name, last name and grandfather name.'); return; }
    if (phoneKey(form.phone).length < 9) { showError('Enter a valid phone number.'); return; }
    if (!form.cocPaymentScreenshot) { showError('Add the COC payment slip.'); return; }
    const fullName = joinPersonName(form);
    const existing = students.find((student) => clean(student.fullName) === clean(fullName)
      && phoneKey(student.phone) === phoneKey(form.phone)
      && clean(student.learningDepartment) === clean(form.learningDepartment));
    if (existing) {
      showError(`${existing.fullName} is already in the list${existing.studentId ? ` (${existing.studentId})` : ''}. Search for the student and use Submit payment.`);
      return;
    }
    setSaving(true);
    try {
      const student = await createStudentRegistration(form);
      toast({ title: 'Student registered', description: `${student.fullName} — ${student.studentId}`, status: 'success', duration: 4000, isClosable: true });
      onRegistered(student);
    } catch (error) {
      showError(error.response?.data?.message || error.message);
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={close} size="4xl" scrollBehavior="inside" closeOnOverlayClick={false}>
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Register COC student</ModalHeader>
        <ModalCloseButton isDisabled={busy} />
        <ModalBody>
          <VStack as="form" id={FORM_ID} onSubmit={save} spacing={7} align="stretch">
            <Section title="Student">
              <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                <FormControl isRequired><FormLabel>First name</FormLabel><Input {...field('firstName')} maxLength={60} /></FormControl>
                <FormControl isRequired><FormLabel>Last name</FormLabel><Input {...field('lastName')} maxLength={60} /></FormControl>
                <FormControl isRequired><FormLabel>Grandfather name</FormLabel><Input {...field('grandfatherName')} maxLength={60} /></FormControl>
                <FormControl isRequired><FormLabel>Gender</FormLabel><Select {...field('gender')} placeholder="Select gender">{options(['Female', 'Male'])}</Select></FormControl>
                <FormControl isRequired><FormLabel>Phone number</FormLabel><Input type="tel" {...field('phone')} maxLength={30} placeholder="09..." /></FormControl>
                <FormControl isRequired><FormLabel>Email</FormLabel><Input type="email" {...field('email')} maxLength={200} /></FormControl>
              </SimpleGrid>
            </Section>

            <Section title="Training">
              <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                <FormControl><FormLabel>Training title</FormLabel><Select {...field('program')} onChange={chooseTraining} placeholder="Select training title">{options(DEFAULT_TRAINING_TITLES)}</Select></FormControl>
                <FormControl isRequired><FormLabel>Department</FormLabel><Select {...field('learningDepartment')} placeholder="Select department">{options(DEPARTMENTS)}</Select></FormControl>
                <FormControl><FormLabel>Shift</FormLabel><Select {...field('preferredTimeSlot')}>{options(SHIFTS)}</Select></FormControl>
                <FormControl><FormLabel>Readiness</FormLabel><Select {...field('readinessStatus')}>{options(READINESS)}</Select></FormControl>
                <FormControl><FormLabel>Enrollment date</FormLabel><Input type="date" {...field('enrollmentDate')} /></FormControl>
                <FormControl><FormLabel>Training end date</FormLabel><Input type="date" {...field('trainingEndDate')} /></FormControl>
                <FormControl><FormLabel>Exam date</FormLabel><Input type="date" {...field('examDate')} /></FormControl>
                <FormControl><FormLabel>Registration status</FormLabel><Select {...field('status')}>{options(STATUSES)}</Select></FormControl>
              </SimpleGrid>
            </Section>

            <Section title="COC payment">
              <VStack spacing={4} align="stretch" tabIndex={0} onPaste={receipt.pasteReceipt} _focus={{ outline: 'none' }}>
                <CocPaymentFields form={form} setForm={setForm} receipt={receipt} disabled={saving} showStatus={false} />
              </VStack>
            </Section>

            <Section title="Documents (optional)">
              <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
                {picture('nationalIdFrontImage', 'National ID (front)')}
                {picture('nationalIdBackImage', 'National ID (back)')}
                {picture('passportPhoto', 'Passport photo (3×4)')}
              </SimpleGrid>
              <FormControl mt={4}>
                <FormLabel>Education file</FormLabel>
                <Input type="file" accept=".pdf,.doc,.docx" onChange={chooseEducationFile} isDisabled={busy} p={1} />
                {form.educationFileName
                  ? <HStack mt={2}><Text fontSize="sm">{form.educationFileName}</Text><Button size="xs" variant="outline" colorScheme="red" isDisabled={busy} onClick={() => setForm((previous) => ({ ...previous, educationFile: '', educationFileName: '' }))}>Remove</Button></HStack>
                  : <Text fontSize="xs" mt={1}>One PDF or Word file, up to 5 MB.</Text>}
              </FormControl>
            </Section>

            <Section title="Training payment (optional)">
              <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} mb={4}>
                <FormControl><FormLabel>Payment option</FormLabel><Select {...field('paymentOption')}>{options(['Full Payment', 'Half Payment'])}</Select></FormControl>
                <FormControl><FormLabel>Bank</FormLabel><Select {...field('paymentBank')} placeholder="Select bank">{options(ETHIOPIAN_BANKS)}</Select></FormControl>
                <FormControl><FormLabel>FS number</FormLabel><Input {...field('fsNumber')} maxLength={100} /></FormControl>
              </SimpleGrid>
              {picture('paymentScreenshot', 'Training payment receipt')}
            </Section>

            <FormControl><FormLabel>Notes (optional)</FormLabel><Textarea {...field('notes')} maxLength={2000} rows={3} /></FormControl>
          </VStack>
        </ModalBody>
        <ModalFooter gap={3}><Button onClick={close} isDisabled={busy}>Cancel</Button><Button type="submit" form={FORM_ID} colorScheme="teal" isLoading={saving} isDisabled={receipt.reading || readingFile}>Register student</Button></ModalFooter>
      </ModalContent>
    </Modal>
  );
}
