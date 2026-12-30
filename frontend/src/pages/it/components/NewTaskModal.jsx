import React, { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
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
  Radio,
  RadioGroup,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  Wrap,
  WrapItem,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiCheck, FiCheckSquare, FiUsers } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { getTaskTitle, initialsFor } from '../utils/itProject';
import { ISSUE_TYPE_LIST, STORY_POINT_OPTIONS, getIssueKey, idOf } from '../utils/itIssue';
import { useITWorkspace } from '../ITWorkspaceContext';
import IssueTypeIcon from './IssueTypeIcon';
import { CATEGORY_BY_ID, WORK_CATEGORIES } from '../utils/itCategories';

import { useCanAssign } from '../utils/useCanAssign';
const displayNameForUser = (user = {}) => user.fullName || user.name || user.username || user.email || '';

const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low', color: 'gray' },
  { value: 'normal', label: 'Normal', color: 'blue' },
  { value: 'high', label: 'High', color: 'orange' },
  { value: 'urgent', label: 'Urgent', color: 'red' },
];

export default function NewTaskModal({
  isOpen,
  onClose,
  onCreated,
  defaultKind = 'project',
  projectId,
  sprintId,
  projects = [],
}) {
  const toast = useToast();
  const { currentUser, users } = useUserStore();
  const token = currentUser?.token;

  const headerBg = useColorModeValue('#1a2e22', '#142319');
  const sectionBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const inputBg = useColorModeValue('white', 'gray.800');
  const chipSelectedBg = useColorModeValue('green.50', 'rgba(45,106,79,0.28)');

  const isQuick = defaultKind === 'quick';

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('normal');
  const [dueDate, setDueDate] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState(projectId || '');
  const [assignedTo, setAssignedTo] = useState([]);
  const [onePerPerson, setOnePerPerson] = useState(false);
  const [issueType, setIssueType] = useState('story');
  const [storyPoints, setStoryPoints] = useState('');
  const [labels, setLabels] = useState('');
  const [epicId, setEpicId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [estimate, setEstimate] = useState('');
  const [saving, setSaving] = useState(false);
  const [workCategory, setWorkCategory] = useState('');
  const ws = useITWorkspace();
  const effectiveProjectId = projectId || selectedProjectId;
  const epicOptions = useMemo(() => (
    (ws.tasks || []).filter((t) => t.issueType === 'epic' && effectiveProjectId && idOf(t.project) === idOf(effectiveProjectId))
  ), [ws.tasks, effectiveProjectId]);

  useEffect(() => {
    if (isOpen) {
      setSelectedProjectId(projectId || '');
      setWorkCategory('');
    }
  }, [isOpen, projectId]);

  const projectCategory = useMemo(() => {
    if (isQuick || !effectiveProjectId) return '';
    const p = (ws.projects?.length ? ws.projects : projects).find((x) => idOf(x._id) === idOf(effectiveProjectId));
    return p?.workCategory || '';
  }, [isQuick, effectiveProjectId, ws.projects, projects]);

  const canAssign = useCanAssign();
  const teamOptions = useMemo(() => (
    (users || [])
      .filter(canAssign)
      .map((u) => displayNameForUser(u).trim())
      .filter(Boolean)
      .sort()
  ), [users, canAssign]);

  const reset = () => {
    setTitle('');
    setDescription('');
    setPriority('normal');
    setDueDate('');
    setSelectedProjectId(projectId || '');
    setAssignedTo([]);
    setOnePerPerson(false);
    setIssueType('story');
    setStoryPoints('');
    setLabels('');
    setEpicId('');
    setStartDate('');
    setEstimate('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const toggleAssignee = (name) => {
    setAssignedTo((prev) => (
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    ));
  };

  // Individual work or shared work only matters with several people; an epic is always shared.
  const canSplit = assignedTo.length > 1 && (isQuick || issueType !== 'epic');
  const split = canSplit && onePerPerson;
  const allSelected = teamOptions.length > 0 && teamOptions.every((n) => assignedTo.includes(n));

  const submit = async () => {
    if (!title.trim()) {
      toast({ title: 'Title is required', status: 'error', duration: 2500 });
      return;
    }
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const effectiveProject = isQuick ? null : (projectId || selectedProjectId || null);
      const payload = {
        taskName: title.trim(),
        projectType: 'internal',
        platform: 'General',
        actionType: isQuick ? 'Side task' : 'Function',
        taskKind: isQuick ? 'quick' : 'project',
        description: description.trim(),
        priority,
        startDate: startDate || today,
        endDate: dueDate || (isQuick ? today : undefined),
        assignedTo,
        status: 'pending',
        workflowStatus: assignedTo.length ? 'assigned' : 'pending',
        project: effectiveProject,
        sprint: sprintId || null,
        workCategory,
        ...(split ? { onePerAssignee: true } : {}),
        ...(isQuick ? {} : {
          issueType,
          storyPoints: storyPoints === '' ? null : Number(storyPoints),
          labels: labels.split(',').map((l) => l.trim()).filter(Boolean),
          epic: issueType === 'epic' ? null : (epicId || null),
          estimateHours: estimate === '' ? null : Number(estimate),
        }),
      };
      const { data } = await axios.post(`${import.meta.env.VITE_API_URL}/api/it`, payload, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (split && !Array.isArray(data?.data)) {
        // The server is still on the previous version and made one shared task.
        toast({ title: 'One shared task was created', description: 'The server is still updating. Delete that task and try again in a few minutes.', status: 'warning', duration: 9000, isClosable: true });
      } else if (split) {
        toast({ title: `${data.data.length} tasks created, one for each person`, status: 'success', duration: 3000 });
      } else {
        toast({ title: isQuick ? 'Side task added' : 'Task created', status: 'success', duration: 2500 });
      }
      onCreated?.();
      handleClose();
    } catch (err) {
      toast({
        title: 'Could not save',
        description: err?.response?.data?.message || err.message,
        status: 'error',
        duration: 3500,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer isOpen={isOpen} onClose={handleClose} placement="right" size={{ base: 'full', sm: 'md' }}>
      <DrawerOverlay bg="blackAlpha.500" backdropFilter="blur(2px)" />
      <DrawerContent>
        <DrawerHeader bg={headerBg} color="white" py={3.5} px={5}>
          <DrawerCloseButton color="whiteAlpha.800" top={3} right={3} size="sm" />
          <HStack spacing={2.5}>
            <Flex boxSize="32px" borderRadius="lg" bg="#2d6a4f" align="center" justify="center" color="white" flexShrink={0}>
              <Icon as={FiCheckSquare} boxSize={4} />
            </Flex>
            <Box>
              <Text fontSize="sm" fontWeight="700" lineHeight="1.2">
                {isQuick ? 'New Side Task' : 'Create Issue'}
              </Text>
              <Text fontSize="11px" color="whiteAlpha.700" fontWeight="400" mt={0.5}>
                {isQuick ? 'Quick operational item outside sprint boards' : 'Assign deliverables, priority, and due date'}
              </Text>
            </Box>
          </HStack>
        </DrawerHeader>

        <DrawerBody p={{ base: 3.5, md: 5 }}>
          <Stack spacing={3.5}>
            <Box p={3.5} bg={sectionBg} borderRadius="xl" border="1px solid" borderColor={borderColor}>
              <Text fontSize="10px" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={mutedColor} mb={2.5}>
                Task Details
              </Text>
              <Stack spacing={3}>
                {!isQuick && (
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" mb={1}>Issue type</FormLabel>
                    <SimpleGrid columns={{ base: 3, sm: 5 }} spacing={1.5}>
                      {ISSUE_TYPE_LIST.map((t) => {
                        const active = issueType === t.value;
                        return (
                          <Button
                            key={t.value}
                            size="xs"
                            h="30px"
                            variant="outline"
                            borderRadius="lg"
                            borderColor={active ? t.color : borderColor}
                            bg={active ? `${t.color}18` : inputBg}
                            fontWeight={active ? '700' : '500'}
                            fontSize="11px"
                            leftIcon={<IssueTypeIcon type={t.value} size={14} withTooltip={false} />}
                            onClick={() => setIssueType(t.value)}
                          >
                            {t.label}
                          </Button>
                        );
                      })}
                    </SimpleGrid>
                  </FormControl>
                )}
                <FormControl isRequired>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Summary</FormLabel>
                  <Input
                    size="sm"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={isQuick ? 'e.g. Update office router firmware' : 'e.g. Build authentication endpoint'}
                    borderRadius="lg"
                    bg={inputBg}
                  />
                </FormControl>

                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Description</FormLabel>
                  <Textarea
                    size="sm"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Acceptance criteria, links, or technical notes..."
                    borderRadius="lg"
                    rows={3}
                    bg={inputBg}
                  />
                </FormControl>
              </Stack>
            </Box>

            <Box p={3.5} bg={sectionBg} borderRadius="xl" border="1px solid" borderColor={borderColor}>
              <Text fontSize="10px" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={mutedColor} mb={2.5}>
                Priority & Schedule
              </Text>
              <Stack spacing={3}>
                {!isQuick && !projectId && projects.length > 0 && (
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" mb={1}>Project</FormLabel>
                    <Select
                      size="sm"
                      value={selectedProjectId}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      placeholder="No project (unassigned)"
                      borderRadius="lg"
                      bg={inputBg}
                    >
                      {projects.map((p) => (
                        <option key={p._id} value={p._id}>{p.name}</option>
                      ))}
                    </Select>
                  </FormControl>
                )}

                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Business area</FormLabel>
                  <Select size="sm" value={workCategory} onChange={(e) => setWorkCategory(e.target.value)} borderRadius="lg" bg={inputBg}>
                    <option value="">{projectCategory ? `Same as project (${CATEGORY_BY_ID[projectCategory]?.label})` : 'Not set'}</option>
                    {WORK_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </Select>
                </FormControl>

                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>Priority</FormLabel>
                  <SimpleGrid columns={4} spacing={1.5}>
                    {PRIORITY_OPTIONS.map((opt) => {
                      const active = priority === opt.value;
                      return (
                        <Button
                          key={opt.value}
                          size="xs"
                          h="28px"
                          variant={active ? 'solid' : 'outline'}
                          colorScheme={active ? opt.color : 'gray'}
                          borderRadius="lg"
                          fontWeight="700"
                          fontSize="11px"
                          onClick={() => setPriority(opt.value)}
                        >
                          {opt.label}
                        </Button>
                      );
                    })}
                  </SimpleGrid>
                </FormControl>

                <SimpleGrid columns={2} spacing={3}>
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" mb={1}>Start Date</FormLabel>
                    <Input size="sm" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} borderRadius="lg" bg={inputBg} />
                  </FormControl>
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="600" mb={1}>Due Date</FormLabel>
                    <Input
                      size="sm"
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      borderRadius="lg"
                      bg={inputBg}
                    />
                  </FormControl>
                </SimpleGrid>

                {!isQuick && (
                  <>
                    <SimpleGrid columns={2} spacing={3}>
                      <FormControl>
                        <FormLabel fontSize="xs" fontWeight="600" mb={1}>Story points</FormLabel>
                        <Select size="sm" value={storyPoints} onChange={(e) => setStoryPoints(e.target.value)} borderRadius="lg" bg={inputBg} placeholder="None">
                          {STORY_POINT_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                        </Select>
                      </FormControl>
                      <FormControl>
                        <FormLabel fontSize="xs" fontWeight="600" mb={1}>Estimate (hours)</FormLabel>
                        <Input size="sm" type="number" min={0} step={0.5} value={estimate} onChange={(e) => setEstimate(e.target.value)} borderRadius="lg" bg={inputBg} placeholder="e.g. 8" />
                      </FormControl>
                    </SimpleGrid>
                    {issueType !== 'epic' && epicOptions.length > 0 && (
                      <FormControl>
                        <FormLabel fontSize="xs" fontWeight="600" mb={1}>Epic</FormLabel>
                        <Select size="sm" value={epicId} onChange={(e) => setEpicId(e.target.value)} borderRadius="lg" bg={inputBg} placeholder="None">
                          {epicOptions.map((ep) => (
                            <option key={ep._id} value={ep._id}>{getIssueKey(ep) ? `${getIssueKey(ep)} ` : ''}{getTaskTitle(ep)}</option>
                          ))}
                        </Select>
                      </FormControl>
                    )}
                    <FormControl>
                      <FormLabel fontSize="xs" fontWeight="600" mb={1}>Labels</FormLabel>
                      <Input size="sm" value={labels} onChange={(e) => setLabels(e.target.value)} borderRadius="lg" bg={inputBg} placeholder="frontend, api, security (comma separated)" />
                    </FormControl>
                  </>
                )}
              </Stack>
            </Box>

            <Box p={3.5} bg={sectionBg} borderRadius="xl" border="1px solid" borderColor={borderColor}>
              <HStack justify="space-between" mb={2.5}>
                <HStack spacing={1.5}>
                  <Icon as={FiUsers} color={mutedColor} boxSize={3} />
                  <Text fontSize="10px" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={mutedColor}>
                    Assignees
                  </Text>
                </HStack>
                <HStack spacing={2.5}>
                  {teamOptions.length > 1 && (
                    <Button size="xs" variant="link" fontSize="11px" onClick={() => setAssignedTo(allSelected ? [] : teamOptions)}>
                      {allSelected ? 'Clear all' : 'Select all'}
                    </Button>
                  )}
                  <Text fontSize="11px" fontWeight="700" color="#2d6a4f" _dark={{ color: 'green.300' }}>
                    {assignedTo.length} selected
                  </Text>
                </HStack>
              </HStack>

              {teamOptions.length === 0 ? (
                <Text fontSize="xs" color={mutedColor}>No IT team members found.</Text>
              ) : (
                <Wrap spacing={1.5}>
                  {teamOptions.map((name) => {
                    const selected = assignedTo.includes(name);
                    return (
                      <WrapItem key={name}>
                        <Button
                          size="xs"
                          variant="outline"
                          borderRadius="full"
                          px={2}
                          py={1}
                          h="auto"
                          bg={selected ? chipSelectedBg : inputBg}
                          borderColor={selected ? '#2d6a4f' : borderColor}
                          color={selected ? '#2d6a4f' : undefined}
                          _dark={selected ? { color: 'green.200', borderColor: 'green.400' } : undefined}
                          onClick={() => toggleAssignee(name)}
                          leftIcon={
                            <Avatar
                              size="2xs"
                              name={name}
                              getInitials={() => initialsFor(name)}
                              bg={selected ? '#2d6a4f' : 'gray.400'}
                              color="white"
                            />
                          }
                          rightIcon={selected ? <Icon as={FiCheck} boxSize={3} /> : undefined}
                          fontWeight={selected ? '700' : '500'}
                        >
                          {name}
                        </Button>
                      </WrapItem>
                    );
                  })}
                </Wrap>
              )}

              {canSplit && (
                <FormControl as="fieldset" mt={3.5}>
                  <FormLabel as="legend" fontSize="xs" fontWeight="600" mb={1.5}>How should they get it?</FormLabel>
                  <RadioGroup value={onePerPerson ? 'each' : 'shared'} onChange={(v) => setOnePerPerson(v === 'each')}>
                    <Stack spacing={2}>
                      <Radio value="shared" size="sm" colorScheme="green" alignItems="flex-start">
                        <Text fontSize="13px" fontWeight="600" lineHeight="1.2">One shared task</Text>
                        <Text fontSize="11px" color={mutedColor}>They work on it together. When it is done, it is done for everyone.</Text>
                      </Radio>
                      <Radio value="each" size="sm" colorScheme="green" alignItems="flex-start">
                        <Text fontSize="13px" fontWeight="600" lineHeight="1.2">One task for each person</Text>
                        <Text fontSize="11px" color={mutedColor}>Everyone gets their own copy with only their name on it, and finishes it separately.</Text>
                      </Radio>
                    </Stack>
                  </RadioGroup>
                </FormControl>
              )}
            </Box>
          </Stack>
        </DrawerBody>

        <DrawerFooter borderTop="1px solid" borderColor={borderColor} px={5} py={3}>
          <Button size="sm" variant="ghost" mr={2} onClick={handleClose} borderRadius="lg">
            Cancel
          </Button>
          <Button
            size="sm"
            bg="#2d6a4f"
            color="white"
            _hover={{ bg: '#3a7d5c' }}
            onClick={submit}
            isLoading={saving}
            borderRadius="lg"
            fontWeight="700"
          >
            {split ? `Create ${assignedTo.length} tasks` : (isQuick ? 'Add side task' : 'Create issue')}
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
