import React, { useEffect, useMemo, useState } from 'react';
import { isMyTask, isAssigneeOf } from '../utils/itRbac';
import {
  Avatar,
  Skeleton,
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Icon,
  SimpleGrid,
  Text,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import {
  FiAlertTriangle,
  FiArrowRight,
  FiAward,
  FiCheckCircle,
  FiClock,
  FiEdit3,
  FiFolder,
  FiInbox,
  FiRepeat,
  FiTarget,
} from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import IssueTypeIcon from './IssueTypeIcon';
import { useItApi } from './ProjectCodePanel';
import {
  PRIORITY_META,
  displayNameForUser,
  formatDate,
  getColumnForTask,
  getTaskTitle,
  isActiveTeamMember,
  isCompletedTask,
  isOverdue,
} from '../utils/itProject';
import { getIssueKey, idOf, isBlocked } from '../utils/itIssue';
import { buildPerformance, formatDuration } from '../utils/itPerformance';
import { getUserAliases } from '../utils/itTeamMetrics';
import { getSpecialty, itRoleLabel } from '../utils/itSpecialties';
import { intakeState } from '../utils/itRequests';
import TaskQuickActions from './TaskQuickActions';
import { OPEN_STANDUP_KEY } from './FoldCard';

const BRAND = '#2d6a4f';
const DAY = 86400000;
const API = () => import.meta.env.VITE_API_URL;
const COLUMN_LABEL = { todo: 'To do', in_progress: 'In progress', review: 'In review', done: 'Done' };

const dueLabel = (task) => {
  if (!task.endDate) return null;
  const days = Math.round((new Date(task.endDate).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
  if (days < 0) return { text: `${-days}d overdue`, color: 'red' };
  if (days === 0) return { text: 'Due today', color: 'orange' };
  if (days === 1) return { text: 'Due tomorrow', color: 'yellow' };
  if (days <= 7) return { text: `Due in ${days}d`, color: 'blue' };
  return { text: formatDate(task.endDate), color: 'gray' };
};

function Panel({ title, icon, action, onAction, children }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  return (
    <Box bg={bg} border="1px solid" borderColor={border} borderRadius="2xl" p={4} boxShadow="xs">
      <Flex justify="space-between" align="center" mb={3}>
        <HStack spacing={2}>
          <Icon as={icon} color={BRAND} />
          <Text fontWeight="800" fontSize="sm">{title}</Text>
        </HStack>
        {action && (
          <Button size="xs" variant="ghost" rightIcon={<FiArrowRight />} onClick={onAction}>{action}</Button>
        )}
      </Flex>
      {children}
    </Box>
  );
}

function Tile({ label, value, icon, color, onClick }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Box
      bg={bg}
      border="1px solid"
      borderColor={border}
      borderRadius="xl"
      p={3}
      boxShadow="xs"
      cursor={onClick ? 'pointer' : 'default'}
      onClick={onClick}
      _hover={onClick ? { borderColor: `${color}.300` } : undefined}
    >
      <HStack justify="space-between">
        <Text fontSize="11px" fontWeight="700" color={muted}>{label}</Text>
        <Icon as={icon} color={`${color}.400`} />
      </HStack>
      <Text fontSize="2xl" fontWeight="800" lineHeight="1.2">{value}</Text>
    </Box>
  );
}

function Line({ task, right, onOpen }) {
  const hover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <HStack px={2} py={1.5} borderRadius="lg" cursor="pointer" _hover={{ bg: hover }} onClick={() => onOpen(task._id)} spacing={2}>
      <IssueTypeIcon type={task.issueType} />
      <Text fontSize="11px" color={muted} fontWeight="700" flexShrink={0}>{getIssueKey(task)}</Text>
      <Text fontSize="13px" noOfLines={1} flex="1">{getTaskTitle(task)}</Text>
      {right}
    </HStack>
  );
}

// The IT Officer's home: what to do now, what's coming, and how the week is going.
export default function OfficerHome({ requests = [], onNavigate }) {
  const ws = useITWorkspace();
  const api = useItApi();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const muted = useColorModeValue('gray.500', 'gray.400');
  const heroText = 'white';

  const me = displayNameForUser(ws.currentUser || currentUser || {});
  const meUser = useMemo(
    () => (ws.users || []).find((u) => String(u._id) === String(currentUser?._id)) || ws.currentUser || currentUser || {},
    [ws.users, ws.currentUser, currentUser],
  );
  const spec = getSpecialty(meUser.itSpecialty);
  const leader = useMemo(
    () => (ws.users || []).find((u) => isActiveTeamMember(u) && itRoleLabel(u.role) === 'IT Team Leader'),
    [ws.users],
  );

  const tasks = ws.tasks || [];
  const tasksById = useMemo(() => new Map(tasks.map((t) => [idOf(t._id), t])), [tasks]);
  const mine = useMemo(
    () => tasks.filter((t) => isMyTask(t, meUser)),
    [tasks, meUser],
  );
  const open = mine.filter((t) => !isCompletedTask(t));
  const rank = (t) => PRIORITY_META[t.priority]?.rank || 2;
  const byUrgency = (a, b) => (isOverdue(b) - isOverdue(a)) || rank(b) - rank(a)
    || (new Date(a.endDate || 8.64e15) - new Date(b.endDate || 8.64e15));
  const doNext = [...open].filter((t) => !isBlocked(t, tasksById)).sort(byUrgency).slice(0, 6);
  const overdue = open.filter(isOverdue);
  const dueSoon = open.filter((t) => !isOverdue(t) && t.endDate && new Date(t.endDate) - Date.now() <= 7 * DAY);
  const inReview = open.filter((t) => getColumnForTask(t) === 'review');

  const myRequests = requests.filter((t) => isAssigneeOf(t, meUser) && !isCompletedTask(t) && intakeState(t) !== 'declined');

  const week = useMemo(() => {
    const perf = buildPerformance({ tasks, members: [meUser], periodId: 'week', aliasesOf: (u) => getUserAliases(u), nameOf: () => me });
    return perf.rows[0];
  }, [tasks, meUser, me]);

  const myProjects = useMemo(() => {
    const ids = new Set(open.map((t) => idOf(t.project)).filter(Boolean));
    return (ws.projects || []).filter((p) => ids.has(idOf(p._id)));
  }, [open, ws.projects]);

  const [duties, setDuties] = useState(null);
  useEffect(() => {
    api('get', '/duties')
      .then((r) => setDuties((r.data || []).filter((d) => d.active && d.owner === me)))
      .catch(() => setDuties([]));
  }, [api, me]);

  const [standupDone, setStandupDone] = useState(null);
  useEffect(() => {
    if (!token) return;
    axios.get(`${API()}/api/it/standups`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => setStandupDone(Boolean((r.data?.data?.standups || []).find((s) => s.userName === me))))
      .catch(() => setStandupDone(null));
  }, [token, me, ws.live?.standups]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const openIssue = (id) => ws.openIssue?.(id);

  return (
    <VStack align="stretch" spacing={4}>
      {/* Hero */}
      <Box borderRadius="2xl" p={{ base: 4, md: 5 }} color={heroText} bgGradient="linear(to-r, #1b4332, #2d6a4f 55%, #40916c)" boxShadow="md">
        <Flex justify="space-between" align="center" gap={4} flexWrap="wrap">
          <HStack spacing={4} align="center">
            <Avatar size="lg" name={me} src={meUser.photoUrl || meUser.photo || undefined} border="3px solid rgba(255,255,255,0.35)" />
            <Box>
              <Text fontSize="13px" opacity={0.85}>{greeting},</Text>
              <Heading size="lg" lineHeight="1.1">{me.split(' ')[0] || 'there'}</Heading>
              <HStack spacing={2} mt={2} flexWrap="wrap">
                <Badge bg="whiteAlpha.300" color="white" borderRadius="full" px={2} textTransform="none">{itRoleLabel(meUser.role) || 'IT Officer'}</Badge>
                {spec
                  ? <Badge bg="white" color={BRAND} borderRadius="full" px={2} textTransform="none">{spec.emoji} {spec.label}</Badge>
                  : <Text fontSize="11px" opacity={0.8}>No specialty set yet. Your team leader will add it.</Text>}
              </HStack>
              {spec && (
                <Text fontSize="12px" opacity={0.85} mt={1.5}>
                  {spec.description}{meUser.itSpecialtyNote ? ` · Focus: ${meUser.itSpecialtyNote}` : ''}
                </Text>
              )}
            </Box>
          </HStack>
          <VStack align={{ base: 'flex-start', md: 'flex-end' }} spacing={1}>
            <Text fontSize="12px" opacity={0.85}>{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
            {leader && (
              <HStack spacing={2}>
                <Text fontSize="12px" opacity={0.85}>Team leader</Text>
                <Avatar size="xs" name={displayNameForUser(leader)} />
                <Text fontSize="12px" fontWeight="700">{displayNameForUser(leader)}</Text>
              </HStack>
            )}
            {standupDone === false && (
              <Button size="sm" mt={1} bg="white" color={BRAND} leftIcon={<FiEdit3 />} _hover={{ bg: 'gray.100' }} onClick={() => { window.sessionStorage.setItem(OPEN_STANDUP_KEY, '1'); onNavigate?.('mywork'); }}>
                Write today&apos;s stand-up
              </Button>
            )}
            {standupDone === true && <Badge bg="whiteAlpha.300" color="white" borderRadius="full" px={2}>✓ Stand-up posted</Badge>}
          </VStack>
        </Flex>
      </Box>

      {/* Numbers */}
      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
        <Tile label="Open tasks" value={open.length} icon={FiTarget} color="blue" onClick={() => onNavigate?.('mywork')} />
        <Tile label="Due in 7 days" value={dueSoon.length} icon={FiClock} color="orange" onClick={() => onNavigate?.('mywork')} />
        <Tile label="Overdue" value={overdue.length} icon={FiAlertTriangle} color="red" onClick={() => onNavigate?.('mywork')} />
        <Tile label="Finished this week" value={week?.finished ?? 0} icon={FiCheckCircle} color="green" onClick={() => onNavigate?.('performance')} />
      </SimpleGrid>

      <SimpleGrid columns={{ base: 1, lg: 3 }} spacing={4} alignItems="start">
        {/* Do next */}
        <Box gridColumn={{ lg: 'span 2' }}>
          <Panel title="Do next" icon={FiTarget} action="My day" onAction={() => onNavigate?.('mywork')}>
            {doNext.length ? (
              <VStack align="stretch" spacing={0}>
                {doNext.map((t) => {
                  const due = dueLabel(t);
                  return (
                    <Line
                      key={t._id}
                      task={t}
                      onOpen={openIssue}
                      right={(
                        <HStack spacing={1.5} flexShrink={0}>
                          <Badge fontSize="9px" variant="outline">{COLUMN_LABEL[getColumnForTask(t)] || ''}</Badge>
                          {due && <Badge fontSize="9px" colorScheme={due.color}>{due.text}</Badge>}
                          <TaskQuickActions task={t} onUpdated={ws.patchTask} />
                        </HStack>
                      )}
                    />
                  );
                })}
              </VStack>
            ) : (
              <Text fontSize="sm" color={muted} py={4} textAlign="center">Nothing open. Great work! 🎉</Text>
            )}
            {inReview.length > 0 && (
              <Text fontSize="11px" color={muted} mt={2}>{inReview.length} waiting for review by your team leader.</Text>
            )}
          </Panel>
        </Box>

        {/* This week */}
        <Panel title="My week" icon={FiAward} action="Details" onAction={() => onNavigate?.('performance')}>
          <SimpleGrid columns={2} spacing={3}>
            <Box><Text fontSize="xl" fontWeight="800">{week?.onTimePct == null ? '—' : `${Math.round(week.onTimePct)}%`}</Text><Text fontSize="11px" color={muted}>on time</Text></Box>
            <Box><Text fontSize="xl" fontWeight="800">{formatDuration(week?.medianCycle)}</Text><Text fontSize="11px" color={muted}>typical time</Text></Box>
            <Box><Text fontSize="xl" fontWeight="800">{week?.quality == null ? '—' : `${week.quality.toFixed(1)}★`}</Text><Text fontSize="11px" color={muted}>quality</Text></Box>
            <Box><Text fontSize="xl" fontWeight="800">{week?.kudos ?? 0}</Text><Text fontSize="11px" color={muted}>kudos</Text></Box>
          </SimpleGrid>
          <Text fontSize="11px" color={muted} mt={3}>Counted only from real start and finish times. &quot;—&quot; means not enough data yet.</Text>
        </Panel>
      </SimpleGrid>

      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} alignItems="start">
        <Panel title={`My requests (${myRequests.length})`} icon={FiInbox} action="Open" onAction={() => onNavigate?.('requests')}>
          {myRequests.length ? (
            <VStack align="stretch" spacing={0}>
              {myRequests.slice(0, 5).map((t) => <Line key={t._id} task={t} onOpen={openIssue} right={t.requestedBy ? <Text fontSize="10px" color={muted} flexShrink={0}>{t.requestedBy}</Text> : null} />)}
            </VStack>
          ) : <Text fontSize="sm" color={muted}>No staff requests assigned to you.</Text>}
        </Panel>

        <Panel title="My recurring duties" icon={FiRepeat} action="All" onAction={() => onNavigate?.('duties')}>
          {duties === null ? (
            <VStack align="stretch" spacing={3}>
              {[0, 1, 2].map((i) => <Box key={i}><Skeleton h="12px" w="70%" borderRadius="md" /><Skeleton h="9px" w="45%" mt={1.5} borderRadius="md" /></Box>)}
            </VStack>
          ) : duties.length ? (
            <VStack align="stretch" spacing={2}>
              {duties.slice(0, 5).map((d) => (
                <Box key={d._id}>
                  <Text fontSize="13px" fontWeight="700" noOfLines={1}>{d.title}</Text>
                  <Text fontSize="11px" color={muted}>{d.schedule}{d.nextDueDate ? ` · next ${d.nextDueDate}` : ''}</Text>
                </Box>
              ))}
            </VStack>
          ) : <Text fontSize="sm" color={muted}>No duties assigned to you.</Text>}
        </Panel>

        <Panel title="My projects" icon={FiFolder} action="Board" onAction={() => onNavigate?.('projects')}>
          {myProjects.length ? (
            <VStack align="stretch" spacing={1.5}>
              {myProjects.slice(0, 6).map((p) => (
                <HStack key={p._id} justify="space-between">
                  <Text fontSize="13px" fontWeight="600" noOfLines={1}>{p.name}</Text>
                  <Badge fontSize="9px">{open.filter((t) => idOf(t.project) === idOf(p._id)).length} open</Badge>
                </HStack>
              ))}
            </VStack>
          ) : <Text fontSize="sm" color={muted}>You have no open project work.</Text>}
        </Panel>
      </SimpleGrid>

    </VStack>
  );
}
