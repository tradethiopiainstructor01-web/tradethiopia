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
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiCalendar, FiFolder } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { WORK_CATEGORIES } from '../utils/itCategories';
import { TeamPicker, describeAccess, saveProjectTeam, useProjectTeamOptions } from './ProjectTeamPicker';

const toDateInput = (value) => (value ? new Date(value).toISOString().slice(0, 10) : '');

const PROJECT_STATUSES = [
  { value: 'planning', label: 'Planning', color: 'gray' },
  { value: 'active', label: 'Active', color: 'green' },
  { value: 'completed', label: 'Completed', color: 'teal' },
  { value: 'archived', label: 'Archived', color: 'purple' },
];

export default function ProjectFormModal({ isOpen, project, onClose, onSaved }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const isEdit = Boolean(project?._id);

  const headerBg = useColorModeValue('#1a2e22', '#142319');
  const sectionBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState('planning');
  const [saving, setSaving] = useState(false);
  const [projectKey, setProjectKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);
  const [lead, setLead] = useState('');
  const [workCategory, setWorkCategory] = useState('');
  const [wipProgress, setWipProgress] = useState('');
  const [wipReview, setWipReview] = useState('');
  const [memberIds, setMemberIds] = useState([]);
  const fieldBg = useColorModeValue('white', 'gray.800');
  const teamOptions = useProjectTeamOptions();
  const leadOptions = teamOptions.map((u) => u.fullName || u.name || u.username).filter(Boolean).sort();
  const suggestKey = (value) => {
    const words = String(value).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    if (words.length === 0) return '';
    if (words.length === 1) return words[0].replace(/[^A-Z]/g, '').slice(0, 3);
    return words.map((w) => w[0]).join('').replace(/[^A-Z]/g, '').slice(0, 5);
  };

  useEffect(() => {
    if (isOpen) {
      setName(project?.name || '');
      setDescription(project?.description || '');
      setStartDate(toDateInput(project?.startDate));
      setEndDate(toDateInput(project?.endDate));
      setStatus(project?.status || 'planning');
      setProjectKey(project?.key || '');
      setKeyTouched(false);
      setLead(project?.lead || '');
      setWorkCategory(project?.workCategory || '');
      setWipProgress(project?.wipLimits?.in_progress ? String(project.wipLimits.in_progress) : '');
      setWipReview(project?.wipLimits?.review ? String(project.wipLimits.review) : '');
      setMemberIds((project?.members || []).map((m) => String(m.user)).filter(Boolean));
    }
    // Only when the form opens: a background refresh must not wipe what is being typed.
  }, [isOpen, project?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!name.trim()) {
      toast({ title: 'Project name is required', status: 'error', duration: 2500 });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        status,
        lead,
        workCategory,
        wipLimits: { in_progress: Number(wipProgress) || 0, review: Number(wipReview) || 0 },
        ...(isEdit ? {} : { key: projectKey, memberIds }),
      };
      const base = import.meta.env.VITE_API_URL;
      let access = '';
      if (isEdit) {
        await axios.put(`${base}/api/it-projects/${project._id}`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const before = (project?.members || []).map((m) => String(m.user)).sort().join(',');
        if ([...memberIds].sort().join(',') !== before) {
          const res = await saveProjectTeam(token, project._id, memberIds);
          access = describeAccess(res.github, res.repo);
        }
      } else {
        await axios.post(`${base}/api/it-projects`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (memberIds.length) access = 'Link a GitHub repository in the Code tab and the team gets access automatically.';
      }
      toast({ title: isEdit ? 'Project updated' : 'Project created', description: access || undefined, status: 'success', duration: access ? 8000 : 2500, isClosable: true });
      onSaved?.();
      onClose();
    } catch (err) {
      toast({ title: 'Could not save project', description: err?.response?.data?.message, status: 'error' });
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
              <Icon as={FiFolder} boxSize={4} />
            </Flex>
            <Box>
              <Text fontSize="sm" fontWeight="700" lineHeight="1.2">
                {isEdit ? 'Edit Project' : 'New IT Project'}
              </Text>
              <Text fontSize="11px" color="whiteAlpha.700" fontWeight="400" mt={0.5}>
                {isEdit ? 'Update project scope, timeline, and delivery status' : 'Define scope, schedule, and status to organize sprints'}
              </Text>
            </Box>
          </HStack>
        </DrawerHeader>

        <DrawerBody p={{ base: 3.5, md: 5 }}>
          <Stack spacing={3.5}>
            <Box p={3.5} bg={sectionBg} borderRadius="xl" border="1px solid" borderColor={borderColor}>
              <Text fontSize="10px" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={mutedColor} mb={2.5}>
                Project Details
              </Text>
              <Stack spacing={3}>
                <FormControl isRequired>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Project Name</FormLabel>
                  <Input
                    size="sm"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!isEdit && !keyTouched) setProjectKey(suggestKey(e.target.value));
                    }}
                    placeholder="e.g. Core Infrastructure Upgrade"
                    borderRadius="lg"
                    bg={useColorModeValue('white', 'gray.800')}
                  />
                </FormControl>
                <SimpleGrid columns={2} spacing={3}>
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" mb={1}>Key</FormLabel>
                    <Input
                      size="sm"
                      value={projectKey}
                      isDisabled={isEdit}
                      onChange={(e) => { setKeyTouched(true); setProjectKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)); }}
                      placeholder="e.g. TEP"
                      borderRadius="lg"
                      bg={fieldBg}
                      fontWeight="700"
                    />
                    <Text fontSize="10px" color={mutedColor} mt={1}>
                      {isEdit ? 'Issue keys use this prefix.' : `Issues will be ${projectKey || 'KEY'}-1, ${projectKey || 'KEY'}-2...`}
                    </Text>
                  </FormControl>
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" mb={1}>Project lead</FormLabel>
                    <Select size="sm" value={lead} onChange={(e) => setLead(e.target.value)} placeholder="No lead" borderRadius="lg" bg={fieldBg}>
                      {leadOptions.map((n) => <option key={n} value={n}>{n}</option>)}
                    </Select>
                  </FormControl>
                </SimpleGrid>
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Team ({memberIds.length})</FormLabel>
                  <Box border="1px solid" borderColor={borderColor} borderRadius="lg" bg={fieldBg} py={1}>
                    <TeamPicker value={memberIds} onChange={setMemberIds} maxH="220px" />
                  </Box>
                  <Text fontSize="11px" color="gray.500" mt={1}>Members with a GitHub username on their profile get access to the project&apos;s repository automatically.</Text>
                </FormControl>
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Business area (for reports)</FormLabel>
                  <Select size="sm" value={workCategory} onChange={(e) => setWorkCategory(e.target.value)} placeholder="Choose an area" borderRadius="lg" bg={fieldBg}>
                    {WORK_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </Select>
                  <Text fontSize="11px" color="gray.500" mt={1}>All issues in this project count toward this area unless an issue sets its own.</Text>
                </FormControl>
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Description & Objectives</FormLabel>
                  <Textarea
                    size="sm"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    placeholder="Summarize deliverables, stakeholders, and technical goals..."
                    borderRadius="lg"
                    bg={useColorModeValue('white', 'gray.800')}
                  />
                </FormControl>
              </Stack>
            </Box>

            <Box p={3.5} bg={sectionBg} borderRadius="xl" border="1px solid" borderColor={borderColor}>
              <HStack spacing={1.5} mb={2.5}>
                <Icon as={FiCalendar} color={mutedColor} boxSize={3} />
                <Text fontSize="10px" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={mutedColor}>
                  Timeline & Status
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
                    <FormLabel fontSize="xs" fontWeight="600" mb={1}>Target End Date</FormLabel>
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
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Lifecycle Status</FormLabel>
                  <SimpleGrid columns={2} spacing={2}>
                    {PROJECT_STATUSES.map((opt) => {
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
            <Box p={3.5} bg={sectionBg} borderRadius="xl" border="1px solid" borderColor={borderColor}>
              <Text fontSize="10px" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={mutedColor} mb={1}>
                Board WIP limits
              </Text>
              <Text fontSize="11px" color={mutedColor} mb={2.5}>
                Flags a board column when it holds more issues than this. Leave blank for no limit.
              </Text>
              <SimpleGrid columns={2} spacing={3}>
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>In Progress max</FormLabel>
                  <Input size="sm" type="number" min={0} value={wipProgress} onChange={(e) => setWipProgress(e.target.value)} borderRadius="lg" bg={fieldBg} placeholder="e.g. 5" />
                </FormControl>
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>In Review max</FormLabel>
                  <Input size="sm" type="number" min={0} value={wipReview} onChange={(e) => setWipReview(e.target.value)} borderRadius="lg" bg={fieldBg} placeholder="e.g. 3" />
                </FormControl>
              </SimpleGrid>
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
            {isEdit ? 'Save changes' : 'Create project'}
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
