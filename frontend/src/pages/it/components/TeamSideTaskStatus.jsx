// Team Leader: the status of side tasks given to other people. Look and remind; the
// IT Manager's tasks cannot be changed from here.
import { useMemo, useState } from 'react';
import {
  Avatar, Badge, Box, Button, Flex, HStack, Icon, Input, InputGroup, InputLeftElement, Popover, PopoverArrow, PopoverBody,
  PopoverContent, PopoverTrigger, Select, Text, Textarea, VStack, useColorModeValue, useToast,
} from '@chakra-ui/react';
import { FiBell, FiSearch } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import { displayNameForUser, formatDate, getColumnForTask, getTaskTitle, isCompletedTask, isOverdue } from '../utils/itProject';
import { timeAgo } from '../utils/itIssue';
import { getUserTaskAliases } from '../utils/itRbac';
import { workersOf } from '../utils/leaderRules';
import TaskQuickActions from './TaskQuickActions';

const AGAIN_MS = 2 * 60 * 60 * 1000;
const STATUS = {
  todo: { label: 'To do', color: 'gray' },
  in_progress: { label: 'In progress', color: 'blue' },
  review: { label: 'Waiting for review', color: 'purple' },
  done: { label: 'Done', color: 'green' },
};
const isLate = (t) => !isCompletedTask(t) && getColumnForTask(t) !== 'review' && isOverdue(t);
const lastReminder = (t) => [...(t.auditLog || [])].reverse().find((a) => a.action === 'reminder_sent');

function NotifyButton({ task, who }) {
  const ws = useITWorkspace();
  const toast = useToast();
  const token = useUserStore((s) => s.currentUser?.token);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const last = lastReminder(task);
  const recent = last && Date.now() - new Date(last.createdAt).getTime() < AGAIN_MS;

  const send = async (onClose) => {
    setBusy(true);
    try {
      const { data } = await axios.post(`${import.meta.env.VITE_API_URL}/api/it/${task._id}/nudge`, { note: note.trim() }, { headers: { Authorization: `Bearer ${token}` } });
      ws.patchTask?.(data?.data);
      toast({ title: `Reminder sent to ${who}`, status: 'success', duration: 2500 });
      setNote('');
      onClose();
    } catch (error) {
      toast({ title: 'The reminder was not sent', description: error.response?.data?.message || 'Check your internet connection and try again.', status: 'error', duration: 5000 });
    } finally { setBusy(false); }
  };

  if (recent) return <Text fontSize="12px" color="green.500" whiteSpace="nowrap">Reminded {timeAgo(last.createdAt)}</Text>;
  return (
    <Popover placement="bottom-end" isLazy>
      {({ onClose }) => (
        <>
          <PopoverTrigger><Button size="xs" variant="outline" leftIcon={<FiBell />}>Notify</Button></PopoverTrigger>
          <PopoverContent w="280px">
            <PopoverArrow />
            <PopoverBody>
              <VStack align="stretch" spacing={2}>
                <Text fontSize="13px" fontWeight="600">Remind {who}</Text>
                <Textarea size="sm" rows={2} maxLength={300} placeholder="Add a short message (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
                <Button size="sm" colorScheme="green" isLoading={busy} onClick={() => send(onClose)}>Send reminder</Button>
              </VStack>
            </PopoverBody>
          </PopoverContent>
        </>
      )}
    </Popover>
  );
}

