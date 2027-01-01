import React, { useMemo, useState } from 'react';
import {
  Avatar,
  AvatarGroup,
  Badge,
  Box,
  Checkbox,
  Flex,
  HStack,
  Heading,
  Icon,
  Spinner,
  Text,
  Tooltip,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiAlertOctagon, FiCalendar, FiCheckSquare, FiChevronDown, FiChevronRight, FiMessageSquare } from 'react-icons/fi';
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import TaskDetailModal from './TaskDetailModal';
import BulkActionBar from './BulkActionBar';
import IssueTypeIcon from './IssueTypeIcon';
import {
  KANBAN_COLUMNS,
  getColumnForTask,
  getTaskTitle,
  formatDate,
  isOverdue,
  initialsFor,
} from '../utils/itProject';
import {
  getIssueKey,
  getSubtaskProgress,
  idOf,
  isBlocked,
  sortByRank,
  sumPoints,
} from '../utils/itIssue';

const priorityColor = { urgent: 'red', high: 'orange', normal: 'blue', low: 'gray' };
const PRIORITY_ARROW = { urgent: '⇈', high: '↑', normal: '', low: '↓' };
const COLUMN_ACCENT = { todo: '#94a3b8', in_progress: '#2563eb', review: '#7c3aed', done: '#10b981' };
const LANE_SEP = '::';

function ProjectCard({ task, index, onOpen, selectable, isSelected, onToggleSelect, tasksById, epicById, selectionMode }) {
  const cardBg = useColorModeValue('white', 'gray.800');
  const selectedBg = useColorModeValue('blue.50', 'rgba(59,130,246,0.16)');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const pointsBg = useColorModeValue('gray.100', 'whiteAlpha.200');
  const overdue = isOverdue(task);
  const commentCount = Array.isArray(task.comments) ? task.comments.length : 0;
  const subtasks = getSubtaskProgress(task);
  const blocked = isBlocked(task, tasksById);
  const epic = task.epic ? epicById.get(idOf(task.epic)) : null;
  const points = task.storyPoints;
  const done = getColumnForTask(task) === 'done';

  return (
    <Draggable draggableId={String(task._id)} index={index}>
      {(provided, snapshot) => (
        <Box
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          onClick={(e) => {
            // In selection mode (or with Ctrl/Cmd/Shift) a click selects instead of opening.
            if (selectable && (selectionMode || e.ctrlKey || e.metaKey || e.shiftKey)) {
              onToggleSelect(task._id);
              return;
            }
            onOpen(task);
          }}
          bg={isSelected ? selectedBg : cardBg}
          userSelect={selectionMode ? 'none' : undefined}
          border="1px solid"
          borderColor={isSelected ? 'blue.400' : (blocked ? 'red.300' : (snapshot.isDragging ? 'blue.300' : borderColor))}
          borderRadius="lg"
          p={3}
          mb={2}
          cursor="pointer"
          boxShadow={snapshot.isDragging ? 'lg' : 'xs'}
          transition="box-shadow 0.15s ease"
          _hover={{ boxShadow: 'md' }}
        >
          <HStack align="flex-start" spacing={2} mb={2}>
            {selectable && (
              <Checkbox
                size="sm"
                isChecked={isSelected}
                onClick={(e) => e.stopPropagation()}
                onChange={() => onToggleSelect(task._id)}
                mt={0.5}
                colorScheme="blue"
              />
            )}
            <Text
              fontSize="13px"
              fontWeight="600"
              noOfLines={3}
              lineHeight="1.35"
              flex={1}
              textDecoration={done ? 'line-through' : undefined}
              color={done ? mutedColor : undefined}
            >
              {getTaskTitle(task)}
            </Text>
          </HStack>

          {(epic || (task.labels || []).length > 0) && (
            <HStack spacing={1} mb={2} flexWrap="wrap">
              {epic && (
                <Badge colorScheme="purple" variant="subtle" fontSize="9px" borderRadius="sm" maxW="140px" isTruncated>
                  {getTaskTitle(epic)}
                </Badge>
              )}
              {(task.labels || []).slice(0, 3).map((label) => (
                <Badge key={label} variant="outline" fontSize="9px" borderRadius="sm" textTransform="none">{label}</Badge>
              ))}
            </HStack>
          )}

          <HStack spacing={1.5} flexWrap="wrap" mb={2}>
            {blocked && (
              <Tooltip label="Blocked by an unfinished issue">
                <Badge colorScheme="red" fontSize="9px" display="inline-flex" alignItems="center" gap={0.5}>
                  <Icon as={FiAlertOctagon} boxSize={2.5} /> Blocked
                </Badge>
              </Tooltip>
            )}
            {task.endDate && !done && (
              <Badge colorScheme={overdue ? 'red' : 'gray'} fontSize="9px" variant="subtle" display="inline-flex" alignItems="center">
                <Icon as={FiCalendar} boxSize={2.5} mr={1} />
                {formatDate(task.endDate)}
              </Badge>
            )}
            {subtasks.total > 0 && (
              <HStack spacing={0.5} color={subtasks.done === subtasks.total ? 'green.500' : mutedColor} fontSize="10px" fontWeight="600">
                <Icon as={FiCheckSquare} boxSize={3} />
                <Text>{subtasks.done}/{subtasks.total}</Text>
              </HStack>
            )}
            {commentCount > 0 && (
              <HStack spacing={0.5} color={mutedColor} fontSize="10px" fontWeight="600">
                <Icon as={FiMessageSquare} boxSize={3} />
                <Text>{commentCount}</Text>
              </HStack>
            )}
          </HStack>

          <HStack justify="space-between" align="center">
            <HStack spacing={1.5}>
              <IssueTypeIcon task={task} size={14} />
              <Text fontSize="11px" fontWeight="700" color={mutedColor} textDecoration={done ? 'line-through' : undefined}>
                {getIssueKey(task) || '—'}
              </Text>
              {PRIORITY_ARROW[task.priority] && (
                <Tooltip label={`${task.priority} priority`}>
                  <Text fontSize="12px" fontWeight="900" color={`${priorityColor[task.priority]}.500`}>{PRIORITY_ARROW[task.priority]}</Text>
                </Tooltip>
              )}
            </HStack>
            <HStack spacing={1.5}>
              {points !== null && points !== undefined && (
                <Tooltip label="Story points">
                  <Text fontSize="10px" fontWeight="700" bg={pointsBg} borderRadius="full" px={1.5} minW="18px" textAlign="center">{points}</Text>
                </Tooltip>
              )}
              {(task.assignedTo || []).length > 0 ? (
                <AvatarGroup size="xs" max={2}>
                  {task.assignedTo.map((name) => (
                    <Avatar key={name} name={name} getInitials={() => initialsFor(name)} />
                  ))}
                </AvatarGroup>
              ) : (
                <Avatar size="xs" bg="gray.300" />
              )}
            </HStack>
          </HStack>
        </Box>
      )}
    </Draggable>
  );
}

