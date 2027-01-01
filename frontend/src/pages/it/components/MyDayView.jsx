import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  ButtonGroup,
  Checkbox,
  Flex,
  Heading,
  HStack,
  Icon,
  SimpleGrid,
  Text,
  Textarea,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiCheck, FiCoffee, FiEdit2, FiPlay, FiRepeat, FiSkipForward, FiUsers } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import IssueTypeIcon from './IssueTypeIcon';
import TaskQuickActions from './TaskQuickActions';
import FoldCard, { OPEN_STANDUP_KEY } from './FoldCard';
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
import { getIssueKey, getResolvedTime, idOf, isBlocked } from '../utils/itIssue';
import { buildPerformance, formatDuration } from '../utils/itPerformance';
import { getUserAliases } from '../utils/itTeamMetrics';
import { isMyTask } from '../utils/itRbac';

const BRAND = '#2d6a4f';
const API = () => import.meta.env.VITE_API_URL;
const DAY = 86400000;
const startOfDay = (offset = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() + offset * DAY; };

function Card({ children, ...rest }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  return <Box bg={bg} border="1px solid" borderColor={border} borderRadius="2xl" p={4} boxShadow="xs" {...rest}>{children}</Box>;
}

function TaskLine({ task, onOpen, right }) {
  const hover = useColorModeValue('gray.50', 'whiteAlpha.100');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Flex align="center" gap={2} px={2} py={1.5} borderRadius="md" cursor="pointer" _hover={{ bg: hover }} onClick={() => onOpen(task._id)}>
      <IssueTypeIcon task={task} size={14} />
      <Box flex="1" minW={0}>
        <Text fontSize="13px" fontWeight="600" noOfLines={1}>{getTaskTitle(task)}</Text>
        <Text fontSize="11px" color={muted} noOfLines={1}>
          {getIssueKey(task) || (task.taskKind === 'quick' ? 'Side task' : 'Task')}
          {task.endDate && !isCompletedTask(task) ? ` · due ${formatDate(task.endDate)}` : ''}
        </Text>
        {task.workflowStatus === 'rejected' && task.progressNote && (
          <Text fontSize="11px" color="orange.500" noOfLines={2}>Returned: {task.progressNote}</Text>
        )}
      </Box>
      {right}
    </Flex>
  );
}

function Column({ title, icon, color, items, empty, onOpen, renderRight }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Card p={3}>
      <HStack mb={2} px={1}>
        <Icon as={icon} color={color} />
        <Text fontWeight="800" fontSize="sm">{title}</Text>
        <Badge borderRadius="full">{items.length}</Badge>
      </HStack>
      <VStack align="stretch" spacing={0} maxH="460px" overflowY="auto">
        {items.map((t) => <TaskLine key={t._id} task={t} onOpen={onOpen} right={renderRight?.(t)} />)}
        {!items.length && <Text fontSize="12px" color={muted} px={2} py={3}>{empty}</Text>}
      </VStack>
    </Card>
  );
}

// The viewer's recurring duties, nearest first. An occurrence that is already a task opens it.
function DutiesColumn({ duties, tasks, onOpen }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  const hover = useColorModeValue('gray.50', 'whiteAlpha.100');
  const rows = (duties || []).map((d) => {
    const task = tasks
      .filter((t) => idOf(t.recurringDuty) === idOf(d._id) && !isCompletedTask(t))
      .sort((a, b) => new Date(a.endDate || 0) - new Date(b.endDate || 0))[0];
    const due = task?.endDate ? new Date(task.endDate).toISOString().slice(0, 10) : d.nextDueDate;
    const days = due ? Math.round((new Date(`${due}T00:00:00`).getTime() - startOfDay()) / DAY) : null;
    return { d, task, days };
  }).sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999));
  const dueText = (days) => {
    if (days === null) return '';
    if (days < 0) return 'overdue';
    if (days === 0) return 'today';
    return days === 1 ? 'tomorrow' : `in ${days} days`;
  };
  const dueColor = (days) => {
    if (days < 0) return 'red';
    return days === 0 ? 'orange' : 'gray';
  };

  return (
    <Card p={3}>
      <HStack mb={2} px={1}>
        <Icon as={FiRepeat} color="green.500" />
        <Text fontWeight="800" fontSize="sm">My duties</Text>
        <Badge borderRadius="full">{rows.length}</Badge>
      </HStack>
      <VStack align="stretch" spacing={0} maxH="460px" overflowY="auto">
        {rows.map(({ d, task, days }) => (
          <Flex key={d._id} align="center" gap={2} px={2} py={1.5} borderRadius="md" {...(task ? { cursor: 'pointer', _hover: { bg: hover }, onClick: () => onOpen(task._id) } : {})}>
            <Box flex="1" minW={0}>
              <Text fontSize="13px" fontWeight="600" noOfLines={1}>{d.title}</Text>
              <Text fontSize="11px" color={muted} noOfLines={1}>{d.schedule}</Text>
            </Box>
            {days !== null && <Badge colorScheme={dueColor(days)} fontSize="9px">{dueText(days)}</Badge>}
          </Flex>
        ))}
        {!rows.length && <Text fontSize="12px" color={muted} px={2} py={3}>{duties === null ? 'Loading…' : 'No recurring duties assigned to you.'}</Text>}
      </VStack>
    </Card>
  );
}

