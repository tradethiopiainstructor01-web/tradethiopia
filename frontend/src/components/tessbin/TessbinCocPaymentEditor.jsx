import { useState } from 'react';
import { Button, FormControl, FormLabel, Image, Input, Modal, ModalBody, ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalOverlay, Select, Text, VStack, useToast } from '@chakra-ui/react';
import { FiClipboard, FiEdit } from 'react-icons/fi';
import { getStudentRegistrationById, updateStudentCocPayment } from '../../services/studentRegistrationService';
import ETHIOPIAN_BANKS from '../../utils/ethiopianBanks';

// `compact` is the small in-row button; it opens an unpaid student with Paid already selected.
export default function TessbinCocPaymentEditor({ student, onSaved, compact = false }) {
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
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
  const loadReceipt = async (file) => {
    if (!file || saving || reading) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      showError(new Error('Choose a JPEG, PNG or WEBP receipt up to 5 MB.'));
      return;
    }
    setReading(true);
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read the receipt. Please try again.'));
        reader.readAsDataURL(file);
      });
      setForm((previous) => ({ ...previous, cocPaymentScreenshot: data }));
    } catch (error) { showError(error); }
    finally { setReading(false); }
  };
  const upload = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    loadReceipt(file);
  };
  // Ctrl+V anywhere in the window; pasted text is left alone.
  const pasteReceipt = (event) => {
    const image = [...(event.clipboardData?.files || [])].find((file) => file.type.startsWith('image/'));
    if (!image) return;
    event.preventDefault();
    loadReceipt(image);
  };
  const pasteFromClipboard = async () => {
    let image;
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((value) => value.startsWith('image/'));
        if (type) { image = await item.getType(type); break; }
      }
    } catch {
      toast({ title: 'Press Ctrl+V to paste', description: 'The browser blocked the button. Press Ctrl+V in this window instead.', status: 'info', duration: 4000, isClosable: true });
      return;
    }
    if (image) loadReceipt(image);
    else toast({ title: 'No image to paste', description: 'Copy the receipt image first, then paste it here.', status: 'warning', duration: 4000, isClosable: true });
  };
  const close = () => { if (!saving && !reading) setForm(null); };
  const save = async () => {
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
        <ModalContent onPaste={pasteReceipt}>
          <ModalHeader>COC payment — {student.fullName}</ModalHeader>
          <ModalCloseButton isDisabled={saving || reading} />
          <ModalBody>
            {form && <VStack spacing={4} align="stretch">
              <FormControl><FormLabel>COC payment status</FormLabel><Select value={form.cocPaymentStatus} isDisabled={saving} onChange={(event) => setForm({ ...form, cocPaymentStatus: event.target.value })}><option value="Unpaid">Unpaid</option><option value="Paid">Paid</option></Select></FormControl>
              <FormControl><FormLabel>COC payment bank</FormLabel><Select value={form.cocPaymentBank} isDisabled={saving} onChange={(event) => setForm({ ...form, cocPaymentBank: event.target.value })}><option value="">Select bank</option>{ETHIOPIAN_BANKS.map((bank) => <option key={bank} value={bank}>{bank}</option>)}{form.cocPaymentBank && !ETHIOPIAN_BANKS.includes(form.cocPaymentBank) && <option value={form.cocPaymentBank}>{form.cocPaymentBank}</option>}</Select></FormControl>
              <FormControl><FormLabel>COC payment receipt</FormLabel><Input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} isDisabled={saving || reading} p={1} /><Button mt={2} size="sm" variant="outline" leftIcon={<FiClipboard />} onClick={pasteFromClipboard} isDisabled={saving || reading}>Paste image</Button><Text fontSize="xs" mt={1}>Choose a file, or copy the image and press Ctrl+V. One JPEG, PNG or WEBP image, up to 5 MB.</Text></FormControl>
              {reading && <Text>Reading receipt...</Text>}
              {form.cocPaymentScreenshot && <><Image src={form.cocPaymentScreenshot} alt="COC payment receipt" maxH="240px" objectFit="contain" /><Button variant="outline" colorScheme="red" size="sm" isDisabled={saving || reading} onClick={() => setForm({ ...form, cocPaymentScreenshot: '' })}>Remove receipt</Button></>}
            </VStack>}
          </ModalBody>
          <ModalFooter gap={3}><Button onClick={close} isDisabled={saving || reading}>Cancel</Button><Button colorScheme="teal" onClick={save} isLoading={saving} isDisabled={reading}>Save COC payment</Button></ModalFooter>
        </ModalContent>
      </Modal>
    </>
  );
}
