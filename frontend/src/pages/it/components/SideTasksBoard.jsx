import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  Input,
  InputGroup,
  InputLeftElement,
  SimpleGrid,
  Switch,
  Text,
  Tooltip,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiCheckCircle, FiClock, FiPlay, FiPlus, FiSearch, FiSend } from 'react-icons/fi';
import { useITWorkspace } from '../ITWorkspaceContext';
import TaskQuickActions from './TaskQuickActions';
import {
  PRIORITY_META,
  displayNameForUser,
  formatDate,
  getColumnForTask,
  getTaskTitle,
  isActiveTeamMember,
  isCompletedTask,
  isOverdue,
  isSideTask,
} from '../utils/itProject';
import { getResolvedTime } from '../utils/itIssue';
import { isAssigneeOf } from '../utils/itRbac';

const BRAND = '#2d6a4f';
const DAY = 86400000;
const COLUMNS = [
  { key: 'todo', label: 'To do', icon: FiClock, color: 'gray.400' },
  { key: 'in_progress', label: 'In progress', icon: FiPlay, color: 'blue.400' },
  { key: 'review', label: 'Waiting for review', icon: FiSend, color: 'purple.400' },
  { key: 'done', label: 'Done · last 7 days', icon: FiCheckCircle, color: 'green.400' },
];

const peopleOf = (t) => ((t.assignedTo || []).length ? t.assignedTo : [t.taskLeader].filter(Boolean));

function Card({ children, ...rest }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  return <Box bg={bg} border="1px solid" borderColor={border} borderRadius="xl" boxShadow="xs" {...rest}>{children}</Box>;
}

function TaskCard({ task, onOpen, onUpdated }) {
  const rights = useITWorkspace().taskRights?.(task) || {};
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.600');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const late = !isCompletedTask(task) && getColumnForTask(task) !== 'review' && isOverdue(task);
  const priority = PRIORITY_META[task.priority];
  return (
    <Box
      bg={bg}
      border="1px solid"
      borderColor={late ? 'red.300' : border}
      borderRadius="lg"
      p={2.5}
      cursor="pointer"
      _hover={{ boxShadow: 'sm' }}
      onClick={() => onOpen(task._id)}
    >
      <Text fontSize="13px" fontWeight="600" noOfLines={2}>{getTaskTitle(task)}</Text>
      {task.workflowStatus === 'rejected' && task.progressNote && (
        <Text fontSize="11px" color="orange.500" noOfLines={2} mt={0.5}>Returned: {task.progressNote}</Text>
      )}
      <Flex mt={2} align="center" gap={1.5} wrap="wrap">
        <Text fontSize="11px" color={muted} noOfLines={1} flex="1" minW="80px">{peopleOf(task).join(', ') || 'Unassigned'}</Text>
        {task.workflowStatus === 'rejected' && <Badge colorScheme="orange" fontSize="9px">returned</Badge>}
        {priority && ['high', 'urgent'].includes(task.priority) && <Badge colorScheme={priority.color} fontSize="9px">{priority.label}</Badge>}
        {task.endDate && !isCompletedTask(task) && (
          <Badge colorScheme={late ? 'red' : 'gray'} fontSize="9px" variant={late ? 'solid' : 'subtle'}>
            {late ? 'overdue' : 'due'} {formatDate(task.endDate)}
          </Badge>
        )}
      </Flex>
      {getColumnForTask(task) === 'review' && rights.why === 'own' && !isCompletedTask(task) && (
        <Text fontSize="11px" color="purple.500" mt={1}>Waiting for the IT Manager</Text>
      )}
      <Box mt={2}>
        <TaskQuickActions task={task} isLead onUpdated={onUpdated} />
      </Box>
    </Box>
  );
}

// The four columns, shared with the Team Leader's own list.
export function SideTaskColumns({ tasks }) {
  const ws = useITWorkspace();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const byColumn = (key) => tasks
    .filter((t) => getColumnForTask(t) === key)
    .sort((a, b) => (isOverdue(b) - isOverdue(a)) || (new Date(a.endDate || 8.64e15) - new Date(b.endDate || 8.64e15)));
  return (
    <SimpleGrid columns={{ base: 1, md: 2, xl: 4 }} spacing={3} alignItems="start">
      {COLUMNS.map((col) => {
        const items = byColumn(col.key);
        return (
          <Card key={col.key} p={3}>
            <HStack mb={2}>
              <Icon as={col.icon} color={col.color} />
              <Text fontWeight="800" fontSize="sm">{col.label}</Text>
              <Badge borderRadius="full">{items.length}</Badge>
            </HStack>
            <VStack align="stretch" spacing={2} maxH="65vh" overflowY="auto">
              {items.map((t) => <TaskCard key={t._id} task={t} onOpen={(id) => ws.openIssue?.(id)} onUpdated={ws.patchTask} />)}
              {!items.length && <Text fontSize="12px" color={muted} py={3} textAlign="center">Nothing here.</Text>}
            </VStack>
          </Card>
        );
      })}
    </SimpleGrid>
  );
}

