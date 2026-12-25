import { useState } from 'react';
import {
  Box, Button, Flex, FormControl, FormErrorMessage, FormLabel, Input, Modal, ModalBody, ModalContent,
  ModalFooter, ModalHeader, ModalOverlay, Text, Textarea, useToast,
} from '@chakra-ui/react';
import axiosInstance from '../../services/axiosInstance';

const ETHIOPIA_OFFSET = 3 * 60 * 60 * 1000;
const today = () => new Date(Date.now() + ETHIOPIA_OFFSET).toISOString().slice(0, 10);
const NOTE_LIMIT = 500;

export const resignedOn = (value) => new Date(value).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Addis_Ababa',
});

const reason = (error, fallback) => error?.response?.data?.message || fallback;

// Records the day someone resigned. The account then becomes inactive.
const ResignationPanel = ({ user, onChanged }) => {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const dateProblem = !date ? 'Choose the last working day.' : date > today() ? 'The date cannot be in the future.' : '';
  const name = user.fullName || user.username || 'this person';

  const start = () => {
    setDate(today());
    setNote('');
    setOpen(true);
  };

  const save = async () => {
    if (dateProblem || note.length > NOTE_LIMIT) return;
    setSaving(true);
    try {
      const { data } = await axiosInstance.put(`/users/${user._id}/resignation`, { date, note });
      toast({ title: `${name} is marked as resigned`, description: 'The account is now inactive.', status: 'success' });
      setOpen(false);
      onChanged(data.data);
    } catch (error) {
      toast({ title: 'Could not save the resignation', description: reason(error, 'Please try again.'), status: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const undo = async () => {
    if (!window.confirm(`Undo the resignation of ${name}? The account stays inactive until you activate it.`)) return;
    setSaving(true);
    try {
      const { data } = await axiosInstance.delete(`/users/${user._id}/resignation`);
      toast({ title: 'Resignation undone', status: 'info' });
      onChanged(data.data);
    } catch (error) {
      toast({ title: 'Could not undo the resignation', description: reason(error, 'Please try again.'), status: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      {user.resignedAt ? (
        <Box bg="orange.50" borderRadius="md" px={3} py={2}>
          <Flex justify="space-between" align="center" gap={2}>
            <Box>
              <Text fontWeight="700" color="orange.700">Resigned on {resignedOn(user.resignedAt)}</Text>
              {user.resignationNote && <Text fontSize="xs" color="gray.600">{user.resignationNote}</Text>}
            </Box>
            <Button size="xs" variant="ghost" colorScheme="orange" onClick={undo} isLoading={saving}>Undo</Button>
          </Flex>
        </Box>
      ) : (
        <Flex justify="space-between" align="center">
          <Text color="gray.500" fontWeight="600">Resignation</Text>
          <Button size="xs" variant="outline" colorScheme="orange" onClick={start}>Mark as resigned</Button>
        </Flex>
      )}

      <Modal isOpen={open} onClose={() => !saving && setOpen(false)} isCentered size="sm">
        <ModalOverlay />
        <ModalContent mx={3}>
          <ModalHeader fontSize="md">Mark {name} as resigned</ModalHeader>
          <ModalBody>
            <Text fontSize="sm" color="gray.600" mb={4}>
              The account becomes inactive. Their records and history stay. You can undo this later.
            </Text>
            <FormControl isInvalid={Boolean(dateProblem)} mb={3}>
              <FormLabel fontSize="sm" mb={1}>Last working day</FormLabel>
              <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
              <FormErrorMessage>{dateProblem}</FormErrorMessage>
            </FormControl>
            <FormControl isInvalid={note.length > NOTE_LIMIT}>
              <FormLabel fontSize="sm" mb={1}>Note (optional)</FormLabel>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="For example: resignation letter received" />
              <FormErrorMessage>Keep the note under {NOTE_LIMIT} characters.</FormErrorMessage>
            </FormControl>
          </ModalBody>
          <ModalFooter gap={2}>
            <Button variant="ghost" onClick={() => setOpen(false)} isDisabled={saving}>Cancel</Button>
            <Button colorScheme="orange" onClick={save} isLoading={saving} isDisabled={Boolean(dateProblem) || note.length > NOTE_LIMIT}>
              Mark as resigned
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
};

export default ResignationPanel;