function StandupForm({ initial, doneItems, todayCandidates, onSaved }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const [yesterday, setYesterday] = useState(initial?.yesterday || '');
  const [today, setToday] = useState(initial?.today || '');
  const [blockers, setBlockers] = useState(initial?.blockers || '');
  const [picked, setPicked] = useState(() => (initial?.todayTaskIds?.length
    ? initial.todayTaskIds.map(String)
    : todayCandidates.slice(0, 3).map((t) => String(t._id))));
  const [saving, setSaving] = useState(false);
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await axios.put(`${API()}/api/it/standups`, {
        yesterday, today, blockers, doneTaskIds: doneItems.map((t) => t._id), todayTaskIds: picked,
      }, { headers: { Authorization: `Bearer ${currentUser?.token}` } });
      toast({ status: 'success', title: 'Checked in for today', duration: 1800 });
      onSaved(data.data);
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <VStack align="stretch" spacing={3}>
      <Box>
        <Text fontSize="12px" fontWeight="700" mb={1}>Since yesterday I finished</Text>
        {doneItems.length ? (
          <HStack spacing={1} flexWrap="wrap" mb={1}>
            {doneItems.map((t) => <Badge key={t._id} colorScheme="green" variant="subtle" fontSize="10px" textTransform="none">✓ {getIssueKey(t) || getTaskTitle(t)}</Badge>)}
          </HStack>
        ) : <Text fontSize="11px" color={muted} mb={1}>Nothing marked done since yesterday.</Text>}
        <Textarea size="sm" rows={2} value={yesterday} onChange={(e) => setYesterday(e.target.value)} placeholder="Anything else worth mentioning (optional)" />
      </Box>
      <Box>
        <Text fontSize="12px" fontWeight="700" mb={1}>Today I will work on</Text>
        <VStack align="stretch" spacing={0.5} mb={1}>
          {todayCandidates.slice(0, 8).map((t) => (
            <Checkbox key={t._id} size="sm" isChecked={picked.includes(String(t._id))} onChange={() => toggle(String(t._id))}>
              <Text fontSize="12px" noOfLines={1}>{getIssueKey(t) ? `${getIssueKey(t)} · ` : ''}{getTaskTitle(t)}</Text>
            </Checkbox>
          ))}
        </VStack>
        <Textarea size="sm" rows={2} value={today} onChange={(e) => setToday(e.target.value)} placeholder="Other plans for today (optional)" />
      </Box>
      <Box>
        <Text fontSize="12px" fontWeight="700" mb={1}>Anything blocking me?</Text>
        <Textarea size="sm" rows={2} value={blockers} onChange={(e) => setBlockers(e.target.value)} placeholder="Leave empty if nothing is blocking you" />
      </Box>
      <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={saving} onClick={save} alignSelf="flex-end">Check in</Button>
    </VStack>
  );
}