export default function TeamSideTaskStatus({ tasks, canRemind }) {
  const ws = useITWorkspace();
  const card = useColorModeValue('white', 'gray.800');
  const line = useColorModeValue('gray.100', 'gray.700');
  const hover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const [show, setShow] = useState('open');
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = tasks.filter((t) => {
      if (show === 'open' && isCompletedTask(t)) return false;
      if (show === 'late' && !isLate(t)) return false;
      if (show === 'review' && (isCompletedTask(t) || getColumnForTask(t) !== 'review')) return false;
      if (show === 'done' && !isCompletedTask(t)) return false;
      return !q || `${getTaskTitle(t)} ${(t.assignedTo || []).join(' ')}`.toLowerCase().includes(q);
    });
    const people = new Map();
    shown.forEach((t) => {
      const names = workersOf(t);
      (names.length ? names : ['']).forEach((n) => {
        const user = (ws.users || []).find((u) => getUserTaskAliases(u).includes(n));
        const stored = (t.assignedTo || []).find((a) => String(a).trim().toLowerCase() === n) || t.taskLeader;
        const name = n ? (displayNameForUser(user || {}).trim() || String(stored).trim()) : 'Nobody yet';
        if (!people.has(name)) people.set(name, { name, user, tasks: [] });
        people.get(name).tasks.push(t);
      });
    });
    return [...people.values()].map((g) => ({
      ...g,
      late: g.tasks.filter(isLate).length,
      tasks: g.tasks.sort((a, b) => Number(isLate(b)) - Number(isLate(a)) || new Date(a.endDate || 8.64e15) - new Date(b.endDate || 8.64e15)),
    })).sort((a, b) => b.late - a.late || a.name.localeCompare(b.name));
  }, [tasks, show, query, ws.users]);

  return (
    <VStack align="stretch" spacing={4}>
      <Flex gap={3} wrap="wrap">
        <InputGroup size="sm" maxW="280px">
          <InputLeftElement pointerEvents="none"><Icon as={FiSearch} color={muted} /></InputLeftElement>
          <Input placeholder="Search a task or a person" value={query} onChange={(e) => setQuery(e.target.value)} borderRadius="md" />
        </InputGroup>
        <Select size="sm" w="200px" borderRadius="md" aria-label="Which tasks" value={show} onChange={(e) => setShow(e.target.value)}>
          <option value="open">Not finished</option>
          <option value="late">Overdue</option>
          <option value="review">Waiting for review</option>
          <option value="done">Done in the last 7 days</option>
        </Select>
      </Flex>
      {!groups.length && <Text color={muted} textAlign="center" py={10}>No side tasks here.</Text>}
      {groups.map((g) => (
        <Box key={g.name} bg={card} border="1px solid" borderColor={line} borderRadius="xl" boxShadow="xs" overflow="hidden">
          <HStack px={4} py={3} borderBottom="1px solid" borderColor={line}>
            <Avatar size="sm" name={g.name} src={g.user?.profileImage || g.user?.photo} />
            <Text fontWeight="700" flex={1}>{g.name}</Text>
            <Badge borderRadius="full">{g.tasks.length} {g.tasks.length === 1 ? 'task' : 'tasks'}</Badge>
            {g.late > 0 && <Badge colorScheme="red" borderRadius="full">{g.late} late</Badge>}
          </HStack>
          {g.tasks.map((t) => {
            const status = STATUS[getColumnForTask(t)] || STATUS.todo;
            const rights = ws.taskRights?.(t) || {};
            const waiting = isCompletedTask(t) || getColumnForTask(t) === 'review';
            return (
              <Flex key={t._id} px={4} py={2.5} gap={3} align="center" wrap="wrap" _hover={{ bg: hover }}>
                <Box flex="1" minW="200px" as="button" type="button" textAlign="left" onClick={() => ws.openIssue?.(t._id)}>
                  <Text fontSize="14px" fontWeight="600" noOfLines={2}>{getTaskTitle(t)}</Text>
                  <Text fontSize="12px" color={muted}>
                    {rights.viewOnly ? 'Given by the IT Manager' : 'Given by you or the team'}
                    {t.endDate ? ` · due ${formatDate(t.endDate)}` : ''}
                  </Text>
                </Box>
                {isLate(t) && <Badge colorScheme="red" variant="solid">Overdue</Badge>}
                <Badge colorScheme={status.color}>{status.label}</Badge>
                <TaskQuickActions task={t} isLead onUpdated={ws.patchTask} />
                {canRemind && !waiting && g.name !== 'Nobody yet' && <NotifyButton task={t} who={g.name} />}
              </Flex>
            );
          })}
        </Box>
      ))}
    </VStack>
  );
}
