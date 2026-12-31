import { useState } from 'react';
import { Button, FormControl, FormLabel, Input, Modal, ModalBody, ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalOverlay, Select, SimpleGrid, VStack, useToast } from '@chakra-ui/react';
import { FiUserPlus } from 'react-icons/fi';
import { createStudentRegistration } from '../../services/studentRegistrationService';
import { TESSBIN_DEPARTMENTS } from '../../utils/tessbinDepartments';
import CocPaymentFields from './CocPaymentFields';
import useCocReceipt from './useCocReceipt';

const DEPARTMENTS = TESSBIN_DEPARTMENTS.filter((name) => name !== 'All Departments');
const SHIFTS = ['Morning', 'Afternoon', 'Night', 'Weekend', 'VIP'];
const FORM_ID = 'coc-register-student';

// clientLocalId stays the same while the window is open, so saving again after a
// lost connection returns the first registration instead of adding a second one.
const newForm = () => ({
  clientLocalId: `coc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  fullName: '', gender: '', phone: '', email: '', learningDepartment: '', preferredTimeSlot: 'Morning',
  cocPaymentStatus: 'Unpaid', cocPaymentBank: '', cocPaymentScreenshot: '',
});

const clean = (value) => (value || '').trim().replace(/\s+/g, ' ').toLowerCase();
const phoneKey = (value) => (value || '').replace(/\D/g, '').slice(-9);

export default function TessbinCocRegisterStudent({ students, onRegistered }) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const receipt = useCocReceipt({ disabled: saving, onLoaded: (data) => setForm((previous) => previous && { ...previous, cocPaymentScreenshot: data }) });
  const busy = saving || receipt.reading;
  const showError = (description) => toast({ title: 'Student not registered', description, status: 'error', duration: 5000, isClosable: true });
  const field = (name) => ({ value: form[name], isDisabled: saving, onChange: (event) => setForm({ ...form, [name]: event.target.value }) });
  const close = () => { if (!busy) setForm(null); };

  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!form.fullName.trim()) { showError('Enter the full name.'); return; }
    if (phoneKey(form.phone).length < 9) { showError('Enter a valid phone number.'); return; }
    const existing = students.find((student) => clean(student.fullName) === clean(form.fullName)
      && phoneKey(student.phone) === phoneKey(form.phone)
      && clean(student.learningDepartment) === clean(form.learningDepartment));
    if (existing) {
      showError(`${existing.fullName} is already in the list${existing.studentId ? ` (${existing.studentId})` : ''}. Search for the student and use Submit payment.`);
      return;
    }
    setSaving(true);
    try {
      const student = await createStudentRegistration(form);
      onRegistered(student);
      setForm(null);
      toast({ title: 'Student registered', description: `${student.fullName} — ${student.studentId}`, status: 'success', duration: 4000, isClosable: true });
    } catch (error) { showError(error.response?.data?.message || error.message); }
    finally { setSaving(false); }
  };

  return (
    <>
      <Button size="sm" leftIcon={<FiUserPlus />} bg="#10B981" color="white" _hover={{ bg: '#059669' }} fontWeight="800" onClick={() => setForm(newForm())}>
        Register COC student
      </Button>
      <Modal isOpen={Boolean(form)} onClose={close} size="xl" scrollBehavior="inside" closeOnOverlayClick={false}>
        <ModalOverlay />
        <ModalContent onPaste={receipt.pasteReceipt}>
          <ModalHeader>Register COC student</ModalHeader>
          <ModalCloseButton isDisabled={busy} />
          <ModalBody>
            {form && <VStack as="form" id={FORM_ID} onSubmit={save} spacing={4} align="stretch">
              <FormControl isRequired><FormLabel>Full name</FormLabel><Input {...field('fullName')} maxLength={200} placeholder="First, father and grandfather name" /></FormControl>
              <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={4}>
                <FormControl isRequired><FormLabel>Gender</FormLabel><Select {...field('gender')} placeholder="Select gender"><option value="Female">Female</option><option value="Male">Male</option></Select></FormControl>
                <FormControl isRequired><FormLabel>Phone number</FormLabel><Input type="tel" {...field('phone')} maxLength={30} placeholder="09..." /></FormControl>
                <FormControl isRequired><FormLabel>Department</FormLabel><Select {...field('learningDepartment')} placeholder="Select department">{DEPARTMENTS.map((name) => <option key={name} value={name}>{name}</option>)}</Select></FormControl>
                <FormControl><FormLabel>Shift</FormLabel><Select {...field('preferredTimeSlot')}>{SHIFTS.map((name) => <option key={name} value={name}>{name}</option>)}</Select></FormControl>
              </SimpleGrid>
              <FormControl><FormLabel>Email (optional)</FormLabel><Input type="email" {...field('email')} maxLength={200} /></FormControl>
              <CocPaymentFields form={form} setForm={setForm} receipt={receipt} disabled={saving} />
            </VStack>}
          </ModalBody>
          <ModalFooter gap={3}><Button onClick={close} isDisabled={busy}>Cancel</Button><Button type="submit" form={FORM_ID} colorScheme="teal" isLoading={saving} isDisabled={receipt.reading}>Register student</Button></ModalFooter>
        </ModalContent>
      </Modal>
    </>
  );
}