function TeamStandup({ token, live, members, tasksById, onOpen }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  const blockerBg = useColorModeValue('red.50', 'red.900');
  const [day, setDay] = useState('today');
  const [data, setData] = useState(null);
  const [unfolded, setUnfolded] = useState(false);

  useEffect(() => {
    const d = new Date(day === 'today' ? Date.now() : Date.now() - DAY);
    const date = new globalThis.Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(d);
    axios.get(`${API()}/api/it/standups?date=${date}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => setData(r.data?.data)).catch(() => setData({ standups: [] }));
  }, [day, token, live]);

  // Only people on this viewer's team (a Team Leader does not see the IT Manager's stand-up).
  const standups = (data?.standups || []).filter((s) => members.includes(s.userName));
  const byName = new Map(standups.map((s) => [s.userName, s]));
  const blockers = standups.filter((s) => s.blockers?.trim());
  const missing = members.filter((m) => !byName.has(m));

  return (
    <FoldCard
      title="Team stand-up"
      icon={FiUsers}
      isOpen={unfolded}
      onToggle={() => setUnfolded((v) => !v)}
      summary={(
        <>
          <Text fontSize="12px" color={muted}>{byName.size} of {members.length} checked in{day === 'yesterday' ? ' yesterday' : ''}</Text>
          {blockers.length > 0 && <Badge colorScheme="red" fontSize="9px">{blockers.length} blocked</Badge>}
        </>
      )}
    >
      <Flex justify="space-between" align="center" mb={3} flexWrap="wrap" gap={2}>
        <Text fontSize="12px" color={muted}>{missing.length ? `Waiting for ${missing.join(', ')}` : 'Everyone checked in.'}</Text>
        <ButtonGroup size="xs" isAttached variant="outline">
          <Button onClick={() => setDay('today')} bg={day === 'today' ? BRAND : undefined} color={day === 'today' ? 'white' : undefined}>Today</Button>
          <Button onClick={() => setDay('yesterday')} bg={day === 'yesterday' ? BRAND : undefined} color={day === 'yesterday' ? 'white' : undefined}>Yesterday</Button>
        </ButtonGroup>
      </Flex>

      {blockers.length > 0 && (
        <Box bg={blockerBg} borderRadius="lg" p={3} mb={3}>
          <HStack mb={1}><Icon as={FiAlertTriangle} color="red.400" /><Text fontSize="13px" fontWeight="800">Blockers ({blockers.length})</Text></HStack>
          {blockers.map((s) => <Text key={s._id} fontSize="13px"><b>{s.userName}:</b> {s.blockers}</Text>)}
        </Box>
      )}

      <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={3}>
        {members.map((m) => {
          const s = byName.get(m);
          return (
            <Box key={m} borderWidth="1px" borderRadius="lg" p={3} opacity={s ? 1 : 0.6}>
              <HStack mb={1.5}>
                <Avatar size="xs" name={m} />
                <Text fontSize="13px" fontWeight="700" flex="1" noOfLines={1}>{m}</Text>
                {s ? <Badge colorScheme="green" fontSize="9px">checked in</Badge> : <Badge fontSize="9px">not yet</Badge>}
              </HStack>
              {s && (
                <VStack align="stretch" spacing={1} fontSize="12px">
                  {(s.doneTaskIds || []).length > 0 && (
                    <Text color={muted}>Done: {(s.doneTaskIds || []).map((id) => getIssueKey(tasksById.get(idOf(id)) || {}) || getTaskTitle(tasksById.get(idOf(id)) || {})).join(', ')}</Text>
                  )}
                  {s.yesterday && <Text color={muted}>{s.yesterday}</Text>}
                  {(s.todayTaskIds || []).map((id) => {
                    const t = tasksById.get(idOf(id));
                    return t ? <Text key={id} cursor="pointer" _hover={{ textDecoration: 'underline' }} onClick={() => onOpen(t._id)} noOfLines={1}>→ {getIssueKey(t) ? `${getIssueKey(t)} ` : ''}{getTaskTitle(t)}</Text> : null;
                  })}
                  {s.today && <Text>→ {s.today}</Text>}
                  {s.blockers && <Text color="red.400">⚠ {s.blockers}</Text>}
                </VStack>
              )}
            </Box>
          );
        })}
      </SimpleGrid>
    </FoldCard>
  );
}

export default function MyDayView({ permissions = {} }) {
  const ws = useITWorkspace();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const muted = useColorModeValue('gray.500', 'gray.400');
  const me = displayNameForUser(ws.currentUser || currentUser || {});
  const isLead = Boolean(permissions.canViewAllTasks || permissions.canApproveTasks || permissions.canManageUsers);
  const [standup, setStandup] = useState(undefined); // undefined = loading, null = none yet
  const [editing, setEditing] = useState(false);
  const [standupOpen, setStandupOpen] = useState(() => window.sessionStorage.getItem(OPEN_STANDUP_KEY) === '1');
  useEffect(() => { window.sessionStorage.removeItem(OPEN_STANDUP_KEY); }, []);

  const api = useItApi();
  const [duties, setDuties] = useState(null);
  useEffect(() => {
    api('get', '/duties')
      .then((r) => setDuties((r.data || []).filter((d) => d.active && d.owner === me)))
      .catch(() => setDuties([]));
  }, [api, me, ws.live?.duties]);

  const tasks = ws.tasks || [];
  const tasksById = useMemo(() => new Map(tasks.map((t) => [idOf(t._id), t])), [tasks]);
  const meUser = ws.currentUser || currentUser || {};
  const mine = useMemo(() => tasks.filter((t) => isMyTask(t, meUser)), [tasks, meUser]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = mine.filter((t) => !isCompletedTask(t));
  const rank = (t) => PRIORITY_META[t.priority]?.rank || 2;
  const byUrgency = (a, b) => rank(b) - rank(a) || (new Date(a.endDate || 8.64e15) - new Date(b.endDate || 8.64e15));

  const inProgress = open.filter((t) => ['in_progress', 'review'].includes(getColumnForTask(t))).sort(byUrgency);
  const nextUp = open.filter((t) => getColumnForTask(t) === 'todo' && !isBlocked(t, tasksById)).sort(byUrgency);
  const attention = open.filter((t) => (isOverdue(t) && getColumnForTask(t) !== 'review') || isBlocked(t, tasksById)).sort(byUrgency);
  const doneSinceYesterday = mine.filter((t) => { const r = getResolvedTime(t); return r !== null && r >= startOfDay(-1); });

  const loadStandup = useCallback(() => {
    if (!token) return;
    axios.get(`${API()}/api/it/standups`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => setStandup((r.data?.data?.standups || []).find((s) => s.userName === me) || null))
      .catch(() => setStandup(null));
  }, [token, me]);
  useEffect(loadStandup, [loadStandup, ws.live?.standups]);

  const myWeek = useMemo(() => {
    const meUser = (ws.users || []).find((u) => displayNameForUser(u) === me) || ws.currentUser || currentUser || {};
    const perf = buildPerformance({ tasks, members: [meUser], periodId: 'week', aliasesOf: (u) => getUserAliases(u), nameOf: () => me });
    return perf.rows[0];
  }, [tasks, ws.users, ws.currentUser, currentUser, me]);

  const members = useMemo(() => (ws.users || []).filter(isActiveTeamMember).map(displayNameForUser).filter(Boolean).sort(), [ws.users]);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const open$ = (id) => ws.openIssue?.(id);
  const actions = (t) => <TaskQuickActions task={t} isLead={isLead} onUpdated={ws.patchTask} />;
  // Leads: the team's work waiting for sign-off (the Team Leader never sees the Manager's own work: the list is already filtered).
  const toReview = isLead ? tasks.filter((t) => getColumnForTask(t) === 'review' && !isCompletedTask(t) && !mine.includes(t) && (ws.taskRights?.(t)?.signOff ?? true)).sort(byUrgency) : [];

  return (
    <VStack align="stretch" spacing={4}>
      <Flex justify="space-between" align="flex-end" flexWrap="wrap" gap={2}>
        <Box>
          <Heading size="md">{greeting}{me ? `, ${me.split(' ')[0]}` : ''}</Heading>
          <Text fontSize="13px" color={muted}>
            {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
            {' · '}{inProgress.length} in progress, {nextUp.length} up next{attention.length ? `, ${attention.length} need attention` : ''}
          </Text>
        </Box>
        {myWeek && (
          <HStack spacing={4} fontSize="12px" color={muted}>
            <Box textAlign="right"><Text fontWeight="800" fontSize="lg" color="inherit">{myWeek.finished}</Text><Text>finished this week</Text></Box>
            <Box textAlign="right"><Text fontWeight="800" fontSize="lg">{formatDuration(myWeek.medianCycle)}</Text><Text>typical time</Text></Box>
            <Box textAlign="right"><Text fontWeight="800" fontSize="lg">{myWeek.onTimePct === null ? '—' : `${Math.round(myWeek.onTimePct)}%`}</Text><Text>on time</Text></Box>
            <Box textAlign="right"><Text fontWeight="800" fontSize="lg">{myWeek.kudos}</Text><Text>kudos</Text></Box>
          </HStack>
        )}
      </Flex>

      <SimpleGrid columns={{ base: 1, md: 2, xl: 4 }} spacing={3}>
        <Column title="In progress" icon={FiPlay} color="blue.400" items={inProgress} onOpen={open$}
          empty="Nothing in progress. Pick something from Up next."
          renderRight={(t) => (getColumnForTask(t) === 'review'
            ? <Badge colorScheme="purple" fontSize="9px">waiting for review</Badge>
            : actions(t))} />
        <Column title="Up next" icon={FiSkipForward} color="gray.400" items={nextUp} onOpen={open$}
          empty="Your queue is empty."
          renderRight={(t) => (
            <HStack spacing={1}>
              {t.workflowStatus === 'rejected'
                ? <Badge colorScheme="orange" fontSize="9px">returned</Badge>
                : <Badge colorScheme={PRIORITY_META[t.priority]?.color || 'gray'} fontSize="9px">{PRIORITY_META[t.priority]?.label || 'Normal'}</Badge>}
              {actions(t)}
            </HStack>
          )} />
        <Column title="Needs attention" icon={FiAlertTriangle} color="red.400" items={attention} onOpen={open$}
          empty="Nothing overdue or blocked. 🎉"
          renderRight={(t) => (isBlocked(t, tasksById) ? <Badge colorScheme="red" fontSize="9px">blocked</Badge> : <Badge colorScheme="orange" fontSize="9px">overdue</Badge>)} />
        <DutiesColumn duties={duties} tasks={mine} onOpen={open$} />
      </SimpleGrid>

      {isLead && toReview.length > 0 && (
        <Column title="Waiting for your review" icon={FiCheck} color="purple.400" items={toReview} onOpen={open$}
          empty="" renderRight={(t) => (
            <HStack spacing={1}>
              <Text fontSize="11px" color={muted} noOfLines={1} maxW="140px">{(t.assignedTo || []).join(', ')}</Text>
              {actions(t)}
            </HStack>
          )} />
      )}

      <FoldCard
        title="My stand-up"
        icon={FiCoffee}
        isOpen={standupOpen}
        onToggle={() => setStandupOpen((v) => !v)}
        summary={(
          <>
            {standup && <Badge colorScheme="green" fontSize="9px"><Icon as={FiCheck} mr={0.5} />checked in</Badge>}
            {standup === null && <Text fontSize="12px" color={muted}>Not written yet today</Text>}
          </>
        )}
      >
        {standup && !editing && (
          <Flex justify="flex-end"><Button size="xs" variant="ghost" leftIcon={<FiEdit2 />} onClick={() => setEditing(true)}>Edit</Button></Flex>
        )}
        {standup === undefined ? null : (!standup || editing) ? (
          <StandupForm initial={standup} doneItems={doneSinceYesterday} todayCandidates={[...inProgress, ...nextUp]}
            onSaved={(s) => { setStandup(s); setEditing(false); setStandupOpen(false); }} />
        ) : (
          <VStack align="stretch" spacing={1} fontSize="13px">
            {(standup.todayTaskIds || []).map((id) => {
              const t = tasksById.get(idOf(id));
              return t ? <Text key={id}>→ {getIssueKey(t) ? `${getIssueKey(t)} ` : ''}{getTaskTitle(t)}</Text> : null;
            })}
            {standup.today && <Text>→ {standup.today}</Text>}
            {standup.blockers ? <Text color="red.400">⚠ {standup.blockers}</Text> : <Text color={muted}>No blockers.</Text>}
          </VStack>
        )}
      </FoldCard>

      {isLead && <TeamStandup token={token} live={ws.live?.standups} members={members} tasksById={tasksById} onOpen={open$} />}
    </VStack>
  );
}
