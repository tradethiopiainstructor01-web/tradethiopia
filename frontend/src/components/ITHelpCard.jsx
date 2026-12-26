import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Collapse,
  Flex,
  FormControl,
  FormLabel,
  HStack,
  Icon,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  SimpleGrid,
  Text,
  Textarea,
  VStack,
  useColorModeValue,
  useDisclosure,
  useToast,
} from '@chakra-ui/react';
import { FiChevronDown, FiChevronUp, FiCpu, FiSend } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../store/user';
import { PRIORITY_OPTIONS, REQUEST_TYPES, REQUEST_TYPE_BY_ID } from '../pages/it/utils/itRequests';

const BRAND = '#2d6a4f';

const progressOf = (r) => {
  if (r.intakeStatus === 'declined') return { label: 'Declined', color: 'red' };
  if (r.intakeStatus === 'new') return { label: 'Waiting for IT', color: 'orange' };
  if (r.status === 'done' || ['completed', 'approved'].includes(r.workflowStatus)) return { label: 'Done', color: 'green' };
  if (['in_progress', 'submitted'].includes(r.workflowStatus)) return { label: 'Being worked on', color: 'blue' };
  return { label: 'Accepted', color: 'teal' };
};

// "Need IT help?" — any employee asks IT for something and follows its progress.
export default function ITHelpCard() {
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const toast = useToast();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [mine, setMine] = useState([]);
  const [showMine, setShowMine] = useState(false);
  const [form, setForm] = useState({ title: '', details: '', requestType: 'problem', priority: 'normal' });
  const [sending, setSending] = useState(false);
  const bg = useColorModeValue('green.50', 'whiteAlpha.100');
  const border = useColorModeValue('green.100', 'whiteAlpha.200');
  const muted = useColorModeValue('gray.600', 'gray.400');
  const optionBorder = useColorModeValue('gray.200', 'gray.600');
  const headers = { Authorization: `Bearer ${token}` };

  const load = useCallback(() => {
    if (!token) return;
    axios.get(`${import.meta.env.VITE_API_URL}/api/it/requests/mine`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => setMine(r.data?.data || []))
      .catch(() => {});
  }, [token]);
  useEffect(load, [load]);

  const submit = async () => {
    setSending(true);
    try {
      await axios.post(`${import.meta.env.VITE_API_URL}/api/it/requests`, form, { headers });
      toast({ status: 'success', title: 'Request sent to IT', description: 'You can follow its progress here.', duration: 3000 });
      setForm({ title: '', details: '', requestType: 'problem', priority: 'normal' });
      onClose();
      setShowMine(true);
      load();
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    } finally {
      setSending(false);
    }
  };

  if (!token) return null;
  const openCount = mine.filter((r) => !['Done', 'Declined'].includes(progressOf(r).label)).length;

  return (
    <Box bg={bg} border="1px solid" borderColor={border} borderRadius="xl" p={4} mb={6}>
      <Flex align="center" gap={3} flexWrap="wrap">
        <Icon as={FiCpu} boxSize={6} color={BRAND} />
        <Box flex="1" minW="200px">
          <Text fontWeight="800">Need IT help?</Text>
          <Text fontSize="13px" color={muted}>Report a problem, ask for access or a device, or request a new feature.</Text>
        </Box>
        {mine.length > 0 && (
          <Button size="sm" variant="ghost" rightIcon={showMine ? <FiChevronUp /> : <FiChevronDown />} onClick={() => setShowMine((v) => !v)}>
            My IT requests{openCount ? ` (${openCount} open)` : ''}
          </Button>
        )}
        <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} leftIcon={<FiSend />} onClick={onOpen}>Ask IT</Button>
      </Flex>

      <Collapse in={showMine} animateOpacity>
        <VStack align="stretch" spacing={1} mt={3}>
          {mine.map((r) => {
            const p = progressOf(r);
            return (
              <HStack key={r._id} fontSize="13px" px={2} py={1.5} borderRadius="md">
                <Text w="22px">{REQUEST_TYPE_BY_ID[r.requestType]?.emoji || '💬'}</Text>
                <Box flex="1" minW={0}>
                  <Text noOfLines={1} fontWeight="600">{r.title}</Text>
                  <Text fontSize="11px" color={muted} noOfLines={1}>
                    {new Date(r.requestedAt).toLocaleDateString()}
                    {r.assignedTo?.[0] && r.intakeStatus !== 'declined' ? ` · handled by ${r.assignedTo[0]}` : ''}
                    {r.declineReason ? ` · ${r.declineReason}` : ''}
                  </Text>
                </Box>
                <Badge colorScheme={p.color} fontSize="10px">{p.label}</Badge>
              </HStack>
            );
          })}
        </VStack>
      </Collapse>

      <Modal isOpen={isOpen} onClose={onClose} size="lg">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Ask IT</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <VStack align="stretch" spacing={4}>
              <FormControl>
                <FormLabel fontSize="13px">What do you need?</FormLabel>
                <SimpleGrid columns={{ base: 2, md: 3 }} spacing={2}>
                  {REQUEST_TYPES.map((t) => (
                    <Box key={t.id} as="button" type="button" p={2} borderRadius="lg" border="2px solid" textAlign="left" fontSize="12px"
                      borderColor={form.requestType === t.id ? BRAND : optionBorder} onClick={() => setForm((f) => ({ ...f, requestType: t.id }))}>
                      {t.emoji} {t.label}
                    </Box>
                  ))}
                </SimpleGrid>
              </FormControl>
              <FormControl isRequired>
                <FormLabel fontSize="13px">Short title</FormLabel>
                <Input value={form.title} maxLength={140} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. Printer on 2nd floor is not printing" />
              </FormControl>
              <FormControl>
                <FormLabel fontSize="13px">Details</FormLabel>
                <Textarea value={form.details} onChange={(e) => setForm((f) => ({ ...f, details: e.target.value }))} placeholder="What happened, since when, any error message…" rows={4} />
              </FormControl>
              <FormControl>
                <FormLabel fontSize="13px">How urgent?</FormLabel>
                <SimpleGrid columns={{ base: 2, md: 4 }} spacing={2}>
                  {PRIORITY_OPTIONS.map((p) => (
                    <Box key={p.id} as="button" type="button" p={2} borderRadius="lg" border="2px solid" textAlign="left"
                      borderColor={form.priority === p.id ? BRAND : optionBorder} onClick={() => setForm((f) => ({ ...f, priority: p.id }))}>
                      <Text fontSize="12px" fontWeight="700">{p.label}</Text>
                      <Text fontSize="10px" color={muted}>{p.hint}</Text>
                    </Box>
                  ))}
                </SimpleGrid>
              </FormControl>
            </VStack>
          </ModalBody>
          <ModalFooter>
            <Button variant="ghost" mr={2} onClick={onClose}>Cancel</Button>
            <Button bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={sending} isDisabled={!form.title.trim()} onClick={submit}>Send to IT</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
}
