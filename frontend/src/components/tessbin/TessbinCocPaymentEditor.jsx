import { useState } from 'react';
import { Button, Modal, ModalBody, ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalOverlay, VStack, useToast } from '@chakra-ui/react';
import { FiEdit } from 'react-icons/fi';
import { getStudentRegistrationById, updateStudentCocPayment } from '../../services/studentRegistrationService';
import CocPaymentFields from './CocPaymentFields';
import useCocReceipt from './useCocReceipt';

// `compact` is the small in-row button; it opens an unpaid student with Paid already selected.
export default function TessbinCocPaymentEditor({ student, onSaved, compact = false }) {
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const isPaid = (student.cocPaymentStatus || '').toLowerCase() === 'paid';
  const showError = (error) => toast({ title: 'COC payment update failed', description: error.response?.data?.message || error.message, status: 'error', duration: 4000, isClosable: true });
  const open = async () => {
    setLoading(true);
    try {
      const detail = await getStudentRegistrationById(student._id || student.id);
      setForm({ cocPaymentStatus: compact ? 'Paid' : detail.cocPaymentStatus || 'Unpaid', cocPaymentBank: detail.cocPaymentBank || '', cocPaymentScreenshot: detail.cocPaymentScreenshot || '' });
    } catch (error) { showError(error); }
    finally { setLoading(false); }
  };
  const receipt = useCocReceipt({ disabled: saving, onLoaded: (data) => setForm((previous) => previous && { ...previous, cocPaymentScreenshot: data }) });
  const { reading } = receipt;
  const close = () => { if (!saving && !reading) setForm(null); };
  const save = async () => {
    if (form.cocPaymentStatus === 'Paid' && (!form.cocPaymentBank || !form.cocPaymentScreenshot)) {
      showError(new Error('Select the bank and add the payment slip.'));
      return;
    }
    setSaving(true);
    try {
      const updated = await updateStudentCocPayment(student._id || student.id, form);
      onSaved(updated);
      setForm(null);
      toast({ title: 'COC payment saved', status: 'success', duration: 3000, isClosable: true });
    } catch (error) { showError(error); }
    finally { setSaving(false); }
  };
  return (
    <>
      {compact
        ? <Button size="xs" colorScheme="teal" variant={isPaid ? 'outline' : 'solid'} isLoading={loading} onClick={open} aria-label={`${isPaid ? 'Edit' : 'Submit'} COC payment for ${student.fullName || 'student'}`}>{isPaid ? 'Edit payment' : 'Submit payment'}</Button>
        : <Button size="sm" colorScheme="teal" leftIcon={<FiEdit />} isLoading={loading} onClick={open} mb={4}>Add / Edit COC payment</Button>}
      <Modal isOpen={Boolean(form)} onClose={close} size="lg" scrollBehavior="inside" closeOnOverlayClick={!saving && !reading}>
        <ModalOverlay />
        <ModalContent onPaste={receipt.pasteReceipt}>
          <ModalHeader>COC payment — {student.fullName}</ModalHeader>
          <ModalCloseButton isDisabled={saving || reading} />
          <ModalBody>
            {form && <VStack spacing={4} align="stretch">
              <CocPaymentFields form={form} setForm={setForm} receipt={receipt} disabled={saving} />
            </VStack>}
          </ModalBody>
          <ModalFooter gap={3}><Button onClick={close} isDisabled={saving || reading}>Cancel</Button><Button colorScheme="teal" onClick={save} isLoading={saving} isDisabled={reading}>Save COC payment</Button></ModalFooter>
        </ModalContent>
      </Modal>
    </>
  );
}
