import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Heading,
  SimpleGrid,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import { useITWorkspace } from '../ITWorkspaceContext';
import IssueTypeIcon from './IssueTypeIcon';
import {
  KANBAN_COLUMNS,
  formatDate,
  getColumnForTask,
  getTaskTitle,
  initialsFor,
  isCompletedTask,
  isOverdue,
} from '../utils/itProject';
import { formatHours, getIssueKey, idOf, timeAgo } from '../utils/itIssue';

const COLUMN_SCHEME = { todo: 'gray', in_progress: 'blue', review: 'purple', done: 'green' };
const displayName = (user = {}) => user.fullName || user.name || user.username || user.email || '';
const WEEK = 7 * 24 * 60 * 60 * 1000;

function IssueLine({ task, projectName, onOpen }) {
  const hover = useColorModeValue('gray.50', 'whiteAlpha.100');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const col = getColumnForTask(task);
  const overdue = isOverdue(task);
  return (
    <Flex align="center" gap={3} px={3} py={2.5} borderRadius="md" cursor="pointer" _hover={{ bg: hover }} onClick={() => onOpen(task._id)}>
      <IssueTypeIcon task={task} size={16} />
      <Box flex={1} minW={0}>
        <Text fontSize="13px" fontWeight="600" noOfLines={1}>{getTaskTitle(task)}</Text>
        <Text fontSize="11px" color={muted} noOfLines={1}>
          {getIssueKey(task) || (task.taskKind === 'quick' ? 'Side task' : 'Task')}{projectName ? ` · ${projectName}` : ''} · updated {timeAgo(task.updatedAt)}
        </Text>
      </Box>
      {task.endDate && !isCompletedTask(task) && (
        <Badge colorScheme={overdue ? 'red' : 'gray'} variant="subtle" fontSize="10px">{overdue ? 'Overdue ' : 'Due '}{formatDate(task.endDate)}</Badge>
      )}
      <Badge colorScheme={COLUMN_SCHEME[col]} fontSize="10px" minW="80px" textAlign="center">
        {KANBAN_COLUMNS.find((c) => c.key === col)?.label}
      </Badge>
    </Flex>
  );
}

export default function MyWorkView() {
  const { tasks = [], projects = [], currentUser, openIssue } = useITWorkspace();
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const [showDone, setShowDone] = useState(false);

  const me = displayName(currentUser || {});
  const projectName = useMemo(() => new Map(projects.map((p) => [idOf(p._id), p.name])), [projects]);
  const nameOf = (t) => projectName.get(idOf(t.project)) || '';

  const mine = useMemo(() => tasks.filter((t) => (t.assignedTo || []).includes(me) || t.taskLeader === me), [tasks, me]);
  const open = mine.filter((t) => !isCompletedTask(t));
  const watching = tasks.filter((t) => (t.watchers || []).includes(me));
  const recent = [...tasks]
    .filter((t) => t.updatedAt && Date.now() - new Date(t.updatedAt).getTime() < 14 * 24 * 60 * 60 * 1000)
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    .slice(0, 30);
  const doneRecently = mine
    .filter((t) => isCompletedTask(t))
    .sort((a, b) => new Date(b.resolvedAt || b.updatedAt || 0) - new Date(a.resolvedAt || a.updatedAt || 0))
    .slice(0, 20);

  const loggedThisWeek = tasks.reduce((sum, t) => sum + (t.workLogs || [])
    .filter((l) => l.userName === me && Date.now() - new Date(l.loggedAt).getTime() < WEEK)
    .reduce((s, l) => s + (Number(l.hours) || 0), 0), 0);
  const dueThisWeek = open.filter((t) => t.endDate && new Date(t.endDate).getTime() - Date.now() < WEEK && !isOverdue(t)).length;
  const overdue = open.filter(isOverdue).length;

  const groups = ['in_progress', 'review', 'todo'].map((key) => ({
    key,
    label: KANBAN_COLUMNS.find((c) => c.key === key)?.label,
    items: open.filter((t) => getColumnForTask(t) === key)
      .sort((a, b) => new Date(a.endDate || 8.64e15) - new Date(b.endDate || 8.64e15)),
  }));

  const Tile = ({ label, value, tone }) => (
    <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
      <Text fontSize="12px" color={muted} fontWeight="600">{label}</Text>
      <Text fontSize="2xl" fontWeight="800" color={tone}>{value}</Text>
    </Box>
  );

  const List = ({ items, empty }) => (
    <VStack align="stretch" spacing={0.5}>
      {items.length === 0 && <Text fontSize="sm" color={muted} p={3}>{empty}</Text>}
      {items.map((t) => <IssueLine key={t._id} task={t} projectName={nameOf(t)} onOpen={openIssue} />)}
    </VStack>
  );

  return (
    <Box>
      <HStack spacing={3} mb={4}>
        <Avatar size="md" name={me} getInitials={() => initialsFor(me)} bg="#2d6a4f" color="white" />
        <Box>
          <Heading size="md">Your work</Heading>
          <Text fontSize="sm" color={muted}>Everything assigned to you, across all projects and side tasks.</Text>
        </Box>
      </HStack>

      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3} mb={4}>
        <Tile label="Open & assigned to me" value={open.length} />
        <Tile label="Due in the next 7 days" value={dueThisWeek} tone={dueThisWeek ? 'orange.500' : undefined} />
        <Tile label="Overdue" value={overdue} tone={overdue ? 'red.500' : undefined} />
        <Tile label="Logged this week" value={formatHours(loggedThisWeek)} />
      </SimpleGrid>

      <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
        <Tabs colorScheme="green" size="sm">
          <TabList>
            <Tab fontWeight="700">Assigned to me ({open.length})</Tab>
            <Tab fontWeight="700">Watching ({watching.length})</Tab>
            <Tab fontWeight="700">Recently updated</Tab>
          </TabList>
          <TabPanels>
            <TabPanel px={0}>
              {groups.map((g) => g.items.length > 0 && (
                <Box key={g.key} mb={4}>
                  <Text fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" mb={1} px={3}>
                    {g.label} ({g.items.length})
                  </Text>
                  <List items={g.items} empty="" />
                </Box>
              ))}
              {open.length === 0 && <Text fontSize="sm" color={muted} p={3}>Nothing open is assigned to you. 🎉</Text>}
              <Button size="xs" variant="link" mt={2} px={3} onClick={() => setShowDone((v) => !v)}>
                {showDone ? 'Hide recently completed' : `Show recently completed (${doneRecently.length})`}
              </Button>
              {showDone && <Box mt={2}><List items={doneRecently} empty="No completed work yet." /></Box>}
            </TabPanel>
            <TabPanel px={0}>
              <List items={watching} empty="You aren't watching any issues. Use the eye button on an issue to follow it." />
            </TabPanel>
            <TabPanel px={0}>
              <List items={recent} empty="No activity in the last 14 days." />
            </TabPanel>
          </TabPanels>
        </Tabs>
      </Box>
    </Box>
  );
}
