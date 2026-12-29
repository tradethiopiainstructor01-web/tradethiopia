import React, { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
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
  Heading,
  HStack,
  Icon,
  Input,
  Select,
  SimpleGrid,
  Tab,
  TabList,
  Tabs,
  Text,
  Textarea,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiCheckCircle, FiFolderPlus, FiInbox, FiTool, FiXCircle } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import {
  KANBAN_COLUMNS,
  displayNameForUser,
  getColumnForTask,
  getTaskTitle,
  isActiveTeamMember,
  isCompletedTask,
} from '../utils/itProject';
import { timeAgo } from '../utils/itIssue';
import { WORK_CATEGORIES } from '../utils/itCategories';
import { getSpecialty } from '../utils/itSpecialties';
import {
  PRIORITY_OPTIONS,
  REQUEST_TYPE_BY_ID,
  firstResponseTime,
  formatWait,
  intakeState,
  requestedTime,
  responseDue,
  responseMet,
} from '../utils/itRequests';

import { useCanAssign } from '../utils/useCanAssign';
import { isAssigneeOf } from '../utils/itRbac';
const BRAND = '#2d6a4f';
const PRIORITY_COLOR = { urgent: 'red', critical: 'red', high: 'orange', normal: 'blue', low: 'gray' };
const toDateInput = (t) => (t ? new Date(t).toISOString().slice(0, 10) : '');

function Stat({ label, value, sub }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Box bg={bg} border="1px solid" borderColor={border} borderRadius="xl" p={3} boxShadow="xs">
      <Text fontSize="11px" color={muted} fontWeight="600">{label}</Text>
      <Text fontSize="xl" fontWeight="800">{value}</Text>
      {sub && <Text fontSize="11px" color={muted}>{sub}</Text>}
    </Box>
  );
}

function ResponseClock({ task }) {
  const state = intakeState(task);
  const due = responseDue(task);
  if (state !== 'new' || due === null) {
    const met = responseMet(task);
    const resp = firstResponseTime(task);
    if (resp === null) return null;
    return <Badge fontSize="10px" colorScheme={met === false ? 'red' : 'green'} variant="subtle">answered in {formatWait(resp - requestedTime(task))}</Badge>;
  }
  const left = due - Date.now();
  return left >= 0
    ? <Badge fontSize="10px" colorScheme={left < 3600000 ? 'orange' : 'gray'} variant="subtle">respond within {formatWait(left)}</Badge>
    : <Badge fontSize="10px" colorScheme="red">{formatWait(-left)} over target</Badge>;
}