export default function SideTasksBoard({ onNewSideTask }) {
  const ws = useITWorkspace();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const chipBg = useColorModeValue('gray.50', 'whiteAlpha.100');
  const [person, setPerson] = useState('');
  const [query, setQuery] = useState('');
  const [lateOnly, setLateOnly] = useState(false);

  const team = useMemo(() => (ws.users || []).filter(isActiveTeamMember), [ws.users]);
  const sideTasks = useMemo(() => {
    const weekAgo = Date.now() - 7 * DAY;
    return (ws.tasks || []).filter((t) => {
      if (!isSideTask(t)) return false;
      if (!isCompletedTask(t)) return true;
      const resolved = getResolvedTime(t);
      return resolved !== null && resolved >= weekAgo;
    });
  }, [ws.tasks]);

  // One row per team member: open, overdue, waiting for review.
  const people = useMemo(() => team.map((u) => {
    const theirs = sideTasks.filter((t) => isAssigneeOf(t, u) && !isCompletedTask(t));
    return {
      user: u,
      name: displayNameForUser(u).trim(),
      open: theirs.length,
      late: theirs.filter((t) => getColumnForTask(t) !== 'review' && isOverdue(t)).length,
      review: theirs.filter((t) => getColumnForTask(t) === 'review').length,
    };
  }).sort((a, b) => b.late - a.late || b.open - a.open || a.name.localeCompare(b.name)), [team, sideTasks]);

  const selectedUser = people.find((p) => p.name === person)?.user;
  const shown = sideTasks.filter((t) => {
    if (selectedUser && !isAssigneeOf(t, selectedUser)) return false;
    if (lateOnly && !(isOverdue(t) && !isCompletedTask(t) && getColumnForTask(t) !== 'review')) return false;
    if (query && !`${getTaskTitle(t)} ${t.description || ''} ${(t.assignedTo || []).join(' ')}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });
  const openCount = sideTasks.filter((t) => !isCompletedTask(t)).length;
  const lateCount = sideTasks.filter((t) => !isCompletedTask(t) && getColumnForTask(t) !== 'review' && isOverdue(t)).length;
  const reviewCount = sideTasks.filter((t) => getColumnForTask(t) === 'review' && !isCompletedTask(t)).length;
  const unassigned = sideTasks.filter((t) => !isCompletedTask(t) && !peopleOf(t).length).length;

  return (
    <VStack align="stretch" spacing={4}>
      <Flex justify="space-between" align="flex-end" wrap="wrap" gap={3}>
        <Box>
          <Text fontSize="13px" color={muted}>
            Small jobs outside projects and sprints. {openCount} open
            {lateCount ? `, ${lateCount} overdue` : ''}{reviewCount ? `, ${reviewCount} waiting for your review` : ''}
            {unassigned ? `, ${unassigned} unassigned` : ''}.
          </Text>
        </Box>
        <Button size="sm" bg={BRAND} color="white" _hover={{ opacity: 0.9 }} leftIcon={<FiPlus />} onClick={onNewSideTask}>
          New side task
        </Button>
      </Flex>

      {/* Who has what */}
      <Card p={3}>
        <Flex gap={2} wrap="wrap">
          <Button size="sm" variant={person ? 'ghost' : 'solid'} onClick={() => setPerson('')}>Everyone</Button>
          {people.map((p) => (
            <Tooltip key={p.name} label={`${p.open} open · ${p.late} overdue · ${p.review} waiting for review`}>
              <Button
                size="sm"
                variant={person === p.name ? 'solid' : 'ghost'}
                bg={person === p.name ? undefined : chipBg}
                onClick={() => setPerson(person === p.name ? '' : p.name)}
                leftIcon={<Avatar size="2xs" name={p.name} src={p.user.profileImage || p.user.photo} />}
              >
                <Text as="span" fontWeight="600">{p.name.split(' ')[0]}</Text>
                <Badge ml={1.5} borderRadius="full" fontSize="9px">{p.open}</Badge>
                {p.late > 0 && <Badge ml={1} colorScheme="red" borderRadius="full" fontSize="9px">{p.late} late</Badge>}
              </Button>
            </Tooltip>
          ))}
        </Flex>
        <Flex mt={3} gap={3} align="center" wrap="wrap">
          <InputGroup size="sm" maxW="280px">
            <InputLeftElement pointerEvents="none"><Icon as={FiSearch} color={muted} /></InputLeftElement>
            <Input placeholder="Search side tasks" value={query} onChange={(e) => setQuery(e.target.value)} borderRadius="md" />
          </InputGroup>
          <HStack as="label" spacing={2} cursor="pointer">
            <Switch size="sm" colorScheme="red" isChecked={lateOnly} onChange={(e) => setLateOnly(e.target.checked)} />
            <Text fontSize="13px"><Icon as={FiAlertTriangle} color="red.400" mr={1} />Overdue only</Text>
          </HStack>
        </Flex>
      </Card>

      <SideTaskColumns tasks={shown} />
    </VStack>
  );
}
