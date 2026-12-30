import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerOverlay,
  Flex,
  FormControl,
  FormLabel,
  HStack,
  Icon,
  Input,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiCalendar, FiFlag } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';

const toDateInput = (value) => (value ? new Date(value).toISOString().slice(0, 10) : '');

const SPRINT_STATUSES = [
  { value: 'planned', label: 'Planned', color: 'gray' },
  { value: 'active', label: 'Active', color: 'green' },
  { value: 'completed', label: 'Completed', color: 'teal' },
];

export default function SprintFormModal({ isOpen, projectId, sprint, onClose, onSaved }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const isEdit = Boolean(sprint?._id);

  const headerBg = useColorModeValue('#1a2e22', '#142319');
  const sectionBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');

  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState('planned');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(sprint?.name || '');
      setGoal(sprint?.goal || '');
      setStartDate(toDateInput(sprint?.startDate));
      setEndDate(toDateInput(sprint?.endDate));
      setStatus(sprint?.status || 'planned');
    }
    // Only when the form opens: a background refresh must not wipe what is being typed.
  }, [isOpen, sprint?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!name.trim()) {
      toast({ title: 'Sprint name is required', status: 'error', duration: 2500 });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        goal,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        status,
      };
      const base = import.meta.env.VITE_API_URL;
      if (isEdit) {
        await axios.put(`${base}/api/it-projects/sprints/${sprint._id}`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
      } else {
        await axios.post(`${base}/api/it-projects/${projectId}/sprints`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      toast({ title: isEdit ? 'Sprint updated' : 'Sprint created', status: 'success', duration: 2500 });
      onSaved?.();
      onClose();
    } catch (err) {
      toast({ title: 'Could not save sprint', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer isOpen={isOpen} onClose={onClose} placement="right" size={{ base: 'full', sm: 'md' }}>
      <DrawerOverlay bg="blackAlpha.500" backdropFilter="blur(2px)" />
      <DrawerContent>
        <DrawerHeader bg={headerBg} color="white" py={3.5} px={5}>
          <DrawerCloseButton color="whiteAlpha.800" top={3} right={3} size="sm" />
          <HStack spacing={2.5}>
            <Flex boxSize="32px" borderRadius="lg" bg="#2d6a4f" align="center" justify="center" color="white" flexShrink={0}>
              <Icon as={FiFlag} boxSize={4} />
            </Flex>
            <Box>
              <Text fontSize="sm" fontWeight="700" lineHeight="1.2">
                {isEdit ? 'Edit Sprint' : 'Plan New Sprint'}
              </Text>
              <Text fontSize="11px" color="whiteAlpha.700" fontWeight="400" mt={0.5}>
                Set sprint goal, iteration dates, and execution status
              </Text>
            </Box>
          </HStack>
        </DrawerHeader>

        <DrawerBody p={{ base: 3.5, md: 5 }}>
          <Stack spacing={3.5}>
            <Box p={3.5} bg={sectionBg} borderRadius="xl" border="1px solid" borderColor={borderColor}>
              <Text fontSize="10px" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={mutedColor} mb={2.5}>
                Sprint Scope
              </Text>
              <Stack spacing={3}>
                <FormControl isRequired>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Sprint Name</FormLabel>
                  <Input
                    size="sm"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sprint 1 — Core API"
                    borderRadius="lg"
                    bg={useColorModeValue('white', 'gray.800')}
                  />
                </FormControl>
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Sprint Goal</FormLabel>
                  <Textarea
                    size="sm"
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    rows={3}
                    borderRadius="lg"
                    placeholder="What should this sprint achieve?"
                    bg={useColorModeValue('white', 'gray.800')}
                  />
                </FormControl>
              </Stack>
            </Box>

            <Box p={3.5} bg={sectionBg} borderRadius="xl" border="1px solid" borderColor={borderColor}>
              <HStack spacing={1.5} mb={2.5}>
                <Icon as={FiCalendar} color={mutedColor} boxSize={3} />
                <Text fontSize="10px" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={mutedColor}>
                  Schedule & Status
                </Text>
              </HStack>
              <Stack spacing={3}>
                <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={3}>
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" mb={1}>Start Date</FormLabel>
                    <Input
                      size="sm"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      borderRadius="lg"
                      bg={useColorModeValue('white', 'gray.800')}
                    />
                  </FormControl>
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" mb={1}>End Date</FormLabel>
                    <Input
                      size="sm"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      borderRadius="lg"
                      bg={useColorModeValue('white', 'gray.800')}
                    />
                  </FormControl>
                </SimpleGrid>

                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Sprint Status</FormLabel>
                  <SimpleGrid columns={3} spacing={2}>
                    {SPRINT_STATUSES.map((opt) => {
                      const active = status === opt.value;
                      return (
                        <Button
                          key={opt.value}
                          size="xs"
                          h="30px"
                          variant={active ? 'solid' : 'outline'}
                          colorScheme={active ? opt.color : 'gray'}
                          borderRadius="lg"
                          fontWeight="700"
                          onClick={() => setStatus(opt.value)}
                        >
                          {opt.label}
                        </Button>
                      );
                    })}
                  </SimpleGrid>
                </FormControl>
              </Stack>
            </Box>
          </Stack>
        </DrawerBody>

        <DrawerFooter borderTop="1px solid" borderColor={borderColor} px={5} py={3}>
          <Button size="sm" variant="ghost" mr={2} onClick={onClose} borderRadius="lg">
            Cancel
          </Button>
          <Button
            size="sm"
            bg="#2d6a4f"
            color="white"
            _hover={{ bg: '#3a7d5c' }}
            borderRadius="lg"
            fontWeight="700"
            onClick={submit}
            isLoading={saving}
          >
            {isEdit ? 'Save changes' : 'Create sprint'}
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
