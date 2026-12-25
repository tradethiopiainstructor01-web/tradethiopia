import React, { useMemo, useState } from 'react';
import {
  Avatar,
  AvatarGroup,
  Badge,
  Box,
  Checkbox,
  Flex,
  HStack,
  Icon,
  Select,
  Spinner,
  Table,
  TableContainer,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiArrowDown, FiArrowUp, FiMessageSquare } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import TaskDetailModal from './TaskDetailModal';
import BulkActionBar from './BulkActionBar';
import IssueTypeIcon from './IssueTypeIcon';
import { getIssueKey } from '../utils/itIssue';
import {
  KANBAN_COLUMNS,
  PRIORITY_META,
  formatDate,
  getColumnForTask,
  getTaskTitle,
  initialsFor,
  isOverdue,
} from '../utils/itProject';

export default function ProjectTasksTable({
  tasks = [],
  users = [],
  loading,
  fetchTasks,
  permissions,
  sprints = [],
  projectId,
}) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const ws = useITWorkspace();

  const cardBg = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const rowSelected = useColorModeValue('blue.50', 'rgba(59,130,246,0.16)');

  const [activeTask, setActiveTask] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [sortField, setSortField] = useState('dueDate');
  const [sortAsc, setSortAsc] = useState(true);

  const canBulk = Boolean(permissions?.canCreateTasks || permissions?.canDeleteTasks);

  const sprintNameById = useMemo(() => {
    const map = new Map();
    sprints.forEach((s) => map.set(String(s._id), s.name));
    return map;
  }, [sprints]);

  const sortedTasks = useMemo(() => {
    const copy = [...tasks];
    const dir = sortAsc ? 1 : -1;
    return copy.sort((a, b) => {
      if (sortField === 'key') {
        return ((a.issueNumber || 0) - (b.issueNumber || 0)) * dir;
      }
      if (sortField === 'points') {
        return ((Number(a.storyPoints) || 0) - (Number(b.storyPoints) || 0)) * dir;
      }
      if (sortField === 'title') {
        return getTaskTitle(a).localeCompare(getTaskTitle(b)) * dir;
      }
      if (sortField === 'priority') {
        const ra = (PRIORITY_META[a.priority] || PRIORITY_META.normal).rank;
        const rb = (PRIORITY_META[b.priority] || PRIORITY_META.normal).rank;
        return (ra - rb) * dir;
      }
      if (sortField === 'status') {
        return getColumnForTask(a).localeCompare(getColumnForTask(b)) * dir;
      }
      const da = a.endDate ? new Date(a.endDate).getTime() : Number.MAX_SAFE_INTEGER;
      const db = b.endDate ? new Date(b.endDate).getTime() : Number.MAX_SAFE_INTEGER;
      return (da - db) * dir;
    });
  }, [tasks, sortField, sortAsc]);

  const toggleSort = (field) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    ));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === sortedTasks.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(sortedTasks.map((t) => t._id));
    }
  };

  const handleStatusChange = async (task, columnKey) => {
    const column = KANBAN_COLUMNS.find((c) => c.key === columnKey);
    if (!column) return;
    setBusyId(task._id);
    try {
      const { data } = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/it/${task._id}/workflow`,
        { workflowStatus: column.workflow },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (data?.data && ws.patchTask) ws.patchTask(data.data);
      else await fetchTasks?.();
    } catch (err) {
      toast({ title: 'Could not update status', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSprintChange = async (task, nextSprintId) => {
    setBusyId(task._id);
    try {
      await axios.post(
        `${import.meta.env.VITE_API_URL}/api/it/bulk`,
        {
          ids: [task._id],
          action: 'move',
          payload: { project: projectId || null, sprint: nextSprintId === 'backlog' ? null : nextSprintId },
        },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      ws.patchTask?.({ _id: task._id, sprint: nextSprintId === 'backlog' ? null : nextSprintId });
      toast({ title: 'Sprint updated', status: 'success', duration: 1500 });
    } catch (err) {
      toast({ title: 'Could not move task', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <Flex justify="center" py={14}>
        <Spinner />
      </Flex>
    );
  }

  const SortHeader = ({ field, label }) => (
    <Th cursor="pointer" userSelect="none" onClick={() => toggleSort(field)} _hover={{ color: '#2d6a4f' }}>
      <HStack spacing={1}>
        <Text>{label}</Text>
        {sortField === field && <Icon as={sortAsc ? FiArrowUp : FiArrowDown} boxSize={3} />}
      </HStack>
    </Th>
  );

  return (
    <Box>
      <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" overflow="hidden" boxShadow="xs">
        <TableContainer>
          <Table size="sm">
            <Thead>
              <Tr>
                {canBulk && (
                  <Th w="36px">
                    <Checkbox
                      size="sm"
                      isChecked={sortedTasks.length > 0 && selectedIds.length === sortedTasks.length}
                      isIndeterminate={selectedIds.length > 0 && selectedIds.length < sortedTasks.length}
                      onChange={toggleSelectAll}
                    />
                  </Th>
                )}
                <SortHeader field="key" label="Key" />
                <SortHeader field="title" label="Summary" />
                <SortHeader field="status" label="Status" />
                <SortHeader field="priority" label="Priority" />
                <Th>Sprint</Th>
                <SortHeader field="points" label="Pts" />
                <Th>Assignees</Th>
                <SortHeader field="dueDate" label="Due Date" />
              </Tr>
            </Thead>
            <Tbody>
              {sortedTasks.length === 0 ? (
                <Tr>
                  <Td colSpan={canBulk ? 9 : 8} textAlign="center" py={8} color={mutedColor} fontSize="xs">
                    No tasks match the current view.
                  </Td>
                </Tr>
              ) : sortedTasks.map((task) => {
                const colKey = getColumnForTask(task);
                const overdue = isOverdue(task);
                const priority = PRIORITY_META[task.priority] || PRIORITY_META.normal;
                const sprintId = task.sprint?._id || task.sprint;
                const sprintLabel = sprintId ? (sprintNameById.get(String(sprintId)) || 'Sprint') : 'Backlog';
                const commentCount = Array.isArray(task.comments) ? task.comments.length : 0;

                return (
                  <Tr
                    key={task._id}
                    bg={selectedIds.includes(task._id) ? rowSelected : undefined}
                    _hover={{ bg: selectedIds.includes(task._id) ? rowSelected : rowHover }}
                    cursor="pointer"
                    userSelect={selectedIds.length ? 'none' : undefined}
                    onClick={(e) => {
                      // While anything is selected (or with Ctrl/Cmd/Shift), a click selects instead of opening.
                      if (canBulk && (selectedIds.length > 0 || e.ctrlKey || e.metaKey || e.shiftKey)) {
                        toggleSelect(task._id);
                        return;
                      }
                      setActiveTask(task);
                    }}
                  >
                    {canBulk && (
                      <Td onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          size="sm"
                          isChecked={selectedIds.includes(task._id)}
                          onChange={() => toggleSelect(task._id)}
                        />
                      </Td>
                    )}
                    <Td whiteSpace="nowrap">
                      <HStack spacing={1.5}>
                        <IssueTypeIcon task={task} size={14} />
                        <Text fontSize="12px" fontWeight="700" color={mutedColor}>{getIssueKey(task) || '—'}</Text>
                      </HStack>
                    </Td>
                    <Td maxW="280px">
                      <HStack spacing={1.5}>
                        <Text fontWeight="700" fontSize="13px" noOfLines={1}>
                          {getTaskTitle(task)}
                        </Text>
                        {commentCount > 0 && (
                          <HStack spacing={0.5} color={mutedColor} fontSize="10px" flexShrink={0}>
                            <Icon as={FiMessageSquare} boxSize={2.5} />
                            <Text>{commentCount}</Text>
                          </HStack>
                        )}
                      </HStack>
                      {task.description && (
                        <Text fontSize="11px" color={mutedColor} noOfLines={1}>{task.description}</Text>
                      )}
                    </Td>
                    <Td onClick={(e) => e.stopPropagation()} minW="130px">
                      <Select
                        size="xs"
                        value={colKey}
                        isDisabled={busyId === task._id}
                        borderRadius="lg"
                        fontWeight="600"
                        onChange={(e) => handleStatusChange(task, e.target.value)}
                      >
                        {KANBAN_COLUMNS.map((col) => (
                          <option key={col.key} value={col.key}>{col.label}</option>
                        ))}
                      </Select>
                    </Td>
                    <Td>
                      <Badge colorScheme={priority.color} borderRadius="full" fontSize="10px" px={2} variant="subtle">
                        {priority.label}
                      </Badge>
                    </Td>
                    <Td onClick={(e) => e.stopPropagation()} minW="125px">
                      {canBulk && sprints.length > 0 ? (
                        <Select
                          size="xs"
                          value={sprintId ? String(sprintId) : 'backlog'}
                          isDisabled={busyId === task._id}
                          borderRadius="lg"
                          fontWeight="600"
                          onChange={(e) => handleSprintChange(task, e.target.value)}
                        >
                          <option value="backlog">Backlog</option>
                          {sprints.map((s) => (
                            <option key={s._id} value={s._id}>{s.name}</option>
                          ))}
                        </Select>
                      ) : (
                        <Badge variant="outline" borderRadius="full" fontSize="10px" colorScheme={sprintId ? 'green' : 'gray'}>
                          {sprintLabel}
                        </Badge>
                      )}
                    </Td>
                    <Td isNumeric fontSize="12px" fontWeight="700">{task.storyPoints ?? '—'}</Td>
                    <Td>
                      {(task.assignedTo || []).length > 0 ? (
                        <AvatarGroup size="xs" max={3}>
                          {task.assignedTo.map((name) => (
                            <Avatar key={name} name={name} getInitials={() => initialsFor(name)} />
                          ))}
                        </AvatarGroup>
                      ) : (
                        <Text fontSize="11px" color={mutedColor}>Unassigned</Text>
                      )}
                    </Td>
                    <Td>
                      {task.endDate ? (
                        <Badge colorScheme={overdue ? 'red' : 'gray'} variant="subtle" borderRadius="full" fontSize="10px">
                          {overdue ? `Overdue • ${formatDate(task.endDate)}` : formatDate(task.endDate)}
                        </Badge>
                      ) : (
                        <Text fontSize="11px" color={mutedColor}>—</Text>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </TableContainer>
      </Box>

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
            if (deletedId) {
              setActiveTask(null);
            } else if (updated) {
              setActiveTask(updated);
            }
            if (deletedId) fetchTasks?.();
          }}
        />
      )}
    </Box>
  );
}
