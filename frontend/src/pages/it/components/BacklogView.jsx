import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  Progress,
  Select,
  Text,
  Tooltip,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import {
  FiChevronDown,
  FiChevronRight,
  FiEdit2,
  FiMoreHorizontal,
  FiPlay,
  FiPlus,
  FiCheckCircle,
  FiTrash2,
  FiZap,
} from 'react-icons/fi';
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import TaskDetailModal from './TaskDetailModal';
import IssueTypeIcon from './IssueTypeIcon';
import { StartSprintModal, CompleteSprintModal } from './SprintActionModals';
import {
  KANBAN_COLUMNS,
  formatDate,
  getColumnForTask,
  getTaskTitle,
  initialsFor,
  isCompletedTask,
} from '../utils/itProject';
import {
  ISSUE_TYPE_LIST,
  getIssueKey,
  idOf,
  sortByRank,
  sumPoints,
} from '../utils/itIssue';

const API = () => import.meta.env.VITE_API_URL;
const BACKLOG = 'backlog';
const COLUMN_SCHEME = { todo: 'gray', in_progress: 'blue', review: 'purple', done: 'green' };
const BRAND = '#2d6a4f';

function IssueRow({ task, index, onOpen, epicById }) {
  const rowBg = useColorModeValue('white', 'gray.800');
  const hoverBg = useColorModeValue('gray.50', 'whiteAlpha.100');
  const borderColor = useColorModeValue('gray.100', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const pointsBg = useColorModeValue('gray.100', 'whiteAlpha.200');
  const column = getColumnForTask(task);
  const epic = task.epic ? epicById.get(idOf(task.epic)) : null;
  const done = isCompletedTask(task);

  return (
    <Draggable draggableId={String(task._id)} index={index}>
      {(provided, snapshot) => (
        <Flex
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          align="center"
          gap={3}
          px={3}
          py={2}
          bg={rowBg}
          borderBottom="1px solid"
          borderColor={borderColor}
          boxShadow={snapshot.isDragging ? 'lg' : undefined}
          _hover={{ bg: hoverBg }}
          cursor="pointer"
          onClick={() => onOpen(task)}
        >
          <IssueTypeIcon task={task} size={16} />
          <Text fontSize="12px" fontWeight="700" color={muted} minW="62px" textDecoration={done ? 'line-through' : undefined}>
            {getIssueKey(task) || '—'}
          </Text>
          <Text fontSize="13px" flex={1} noOfLines={1}>{getTaskTitle(task)}</Text>
          {epic && (
            <Badge colorScheme="purple" variant="subtle" fontSize="9px" maxW="140px" isTruncated display={{ base: 'none', md: 'inline-block' }}>
              {getTaskTitle(epic)}
            </Badge>
          )}
          {(task.labels || []).slice(0, 2).map((l) => (
            <Badge key={l} variant="outline" fontSize="9px" textTransform="none" display={{ base: 'none', lg: 'inline-block' }}>{l}</Badge>
          ))}
          <Badge colorScheme={COLUMN_SCHEME[column]} fontSize="9px" minW="78px" textAlign="center">
            {KANBAN_COLUMNS.find((c) => c.key === column)?.label}
          </Badge>
          <Tooltip label="Story points">
            <Text fontSize="11px" fontWeight="700" bg={pointsBg} borderRadius="full" px={2} minW="26px" textAlign="center">
              {task.storyPoints ?? '-'}
            </Text>
          </Tooltip>
          {(task.assignedTo || []).length > 0 ? (
            <Tooltip label={task.assignedTo.join(', ')}>
              <Avatar size="xs" name={task.assignedTo[0]} getInitials={() => initialsFor(task.assignedTo[0])} />
            </Tooltip>
          ) : (
            <Avatar size="xs" bg="gray.300" />
          )}
        </Flex>
      )}
    </Draggable>
  );
}

function QuickCreate({ onCreate }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState('story');
  const muted = useColorModeValue('gray.500', 'gray.400');

  if (!open) {
    return (
      <Button size="sm" variant="ghost" leftIcon={<FiPlus />} color={muted} fontWeight="600" onClick={() => setOpen(true)} w="100%" justifyContent="flex-start" borderRadius={0}>
        Create issue
      </Button>
    );
  }
  const submit = async () => {
    if (!title.trim()) return;
    await onCreate({ title: title.trim(), type });
    setTitle('');
  };
  return (
    <HStack p={2} spacing={2}>
      <Select size="sm" w="140px" value={type} onChange={(e) => setType(e.target.value)}>
        {ISSUE_TYPE_LIST.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
      </Select>
      <Input
        size="sm"
        autoFocus
        placeholder="What needs to be done? (Enter to create, Esc to cancel)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} onClick={submit}>Create</Button>
    </HStack>
  );
}

export default function BacklogView({
  project,
  sprints = [],
  tasks = [],
  users = [],
  fetchTasks,
  permissions,
  onSprintsChanged,
  onEditSprint,
  onDeleteSprint,
  onCreateSprint,
}) {
  const toast = useToast();
  const token = useUserStore((s) => s.currentUser?.token);
  const ws = useITWorkspace();
  const sectionBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const panelBg = useColorModeValue('white', 'gray.800');
  const activeEpicBg = useColorModeValue('purple.50', 'rgba(124,58,237,0.18)');

  const [activeTask, setActiveTask] = useState(null);
  const [collapsed, setCollapsed] = useState({});
  const [orderOverride, setOrderOverride] = useState({});
  const [sprintOverride, setSprintOverride] = useState({});
  const [epicFilter, setEpicFilter] = useState('all');
  const [showEpics, setShowEpics] = useState(true);
  const [startTarget, setStartTarget] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);

  const canManage = Boolean(permissions?.canCreateTasks || permissions?.canDeleteTasks);

  const projectTasks = useMemo(() => (
    tasks
      .filter((t) => t.taskKind !== 'quick' && idOf(t.project) === idOf(project._id))
      .map((t) => (sprintOverride[t._id] !== undefined ? { ...t, sprint: sprintOverride[t._id] } : t))
  ), [tasks, project._id, sprintOverride]);

  const epics = useMemo(() => projectTasks.filter((t) => t.issueType === 'epic').sort(sortByRank), [projectTasks]);
  const epicById = useMemo(() => new Map(epics.map((e) => [idOf(e._id), e])), [epics]);
  const workItems = useMemo(() => projectTasks.filter((t) => t.issueType !== 'epic'), [projectTasks]);

  const filtered = useMemo(() => workItems.filter((t) => {
    if (epicFilter === 'all') return true;
    if (epicFilter === 'none') return !t.epic;
    return idOf(t.epic) === epicFilter;
  }), [workItems, epicFilter]);

  const visibleSprints = useMemo(() => (
    sprints
      .filter((s) => s.status !== 'completed')
      .sort((a, b) => {
        if (a.status === 'active' && b.status !== 'active') return -1;
        if (b.status === 'active' && a.status !== 'active') return 1;
        return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
      })
  ), [sprints]);

  const sections = useMemo(() => {
    const bySection = (sectionId) => {
      const list = filtered.filter((t) => (sectionId === BACKLOG ? !t.sprint : idOf(t.sprint) === sectionId));
      const override = orderOverride[sectionId];
      if (override) {
        const pos = new Map(override.map((id, i) => [id, i]));
        return list.sort((a, b) => (pos.get(a._id) ?? 1e9) - (pos.get(b._id) ?? 1e9));
      }
      return list.sort(sortByRank);
    };
    return [
      ...visibleSprints.map((s) => ({ id: idOf(s._id), sprint: s, tasks: bySection(idOf(s._id)) })),
      { id: BACKLOG, sprint: null, tasks: bySection(BACKLOG) },
    ];
  }, [filtered, visibleSprints, orderOverride]);

  const hasActiveSprint = sprints.some((s) => s.status === 'active');
  const allSprintTasks = (sprintId) => workItems.filter((t) => idOf(t.sprint) === sprintId);

  const persistRank = async (sectionId, orderedIds) => {
    try {
      await axios.put(`${API()}/api/it-projects/${project._id}/rank`, { orderedIds }, { headers: { Authorization: `Bearer ${token}` } });
    } catch (err) {
      toast({ title: 'Could not save order', description: err?.response?.data?.message, status: 'error' });
    }
  };

  const handleDragEnd = async (result) => {
    const { source, destination, draggableId } = result;
    if (!destination) return;
    const fromId = source.droppableId;
    const toId = destination.droppableId;
    if (fromId === toId && source.index === destination.index) return;

    const fromSection = sections.find((s) => s.id === fromId);
    const toSection = sections.find((s) => s.id === toId);
    if (!fromSection || !toSection) return;

    const toIds = toSection.tasks.map((t) => t._id).filter((id) => id !== draggableId);
    toIds.splice(destination.index, 0, draggableId);

    setOrderOverride((prev) => ({ ...prev, [toId]: toIds }));

    // Apply locally first so the move is instant; the server catches up.
    const rankOf = new Map(toIds.map((id, i) => [id, (i + 1) * 1000]));
    if (fromId !== toId) {
      const nextSprint = toId === BACKLOG ? null : toId;
      setSprintOverride((prev) => ({ ...prev, [draggableId]: nextSprint }));
      ws.patchTask?.({ _id: draggableId, sprint: nextSprint });
    }
    if (epicFilter === 'all') toIds.forEach((id) => ws.patchTask?.({ _id: id, rank: rankOf.get(id) }));

    try {
      await Promise.all([
        fromId !== toId
          ? axios.put(`${API()}/api/it/${draggableId}`, { sprint: toId === BACKLOG ? null : toId }, { headers: { Authorization: `Bearer ${token}` } })
          : null,
        // Only persist a full order when the user isn't viewing a filtered subset.
        epicFilter === 'all' ? persistRank(toId, toIds) : null,
      ]);
    } catch (err) {
      toast({ title: 'Could not move issue', description: err?.response?.data?.message, status: 'error' });
      await fetchTasks?.();
    }
    setSprintOverride((prev) => {
      const next = { ...prev };
      delete next[draggableId];
      return next;
    });
    setOrderOverride((prev) => {
      const next = { ...prev };
      delete next[toId];
      return next;
    });
  };

  const quickCreate = async (sectionId, { title, type }) => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      await axios.post(`${API()}/api/it`, {
        taskName: title,
        issueType: type,
        projectType: 'internal',
        platform: 'General',
        actionType: 'Function',
        taskKind: 'project',
        status: 'pending',
        workflowStatus: 'pending',
        priority: 'normal',
        startDate: today,
        project: project._id,
        sprint: sectionId === BACKLOG ? null : sectionId,
        epic: type !== 'epic' && epicFilter !== 'all' && epicFilter !== 'none' ? epicFilter : null,
      }, { headers: { Authorization: `Bearer ${token}` } });
      fetchTasks?.();
    } catch (err) {
      toast({ title: 'Could not create issue', description: err?.response?.data?.message, status: 'error' });
    }
  };

  const createEpic = () => {
    const name = window.prompt('Epic name');
    if (name && name.trim()) quickCreate(BACKLOG, { title: name.trim(), type: 'epic' });
  };

  return (
    <Flex gap={4} align="flex-start">
      {/* Epics panel */}
      {showEpics && (
        <Box w="240px" flexShrink={0} bg={panelBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={3} display={{ base: 'none', lg: 'block' }}>
          <Flex justify="space-between" align="center" mb={2}>
            <HStack spacing={1.5}>
              <Icon as={FiZap} color="purple.500" />
              <Text fontSize="13px" fontWeight="700">Epics</Text>
            </HStack>
            {canManage && (
              <Tooltip label="Create epic">
                <IconButton size="xs" variant="ghost" icon={<FiPlus />} aria-label="Create epic" onClick={createEpic} />
              </Tooltip>
            )}
          </Flex>
          <VStack align="stretch" spacing={1}>
            {[{ id: 'all', label: 'All issues' }, { id: 'none', label: 'Issues without epic' }].map((opt) => (
              <Box
                key={opt.id}
                px={2}
                py={1.5}
                borderRadius="md"
                cursor="pointer"
                fontSize="13px"
                fontWeight={epicFilter === opt.id ? '700' : '500'}
                bg={epicFilter === opt.id ? activeEpicBg : undefined}
                onClick={() => setEpicFilter(opt.id)}
              >
                {opt.label}
              </Box>
            ))}
            {epics.map((epic) => {
              const children = workItems.filter((t) => idOf(t.epic) === idOf(epic._id));
              const doneCount = children.filter(isCompletedTask).length;
              const pct = children.length ? Math.round((doneCount / children.length) * 100) : 0;
              const selected = epicFilter === idOf(epic._id);
              return (
                <Box
                  key={epic._id}
                  px={2}
                  py={2}
                  borderRadius="md"
                  cursor="pointer"
                  bg={selected ? activeEpicBg : undefined}
                  border="1px solid"
                  borderColor={selected ? 'purple.300' : 'transparent'}
                  onClick={() => setEpicFilter(selected ? 'all' : idOf(epic._id))}
                  onDoubleClick={() => setActiveTask(epic)}
                >
                  <Flex justify="space-between" align="center" mb={1}>
                    <Text fontSize="12px" fontWeight="700" noOfLines={1}>{getTaskTitle(epic)}</Text>
                    <Button size="xs" variant="link" fontSize="10px" onClick={(e) => { e.stopPropagation(); setActiveTask(epic); }}>Open</Button>
                  </Flex>
                  <Progress value={pct} size="xs" colorScheme="purple" borderRadius="full" />
                  <Text fontSize="10px" color={muted} mt={0.5}>{doneCount}/{children.length} done · {getIssueKey(epic)}</Text>
                </Box>
              );
            })}
            {epics.length === 0 && (
              <Text fontSize="12px" color={muted} px={2}>Epics group related work into a bigger goal.</Text>
            )}
          </VStack>
        </Box>
      )}

      <Box flex={1} minW={0}>
        <Flex justify="space-between" mb={3} gap={2} flexWrap="wrap">
          <Button size="xs" variant="ghost" onClick={() => setShowEpics((v) => !v)} display={{ base: 'none', lg: 'inline-flex' }} leftIcon={<FiZap />}>
            {showEpics ? 'Hide epics' : 'Show epics'}
          </Button>
          {canManage && (
            <Button size="sm" variant="outline" leftIcon={<FiPlus />} onClick={onCreateSprint} borderRadius="lg">
              Create sprint
            </Button>
          )}
        </Flex>

        <DragDropContext onDragEnd={handleDragEnd}>
          <VStack align="stretch" spacing={4}>
            {sections.map((section) => {
              const { sprint } = section;
              const isCollapsed = collapsed[section.id];
              const scope = sprint ? allSprintTasks(section.id) : section.tasks;
              const counts = { todo: 0, in_progress: 0, review: 0, done: 0 };
              scope.forEach((t) => { counts[getColumnForTask(t)] += 1; });
              return (
                <Box key={section.id} bg={sectionBg} border="1px solid" borderColor={sprint?.status === 'active' ? 'blue.200' : borderColor} borderRadius="xl" overflow="hidden">
                  <Flex px={3} py={2.5} align="center" justify="space-between" gap={2} flexWrap="wrap">
                    <HStack spacing={2} minW={0} cursor="pointer" onClick={() => setCollapsed((p) => ({ ...p, [section.id]: !p[section.id] }))}>
                      <Icon as={isCollapsed ? FiChevronRight : FiChevronDown} />
                      <Text fontSize="14px" fontWeight="700">{sprint ? sprint.name : 'Backlog'}</Text>
                      {sprint?.status === 'active' && <Badge colorScheme="blue">Active</Badge>}
                      {sprint && (sprint.startDate || sprint.endDate) && (
                        <Text fontSize="12px" color={muted}>{formatDate(sprint.startDate) || '—'} – {formatDate(sprint.endDate) || '—'}</Text>
                      )}
                      <Text fontSize="12px" color={muted}>({scope.length} issue{scope.length === 1 ? '' : 's'})</Text>
                    </HStack>
                    <HStack spacing={2}>
                      <HStack spacing={1}>
                        <Tooltip label="To do"><Badge colorScheme="gray">{counts.todo + counts.review}</Badge></Tooltip>
                        <Tooltip label="In progress"><Badge colorScheme="blue">{counts.in_progress}</Badge></Tooltip>
                        <Tooltip label="Done"><Badge colorScheme="green">{counts.done}</Badge></Tooltip>
                        <Tooltip label="Total story points"><Badge variant="outline">{sumPoints(scope)} pts</Badge></Tooltip>
                      </HStack>
                      {sprint && canManage && sprint.status === 'planned' && (
                        <Tooltip label={hasActiveSprint ? 'Complete the active sprint first' : (scope.length === 0 ? 'Add issues first' : '')}>
                          <Button
                            size="xs"
                            leftIcon={<FiPlay />}
                            bg={BRAND}
                            color="white"
                            _hover={{ bg: '#3a7d5c' }}
                            isDisabled={hasActiveSprint || scope.length === 0}
                            onClick={() => setStartTarget(sprint)}
                          >
                            Start sprint
                          </Button>
                        </Tooltip>
                      )}
                      {sprint && canManage && sprint.status === 'active' && (
                        <Button size="xs" leftIcon={<FiCheckCircle />} colorScheme="blue" onClick={() => setCompleteTarget(sprint)}>
                          Complete sprint
                        </Button>
                      )}
                      {sprint && canManage && (
                        <Menu placement="bottom-end">
                          <MenuButton as={IconButton} size="xs" variant="ghost" icon={<FiMoreHorizontal />} aria-label="Sprint actions" />
                          <MenuList fontSize="sm">
                            <MenuItem icon={<FiEdit2 />} onClick={() => onEditSprint?.(sprint)}>Edit sprint</MenuItem>
                            {onDeleteSprint && <MenuItem icon={<FiTrash2 />} color="red.500" onClick={() => onDeleteSprint(sprint)}>Delete sprint</MenuItem>}
                          </MenuList>
                        </Menu>
                      )}
                    </HStack>
                  </Flex>
                  {sprint?.goal && !isCollapsed && (
                    <Text px={10} pb={2} fontSize="12px" color={muted} mt={-1}>Goal: {sprint.goal}</Text>
                  )}
                  {!isCollapsed && (
                    <Box borderTop="1px solid" borderColor={borderColor}>
                      <Droppable droppableId={section.id}>
                        {(provided, snapshot) => (
                          <Box
                            ref={provided.innerRef}
                            {...provided.droppableProps}
                            minH="44px"
                            bg={snapshot.isDraggingOver ? 'blue.50' : undefined}
                            _dark={snapshot.isDraggingOver ? { bg: 'whiteAlpha.100' } : undefined}
                          >
                            {section.tasks.map((task, index) => (
                              <IssueRow key={task._id} task={task} index={index} onOpen={setActiveTask} epicById={epicById} />
                            ))}
                            {provided.placeholder}
                            {section.tasks.length === 0 && (
                              <Text fontSize="12px" color={muted} textAlign="center" py={3}>
                                {sprint ? 'Plan this sprint by dragging issues here from the backlog.' : 'Your backlog is empty.'}
                              </Text>
                            )}
                          </Box>
                        )}
                      </Droppable>
                      {permissions?.canCreateTasks && (
                        <QuickCreate onCreate={(payload) => quickCreate(section.id, payload)} />
                      )}
                    </Box>
                  )}
                </Box>
              );
            })}
          </VStack>
        </DragDropContext>
      </Box>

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

      <StartSprintModal
        isOpen={Boolean(startTarget)}
        sprint={startTarget}
        sprintTasks={startTarget ? allSprintTasks(idOf(startTarget._id)) : []}
        onClose={() => setStartTarget(null)}
        onDone={() => { onSprintsChanged?.(); fetchTasks?.(); }}
      />
      <CompleteSprintModal
        isOpen={Boolean(completeTarget)}
        sprint={completeTarget}
        sprintTasks={completeTarget ? allSprintTasks(idOf(completeTarget._id)) : []}
        otherSprints={sprints}
        onClose={() => setCompleteTarget(null)}
        onDone={() => { onSprintsChanged?.(); fetchTasks?.(); }}
      />
    </Flex>
  );
}