const groupTasks = (tasks) => {
  const grouped = Object.fromEntries(KANBAN_COLUMNS.map((col) => [col.key, []]));
  tasks.forEach((task) => { grouped[getColumnForTask(task)].push(task); });
  Object.values(grouped).forEach((list) => list.sort(sortByRank));
  return grouped;
};

export default function ProjectsKanban({
  tasks = [],
  users = [],
  loading,
  fetchTasks,
  permissions,
  sprints = [],
  projectId,
  project,
  swimlane = 'none',
}) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const ws = useITWorkspace();
  const token = currentUser?.token;
  const columnBg = useColorModeValue('gray.100', 'whiteAlpha.50');
  const columnHeaderColor = useColorModeValue('gray.600', 'gray.300');
  const laneHeaderBg = useColorModeValue('white', 'gray.800');
  const [activeTask, setActiveTask] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [pendingMoves, setPendingMoves] = useState({});
  const [collapsedLanes, setCollapsedLanes] = useState({});

  const canBulk = Boolean(permissions?.canCreateTasks || permissions?.canDeleteTasks);
  const allTasks = ws.tasks?.length ? ws.tasks : tasks;
  const tasksById = useMemo(() => new Map(allTasks.map((t) => [idOf(t._id), t])), [allTasks]);
  const epicById = useMemo(() => new Map(allTasks.filter((t) => t.issueType === 'epic').map((t) => [idOf(t._id), t])), [allTasks]);

  // Epics are planned in the backlog/timeline; the board shows the work items.
  const projectTasks = useMemo(() => (
    tasks
      .filter((task) => task.taskKind !== 'quick' && task.issueType !== 'epic')
      .map((task) => (pendingMoves[task._id] ? { ...task, workflowStatus: pendingMoves[task._id] } : task))
  ), [tasks, pendingMoves]);

  const lanes = useMemo(() => {
    if (swimlane === 'assignee') {
      const map = new Map();
      projectTasks.forEach((t) => {
        const laneKey = (t.assignedTo || [])[0] || 'Unassigned';
        if (!map.has(laneKey)) map.set(laneKey, []);
        map.get(laneKey).push(t);
      });
      return [...map.entries()]
        .sort(([a], [b]) => (a === 'Unassigned' ? 1 : b === 'Unassigned' ? -1 : a.localeCompare(b)))
        .map(([key, list]) => ({ key, label: key, columns: groupTasks(list), count: list.length, points: sumPoints(list) }));
    }
    if (swimlane === 'epic') {
      const map = new Map();
      projectTasks.forEach((t) => {
        const laneKey = idOf(t.epic) || 'none';
        if (!map.has(laneKey)) map.set(laneKey, []);
        map.get(laneKey).push(t);
      });
      return [...map.entries()]
        .sort(([a], [b]) => (a === 'none' ? 1 : b === 'none' ? -1 : 0))
        .map(([key, list]) => {
          const epic = epicById.get(key);
          return {
            key,
            label: epic ? `${getIssueKey(epic)} ${getTaskTitle(epic)}` : 'No epic',
            columns: groupTasks(list),
            count: list.length,
            points: sumPoints(list),
          };
        });
    }
    return [{ key: 'all', label: null, columns: groupTasks(projectTasks), count: projectTasks.length }];
  }, [projectTasks, swimlane, epicById]);

  const columnTotals = useMemo(() => {
    const totals = {};
    KANBAN_COLUMNS.forEach((col) => {
      const list = projectTasks.filter((t) => getColumnForTask(t) === col.key);
      totals[col.key] = { count: list.length, points: sumPoints(list) };
    });
    return totals;
  }, [projectTasks]);

  const wipLimits = project?.wipLimits || {};

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleDragEnd = async (result) => {
    const { destination, source, draggableId } = result;
    if (!destination) return;
    const [, destCol] = destination.droppableId.split(LANE_SEP);
    const [, srcCol] = source.droppableId.split(LANE_SEP);
    if (destCol === srcCol) return;

    const column = KANBAN_COLUMNS.find((col) => col.key === destCol);
    if (!column) return;
    if (destCol === 'done' && !permissions?.canApproveTasks) {
      toast({ title: 'Move it to Review instead', description: 'A team lead or the IT Manager marks work as done after reviewing it.', status: 'info', duration: 4000 });
      return;
    }

    const rights = ws.taskRights?.((ws.tasks || []).find((t) => String(t._id) === draggableId));
    if (rights?.viewOnly || (destCol === 'done' && rights && !rights.signOff)) {
      toast({ title: 'The IT Manager approves this task', description: rights.viewOnly ? 'You can follow it, but not change it.' : 'Move it to Review when it is ready.', status: 'info', duration: 4000 });
      return;
    }

    setPendingMoves((prev) => ({ ...prev, [draggableId]: column.workflow }));
    try {
      const { data } = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/it/${draggableId}/workflow`,
        { workflowStatus: column.workflow },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (data?.data && ws.patchTask) ws.patchTask(data.data);
      else await fetchTasks?.();
    } catch (err) {
      toast({ title: 'Could not move issue', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setPendingMoves((prev) => {
        const next = { ...prev };
        delete next[draggableId];
        return next;
      });
    }
  };

  if (loading) {
    return <Flex justify="center" py={20}><Spinner /></Flex>;
  }

  const colWidth = { base: '250px', md: '272px' };

  return (
    <Box>
      <DragDropContext onDragEnd={handleDragEnd}>
        <Box overflowX="auto" pb={2}>
          <Box minW="fit-content">
            {/* Column headers */}
            <Flex gap={3} mb={2}>
              {KANBAN_COLUMNS.map((column) => {
                const limit = Number(wipLimits[column.key]) || 0;
                const over = limit > 0 && columnTotals[column.key].count > limit;
                return (
                  <Flex
                    key={column.key}
                    w={colWidth}
                    minW={colWidth}
                    justify="space-between"
                    align="center"
                    px={3}
                    py={2}
                    borderRadius="lg"
                    bg={over ? 'red.50' : columnBg}
                    _dark={over ? { bg: 'rgba(220,38,38,0.15)' } : undefined}
                    borderTop="3px solid"
                    borderTopColor={over ? 'red.400' : COLUMN_ACCENT[column.key]}
                  >
                    <HStack spacing={2}>
                      <Heading size="xs" fontSize="11px" color={over ? 'red.600' : columnHeaderColor} textTransform="uppercase" letterSpacing="0.04em">
                        {column.label}
                      </Heading>
                      <Text fontSize="11px" fontWeight="700" color={over ? 'red.600' : columnHeaderColor}>
                        {columnTotals[column.key].count}{limit > 0 ? ` / ${limit}` : ''}
                      </Text>
                    </HStack>
                    {over ? (
                      <Tooltip label={`WIP limit of ${limit} exceeded`}>
                        <Badge colorScheme="red" fontSize="9px">MAX</Badge>
                      </Tooltip>
                    ) : columnTotals[column.key].points > 0 && (
                      <Tooltip label="Story points">
                        <Badge fontSize="9px" borderRadius="full">{columnTotals[column.key].points} pts</Badge>
                      </Tooltip>
                    )}
                  </Flex>
                );
              })}
            </Flex>

            {lanes.map((lane) => {
              const collapsed = collapsedLanes[lane.key];
              return (
                <Box key={lane.key} mb={lane.label ? 3 : 0}>
                  {lane.label && (
                    <HStack
                      spacing={2}
                      px={2}
                      py={1.5}
                      mb={2}
                      bg={laneHeaderBg}
                      borderRadius="md"
                      cursor="pointer"
                      onClick={() => setCollapsedLanes((prev) => ({ ...prev, [lane.key]: !prev[lane.key] }))}
                    >
                      <Icon as={collapsed ? FiChevronRight : FiChevronDown} />
                      {swimlane === 'assignee' && <Avatar size="2xs" name={lane.label} getInitials={() => initialsFor(lane.label)} />}
                      <Text fontSize="13px" fontWeight="700" noOfLines={1}>{lane.label}</Text>
                      <Text fontSize="12px" color="gray.500">({lane.count} issue{lane.count === 1 ? '' : 's'}{lane.points ? `, ${lane.points} pts` : ''})</Text>
                    </HStack>
                  )}
                  {!collapsed && (
                    <Flex gap={3} align="stretch">
                      {KANBAN_COLUMNS.map((column) => (
                        <Box key={column.key} w={colWidth} minW={colWidth} bg={columnBg} borderRadius="lg" p={2}>
                          <Droppable droppableId={`${lane.key}${LANE_SEP}${column.key}`}>
                            {(provided, snapshot) => (
                              <Box
                                ref={provided.innerRef}
                                {...provided.droppableProps}
                                minH={lane.label ? '50px' : '120px'}
                                borderRadius="md"
                                bg={snapshot.isDraggingOver ? 'blackAlpha.50' : undefined}
                                transition="background 0.15s"
                              >
                                {lane.columns[column.key].map((task, index) => (
                                  <ProjectCard
                                    key={task._id}
                                    task={task}
                                    index={index}
                                    onOpen={setActiveTask}
                                    selectable={canBulk}
                                    isSelected={selectedIds.includes(task._id)}
                                    onToggleSelect={toggleSelect}
                                    tasksById={tasksById}
                                    epicById={epicById}
                                    selectionMode={selectedIds.length > 0}
                                  />
                                ))}
                                {provided.placeholder}
                                {lane.columns[column.key].length === 0 && !lane.label && (
                                  <Text fontSize="xs" color="gray.400" textAlign="center" py={4}>Drop issues here</Text>
                                )}
                              </Box>
                            )}
                          </Droppable>
                        </Box>
                      ))}
                    </Flex>
                  )}
                </Box>
              );
            })}
          </Box>
        </Box>
      </DragDropContext>

      {canBulk && (
        <BulkActionBar
          selectedIds={selectedIds}
          users={users}
          sprints={sprints}
          projectId={projectId}
          onClear={() => setSelectedIds([])}
          onDone={() => { setSelectedIds([]); fetchTasks?.(); }}
        />
      )}

      {activeTask && (
        <TaskDetailModal
          task={activeTask}
          users={users}
          permissions={permissions}
          onClose={() => setActiveTask(null)}
          onChanged={(updated, deletedId) => {
            if (deletedId) setActiveTask(null);
            else if (updated) setActiveTask(updated);
            if (deletedId) fetchTasks?.();
          }}
        />
      )}
    </Box>
  );
}

