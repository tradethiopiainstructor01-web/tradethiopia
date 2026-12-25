import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  FormControl,
  FormLabel,
  HStack,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Select,
  SimpleGrid,
  Stat,
  StatLabel,
  StatNumber,
  Text,
  Textarea,
  useToast,
} from '@chakra-ui/react';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { isCompletedTask } from '../utils/itProject';
import { sumPoints } from '../utils/itIssue';

const toDateInput = (value) => (value ? new Date(value).toISOString().slice(0, 10) : '');
const addDays = (dateStr, days) => {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return toDateInput(d);
};
const BRAND = '#2d6a4f';

export function StartSprintModal({ sprint, sprintTasks = [], isOpen, onClose, onDone }) {
  const toast = useToast();
  const token = useUserStore((s) => s.currentUser?.token);
  const [duration, setDuration] = useState('14');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [goal, setGoal] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !sprint) return;
    const start = toDateInput(sprint.startDate) || toDateInput(new Date());
    setStartDate(start);
    setEndDate(toDateInput(sprint.endDate) || addDays(start, 14));
    setDuration(sprint.endDate ? 'custom' : '14');
    setGoal(sprint.goal || '');
  }, [isOpen, sprint]);

  const changeDuration = (value) => {
    setDuration(value);
    if (value !== 'custom' && startDate) setEndDate(addDays(startDate, Number(value)));
  };

  const submit = async () => {
    setSaving(true);
    try {
      await axios.post(
        `${import.meta.env.VITE_API_URL}/api/it-projects/sprints/${sprint._id}/start`,
        { startDate, endDate, goal },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      toast({ title: `${sprint.name} started`, status: 'success', duration: 2500 });
      onDone?.();
      onClose();
    } catch (err) {
      toast({ title: 'Could not start sprint', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (!sprint) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} isCentered size="md">
      <ModalOverlay />
      <ModalContent borderRadius="xl">
        <ModalHeader fontSize="lg">Start sprint: {sprint.name}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <Text fontSize="sm" color="gray.500" mb={4}>
            {sprintTasks.length} issue{sprintTasks.length === 1 ? '' : 's'} ({sumPoints(sprintTasks)} story points) will be included in this sprint.
          </Text>
          <FormControl mb={3}>
            <FormLabel fontSize="sm">Duration</FormLabel>
            <Select size="sm" value={duration} onChange={(e) => changeDuration(e.target.value)}>
              <option value="7">1 week</option>
              <option value="14">2 weeks</option>
              <option value="21">3 weeks</option>
              <option value="28">4 weeks</option>
              <option value="custom">Custom</option>
            </Select>
          </FormControl>
          <SimpleGrid columns={2} spacing={3} mb={3}>
            <FormControl>
              <FormLabel fontSize="sm">Start date</FormLabel>
              <Input
                size="sm"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (duration !== 'custom') setEndDate(addDays(e.target.value, Number(duration)));
                }}
              />
            </FormControl>
            <FormControl>
              <FormLabel fontSize="sm">End date</FormLabel>
              <Input size="sm" type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setDuration('custom'); }} />
            </FormControl>
          </SimpleGrid>
          <FormControl>
            <FormLabel fontSize="sm">Sprint goal</FormLabel>
            <Textarea size="sm" rows={3} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="What should this sprint achieve?" />
          </FormControl>
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" mr={2} onClick={onClose}>Cancel</Button>
          <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} onClick={submit} isLoading={saving}>Start</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

export function CompleteSprintModal({ sprint, sprintTasks = [], otherSprints = [], isOpen, onClose, onDone }) {
  const toast = useToast();
  const token = useUserStore((s) => s.currentUser?.token);
  const [moveTo, setMoveTo] = useState('backlog');
  const [saving, setSaving] = useState(false);

  const done = useMemo(() => sprintTasks.filter(isCompletedTask), [sprintTasks]);
  const open = useMemo(() => sprintTasks.filter((t) => !isCompletedTask(t)), [sprintTasks]);
  const targets = otherSprints.filter((s) => s.status !== 'completed' && s._id !== sprint?._id);

  useEffect(() => { if (isOpen) setMoveTo('backlog'); }, [isOpen]);

  const submit = async () => {
    setSaving(true);
    try {
      const { data } = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/it-projects/sprints/${sprint._id}/complete`,
        { moveTo },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      toast({
        title: `${sprint.name} completed`,
        description: data?.moved ? `${data.moved} open issue(s) moved.` : 'All issues were done. 🎉',
        status: 'success',
        duration: 3500,
      });
      onDone?.();
      onClose();
    } catch (err) {
      toast({ title: 'Could not complete sprint', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (!sprint) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} isCentered size="md">
      <ModalOverlay />
      <ModalContent borderRadius="xl">
        <ModalHeader fontSize="lg">Complete {sprint.name}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <SimpleGrid columns={2} spacing={3} mb={4}>
            <Box p={3} borderRadius="lg" bg="green.50" _dark={{ bg: 'rgba(16,185,129,0.12)' }}>
              <Stat size="sm">
                <StatLabel>Completed issues</StatLabel>
                <StatNumber color="green.600">{done.length}</StatNumber>
                <Text fontSize="xs" color="gray.500">{sumPoints(done)} points</Text>
              </Stat>
            </Box>
            <Box p={3} borderRadius="lg" bg="orange.50" _dark={{ bg: 'rgba(251,146,60,0.12)' }}>
              <Stat size="sm">
                <StatLabel>Open issues</StatLabel>
                <StatNumber color="orange.500">{open.length}</StatNumber>
                <Text fontSize="xs" color="gray.500">{sumPoints(open)} points</Text>
              </Stat>
            </Box>
          </SimpleGrid>
          {open.length > 0 ? (
            <FormControl>
              <FormLabel fontSize="sm">Move open issues to</FormLabel>
              <Select size="sm" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                <option value="backlog">Backlog</option>
                {targets.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </Select>
            </FormControl>
          ) : (
            <Alert status="success" borderRadius="lg" fontSize="sm">
              <AlertIcon />
              Every issue in this sprint is done.
            </Alert>
          )}
        </ModalBody>
        <ModalFooter>
          <HStack>
            <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} onClick={submit} isLoading={saving}>Complete sprint</Button>
          </HStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