function TriageDrawer({ task, onClose, onDone, members, specialtyByName = {}, loadByName, projects }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const optionBorder = useColorModeValue('gray.200', 'gray.600');
  const leastLoaded = useMemo(() => [...members].sort((a, b) => (loadByName[a] || 0) - (loadByName[b] || 0))[0] || '', [members, loadByName]);
  const [action, setAction] = useState('support');
  const [assignee, setAssignee] = useState('');
  const [projectId, setProjectId] = useState('');
  const [priority, setPriority] = useState(task.priority === 'critical' ? 'urgent' : (task.priority || 'normal'));
  const [workCategory, setWorkCategory] = useState(task.workCategory || '');
  const [dueDate, setDueDate] = useState(toDateInput(task.sla?.resolutionDueAt));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setAssignee((task.assignedTo || [])[0] || leastLoaded); }, [task._id, leastLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const type = REQUEST_TYPE_BY_ID[task.requestType];
  const submit = async () => {
    setBusy(true);
    try {
      const { data } = await axios.post(`${import.meta.env.VITE_API_URL}/api/it/${task._id}/triage`,
        { action, assignee, projectId, priority, workCategory, dueDate, reason },
        { headers: { Authorization: `Bearer ${currentUser?.token}` } });
      toast({ status: 'success', title: action === 'decline' ? 'Request declined' : `Accepted${assignee ? ` and assigned to ${assignee}` : ''}`, duration: 2500 });
      onDone(data.data);
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    } finally {
      setBusy(false);
    }
  };

  const Option = ({ id, icon, title, hint }) => (
    <Box as="button" type="button" textAlign="left" p={3} borderRadius="lg" border="2px solid"
      borderColor={action === id ? BRAND : optionBorder} onClick={() => setAction(id)} w="full">
      <HStack><Icon as={icon} color={action === id ? BRAND : muted} /><Text fontWeight="700" fontSize="13px">{title}</Text></HStack>
      <Text fontSize="11px" color={muted} mt={0.5}>{hint}</Text>
    </Box>
  );

  return (
    <Drawer isOpen onClose={onClose} size="md" placement="right">
      <DrawerOverlay bg="blackAlpha.400" />
      <DrawerContent>
        <DrawerCloseButton />
        <DrawerHeader pb={2}>
          <Text fontSize="11px" color={muted} fontWeight="600">{type ? `${type.emoji} ${type.label}` : 'Support ticket'}</Text>
          <Text>{getTaskTitle(task)}</Text>
          <HStack mt={1} spacing={2}>
            <Badge colorScheme={PRIORITY_COLOR[task.priority] || 'gray'}>{task.priority || 'normal'}</Badge>
            <ResponseClock task={task} />
          </HStack>
        </DrawerHeader>
        <DrawerBody>
          <VStack align="stretch" spacing={4}>
            <Box>
              <Text fontSize="12px" color={muted}>From <b>{task.requestedBy || 'unknown'}</b>{task.requestedDepartment ? ` · ${task.requestedDepartment}` : ''} · {timeAgo(task.requestedAt || task.createdAt)}</Text>
              {(task.description || task.supportRequestNote) && <Text fontSize="13px" mt={2} whiteSpace="pre-wrap">{task.description || task.supportRequestNote}</Text>}
            </Box>

            <SimpleGrid columns={3} spacing={2}>
              <Option id="support" icon={FiTool} title="Support task" hint="Someone handles it now" />
              <Option id="project" icon={FiFolderPlus} title="Add to project" hint="Planned work in a backlog" />
              <Option id="decline" icon={FiXCircle} title="Decline" hint="Explain why" />
            </SimpleGrid>

            {action === 'decline' ? (
              <FormControl>
                <FormLabel fontSize="12px">Reason (the requester will see this)</FormLabel>
                <Textarea size="sm" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. This is handled by the vendor; please contact…" />
              </FormControl>
            ) : (
              <VStack align="stretch" spacing={3}>
                {action === 'project' && (
                  <FormControl isRequired>
                    <FormLabel fontSize="12px">Project</FormLabel>
                    <Select size="sm" placeholder="Choose a project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                      {projects.filter((p) => p.status !== 'archived').map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                    </Select>
                    <Text fontSize="11px" color={muted} mt={1}>Goes to the project backlog with an issue key.</Text>
                  </FormControl>
                )}
                <FormControl>
                  <FormLabel fontSize="12px">Assign to</FormLabel>
                  <Select size="sm" value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder={action === 'project' ? 'Nobody yet' : undefined}>
                    {members.map((m) => <option key={m} value={m}>{m}{specialtyByName[m] ? ` · ${specialtyByName[m]}` : ''} · {loadByName[m] || 0} open{m === leastLoaded ? ' (least busy)' : ''}</option>)}
                  </Select>
                </FormControl>
                <SimpleGrid columns={2} spacing={3}>
                  <FormControl>
                    <FormLabel fontSize="12px">Priority</FormLabel>
                    <Select size="sm" value={priority} onChange={(e) => setPriority(e.target.value)}>
                      {PRIORITY_OPTIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </Select>
                  </FormControl>
                  <FormControl>
                    <FormLabel fontSize="12px">Due date</FormLabel>
                    <Input size="sm" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                  </FormControl>
                </SimpleGrid>
                <FormControl>
                  <FormLabel fontSize="12px">Business area</FormLabel>
                  <Select size="sm" value={workCategory} onChange={(e) => setWorkCategory(e.target.value)} placeholder="Not set">
                    {WORK_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </Select>
                </FormControl>
              </VStack>
            )}
          </VStack>
        </DrawerBody>
        <DrawerFooter borderTop="1px solid" borderColor={optionBorder}>
          <Button size="sm" variant="ghost" mr={2} onClick={onClose}>Cancel</Button>
          <Button size="sm" bg={action === 'decline' ? 'red.500' : BRAND} color="white" _hover={{ opacity: 0.9 }} isLoading={busy}
            isDisabled={(action === 'decline' && !reason.trim()) || (action === 'project' && !projectId) || (action === 'support' && !assignee)}
            onClick={submit}>
            {action === 'decline' ? 'Decline request' : 'Accept'}
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}

export default function RequestsInbox({ requests = [], permissions = {} }) {
  const ws = useITWorkspace();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  const hover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const [tab, setTab] = useState(0);
  const [selected, setSelected] = useState(null);
  const canTriage = Boolean(permissions.canApproveTasks || permissions.canManageUsers);

  const canAssign = useCanAssign();
  const members = useMemo(() => (ws.users || []).filter(canAssign).map(displayNameForUser).filter(Boolean).sort(), [ws.users, canAssign]);
  const specialtyByName = useMemo(() => {
    const map = {};
    (ws.users || []).filter(isActiveTeamMember).forEach((u) => {
      const spec = getSpecialty(u.itSpecialty);
      if (spec) map[displayNameForUser(u)] = `${spec.emoji} ${spec.label}`;
    });
    return map;
  }, [ws.users]);
  const loadByName = useMemo(() => {
    const m = {};
    (ws.tasks || []).filter((t) => !isCompletedTask(t)).forEach((t) => (t.assignedTo || []).forEach((n) => { m[n] = (m[n] || 0) + 1; }));
    return m;
  }, [ws.tasks]);

  const groups = useMemo(() => {
    const g = { new: [], accepted: [], declined: [] };
    requests.forEach((t) => { const s = intakeState(t); if (g[s]) g[s].push(t); });
    g.new.sort((a, b) => (responseDue(a) ?? Infinity) - (responseDue(b) ?? Infinity));
    g.accepted.sort((a, b) => (requestedTime(b) || 0) - (requestedTime(a) || 0));
    g.declined.sort((a, b) => (requestedTime(b) || 0) - (requestedTime(a) || 0));
    return g;
  }, [requests]);

  const stats = useMemo(() => {
    const since = Date.now() - 30 * 86400000;
    const recent = requests.filter((t) => (requestedTime(t) || 0) >= since);
    const answered = recent.map((t) => (firstResponseTime(t) !== null ? firstResponseTime(t) - requestedTime(t) : null)).filter((x) => x !== null && x >= 0);
    const judged = recent.map((t) => responseMet(t)).filter((x) => x !== null);
    const resolvedJudged = recent.filter((t) => isCompletedTask(t) && t.sla?.resolutionDueAt);
    const resolvedOnTime = resolvedJudged.filter((t) => new Date(t.resolvedAt || t.updatedAt) <= new Date(t.sla.resolutionDueAt));
    return {
      avgResponse: answered.length ? answered.reduce((a, b) => a + b, 0) / answered.length : null,
      responsePct: judged.length ? Math.round((judged.filter(Boolean).length / judged.length) * 100) : null,
      resolvePct: resolvedJudged.length ? Math.round((resolvedOnTime.length / resolvedJudged.length) * 100) : null,
      count: recent.length,
    };
  }, [requests]);

  const lists = [groups.new, groups.accepted, groups.declined];
  const list = lists[tab];

  const onDone = (updated) => {
    ws.patchTask?.(updated);
    setSelected(null);
  };

  if (!canTriage) return <MyRequests requests={requests} muted={muted} cardBg={cardBg} border={border} hover={hover} />;

  return (
    <VStack align="stretch" spacing={4}>
      <Box>
        <Heading size="md">Requests</Heading>
        <Text fontSize="13px" color={muted}>Everything other departments ask IT for, in one place. Accept it as a support task, plan it into a project, or decline with a reason.</Text>
      </Box>

      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
        <Stat label="Waiting for triage" value={groups.new.length} sub={groups.new.filter((t) => responseMet(t) === false).length ? `${groups.new.filter((t) => responseMet(t) === false).length} over target` : 'none over target'} />
        <Stat label="Avg first response" value={formatWait(stats.avgResponse)} sub="last 30 days" />
        <Stat label="Response target met" value={stats.responsePct === null ? '—' : `${stats.responsePct}%`} sub="urgent 2h · high 4h · normal 1d · low 2d" />
        <Stat label="Solved within target" value={stats.resolvePct === null ? '—' : `${stats.resolvePct}%`} sub={`${stats.count} requests in 30 days`} />
      </SimpleGrid>

      <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="2xl" boxShadow="xs" overflow="hidden">
        <Tabs index={tab} onChange={setTab} size="sm" colorScheme="green" px={3} pt={2}>
          <TabList>
            <Tab fontWeight="700">New {groups.new.length > 0 && <Badge ml={1.5} colorScheme="red" borderRadius="full">{groups.new.length}</Badge>}</Tab>
            <Tab fontWeight="700">Accepted ({groups.accepted.length})</Tab>
            <Tab fontWeight="700">Declined ({groups.declined.length})</Tab>
          </TabList>
        </Tabs>
        <VStack align="stretch" spacing={0} p={2}>
          {list.slice(0, 100).map((t) => {
            const type = REQUEST_TYPE_BY_ID[t.requestType];
            const col = getColumnForTask(t);
            return (
              <Flex key={t._id} align="center" gap={3} px={3} py={2.5} borderRadius="lg" cursor="pointer" _hover={{ bg: hover }}
                onClick={() => (tab === 0 && canTriage ? setSelected(t) : ws.openIssue?.(t._id))}>
                <Text fontSize="lg" w="24px" textAlign="center">{type?.emoji || '🎫'}</Text>
                <Box flex="1" minW={0}>
                  <Text fontSize="13px" fontWeight="600" noOfLines={1}>{getTaskTitle(t)}</Text>
                  <Text fontSize="11px" color={muted} noOfLines={1}>
                    {t.requestedBy || 'unknown'}{t.requestedDepartment ? ` · ${t.requestedDepartment}` : ''} · {timeAgo(t.requestedAt || t.createdAt)}
                    {tab === 2 && t.declineReason ? ` · "${t.declineReason}"` : ''}
                  </Text>
                </Box>
                <Badge colorScheme={PRIORITY_COLOR[t.priority] || 'gray'} fontSize="10px">{t.priority || 'normal'}</Badge>
                <ResponseClock task={t} />
                {tab === 1 && (
                  <>
                    {(t.assignedTo || [])[0] && <Avatar size="xs" name={t.assignedTo[0]} title={t.assignedTo[0]} />}
                    <Badge fontSize="10px" minW="76px" textAlign="center" colorScheme={col === 'done' ? 'green' : col === 'in_progress' ? 'blue' : 'gray'}>
                      {KANBAN_COLUMNS.find((c) => c.key === col)?.label}
                    </Badge>
                  </>
                )}
                {tab === 0 && canTriage && <Button size="xs" leftIcon={<FiCheckCircle />} variant="outline">Triage</Button>}
              </Flex>
            );
          })}
          {!list.length && (
            <VStack py={10} color={muted} spacing={1}>
              <Icon as={FiInbox} boxSize={7} />
              <Text fontSize="sm">{tab === 0 ? 'Inbox zero: nothing waiting.' : 'Nothing here yet.'}</Text>
            </VStack>
          )}
        </VStack>
      </Box>

      {selected && (
        <TriageDrawer task={selected} onClose={() => setSelected(null)} onDone={onDone} members={members} specialtyByName={specialtyByName} loadByName={loadByName} projects={ws.projects || []} />
      )}
    </VStack>
  );
}

/** An officer's view: only the requests they were given. Triage and team stats are for leads. */
function MyRequests({ requests, muted, cardBg, border, hover }) {
  const ws = useITWorkspace();
  const user = useUserStore((s) => s.currentUser);
  const mine = useMemo(() => requests
    .filter((t) => intakeState(t) === 'accepted' && isAssigneeOf(t, user))
    .sort((a, b) => Number(isCompletedTask(a)) - Number(isCompletedTask(b)) || (requestedTime(b) || 0) - (requestedTime(a) || 0)), [requests, user]);
  const open = mine.filter((t) => !isCompletedTask(t)).length;

  return (
    <VStack align="stretch" spacing={4}>
      <Box>
        <Heading size="md">My requests</Heading>
        <Text fontSize="13px" color={muted}>Requests from other departments that were given to you. {open ? `${open} still open.` : 'Nothing open.'}</Text>
      </Box>
      <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" overflow="hidden">
        <VStack align="stretch" spacing={0} p={2}>
          {mine.slice(0, 100).map((t) => {
            const type = REQUEST_TYPE_BY_ID[t.requestType];
            const col = getColumnForTask(t);
            return (
              <Flex key={t._id} align="center" gap={3} px={3} py={2.5} borderRadius="lg" cursor="pointer" _hover={{ bg: hover }} onClick={() => ws.openIssue?.(t._id)}>
                <Text fontSize="lg" w="24px" textAlign="center">{type?.emoji || '🎫'}</Text>
                <Box flex="1" minW={0}>
                  <Text fontSize="13px" fontWeight="600" noOfLines={1}>{getTaskTitle(t)}</Text>
                  <Text fontSize="11px" color={muted} noOfLines={1}>
                    {t.requestedBy || 'unknown'}{t.requestedDepartment ? ` · ${t.requestedDepartment}` : ''} · {timeAgo(t.requestedAt || t.createdAt)}
                  </Text>
                </Box>
                <Badge colorScheme={PRIORITY_COLOR[t.priority] || 'gray'} fontSize="10px">{t.priority || 'normal'}</Badge>
                <Badge fontSize="10px" minW="76px" textAlign="center" colorScheme={col === 'done' ? 'green' : col === 'in_progress' ? 'blue' : 'gray'}>
                  {KANBAN_COLUMNS.find((c) => c.key === col)?.label}
                </Badge>
              </Flex>
            );
          })}
          {!mine.length && (
            <VStack py={10} color={muted} spacing={1}>
              <Icon as={FiInbox} boxSize={7} />
              <Text fontSize="sm">No requests have been given to you.</Text>
            </VStack>
          )}
        </VStack>
      </Box>
    </VStack>
  );
}
