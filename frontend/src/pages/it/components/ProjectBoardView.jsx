import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isAssigneeOf } from '../utils/itRbac';
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  InputGroup,
  InputLeftElement,
  Progress,
  Select,
  Spinner,
  Text,
  useColorModeValue,
  useDisclosure,
  useToast,
} from '@chakra-ui/react';
import {
  FiAlertCircle,
  FiBarChart2,
  FiCalendar,
  FiCheckCircle,
  FiEdit2,
  FiFlag,
  FiLayers,
  FiList,
  FiPlay,
  FiSearch,
  FiTrash2,
  FiTarget,
  FiTrello,
  FiUser,
  FiUsers,
} from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import ProjectFormModal from './ProjectFormModal';
import SprintFormModal from './SprintFormModal';
import ProjectsKanban from './ProjectsKanban';
import ProjectTasksTable from './ProjectTasksTable';
import NewTaskModal from './NewTaskModal';
import BacklogView from './BacklogView';
import TimelineView from './TimelineView';
import ProjectReportsPanel from './ProjectReportsPanel';
import ProjectPeoplePanel from './ProjectPeoplePanel';
import ProjectTeamModal from './ProjectTeamPicker';
import ProjectDetailsDrawer from './ProjectDetailsDrawer';
import SprintSelectorBar from './SprintSelectorBar';
import SprintsView from './SprintsView';
import { StartSprintModal, CompleteSprintModal } from './SprintActionModals';
import { ISSUE_TYPE_LIST, idOf, sortSprints, sumPoints } from '../utils/itIssue';
import {
  formatDate,
  getDaysRemaining,
  getProjectHealth,
  getProjectTaskStats,
  getTaskTitle,
  isCompletedTask,
  isOverdue,
  isProjectTask,
} from '../utils/itProject';

import { useCanAssign } from '../utils/useCanAssign';
const SPRINT_STATUS_COLOR = { planned: 'gray', active: 'blue', completed: 'green' };
const ALL_TASKS = 'all';
const BACKLOG = 'backlog';

const displayName = (user = {}) => user.fullName || user.name || user.username || user.email || '';

const VIEW_TABS = [
  { key: 'kanban', label: 'Board', icon: FiTrello },
  { key: 'backlog', label: 'Backlog', icon: FiLayers },
  { key: 'sprints', label: 'Sprints', icon: FiTarget },
  { key: 'list', label: 'List', icon: FiList },
  { key: 'timeline', label: 'Timeline', icon: FiCalendar },
  { key: 'reports', label: 'Reports', icon: FiBarChart2 },
];
// Leads also get People: who is on the project, what they are doing, code access.
const LEAD_TABS = [...VIEW_TABS, { key: 'people', label: 'People', icon: FiUsers }];

export default function ProjectBoardView({
  project,
  sprints = [],
  sprintsLoading,
  tasks = [],
  users = [],
  loadingTasks,
  fetchTasks,
  permissions,
  onBack,
  onProjectUpdated,
  onProjectDeleted,
  onSprintsChanged,
}) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const ws = useITWorkspace();

  const cardBg = useColorModeValue('white', 'gray.800');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const headingColor = useColorModeValue('gray.900', 'white');
  const borderColor = useColorModeValue('gray.100', 'gray.700');

  const [selectedSprintId, setSelectedSprintId] = useState(ALL_TASKS);
  const [viewMode, setViewMode] = useState('kanban');
  const [teamOpen, setTeamOpen] = useState(false);
  const canSeePeople = Boolean(permissions?.canViewAllTasks);
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState('all');
  const [labelFilter, setLabelFilter] = useState('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [swimlane, setSwimlane] = useState('none');
  const [sprintToDelete, setSprintToDelete] = useState(null);
  const [startTarget, setStartTarget] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const defaultedSprintRef = useRef(false);
  const myName = displayName(currentUser || {});

  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [sprintFormOpen, setSprintFormOpen] = useState(false);
  const [editingSprint, setEditingSprint] = useState(null);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [deletingSprint, setDeletingSprint] = useState(false);

  const canManage = Boolean(permissions?.canCreateTasks || permissions?.canDeleteTasks);

  const deleteProjectDialog = useDisclosure();
  const deleteSprintDialog = useDisclosure();
  const deleteProjectRef = useRef(null);
  const deleteSprintRef = useRef(null);

  // Like Jira, the board opens on the running sprint.
  useEffect(() => {
    if (defaultedSprintRef.current || sprints.length === 0) return;
    const running = sortSprints(sprints).find((s) => s.status === 'active');
    if (running) setSelectedSprintId(running._id);
    defaultedSprintRef.current = true;
  }, [sprints]);

  const activeSprint = (selectedSprintId === ALL_TASKS || selectedSprintId === BACKLOG)
    ? null
    : sprints.find((sprint) => sprint._id === selectedSprintId) || null;

  const projectAllTasks = useMemo(() => (
    tasks.filter((task) => {
      if (!isProjectTask(task)) return false;
      const taskProjectId = task.project?._id || task.project;
      return String(taskProjectId || '') === String(project._id);
    })
  ), [tasks, project._id]);

  const projectStats = useMemo(
    () => getProjectTaskStats(project, tasks),
    [project, tasks],
  );
  const projectHealth = useMemo(
    () => getProjectHealth(project, projectStats),
    [project, projectStats],
  );

  // Put the breadcrumb + "New sprint" / "Create issue" in the sticky navbar.
  const headerHandlers = useRef({});
  headerHandlers.current = {
    onBack,
    onNewSprint: () => { setEditingSprint(null); setSprintFormOpen(true); },
    onNewIssue: () => setNewTaskOpen(true),
    onChangeView: (key) => setViewMode(key),
    onOpenDetails: () => setDetailsOpen(true),
  };
  useEffect(() => {
    ws.setProjectHeader?.({
      project,
      canManage,
      onBack: () => headerHandlers.current.onBack?.(),
      onNewSprint: () => headerHandlers.current.onNewSprint(),
      onNewIssue: () => headerHandlers.current.onNewIssue(),
      onChangeView: (key) => headerHandlers.current.onChangeView(key),
      onOpenDetails: () => headerHandlers.current.onOpenDetails(),
      tabs: canSeePeople ? LEAD_TABS : VIEW_TABS,
      viewMode,
      stats: projectStats,
      health: projectHealth,
    });
  }, [project, canManage, viewMode, projectStats, projectHealth]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => ws.setProjectHeader?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps


  const sprintCounts = useMemo(() => {
    const counts = { [ALL_TASKS]: projectAllTasks.length, [BACKLOG]: 0 };
    sprints.forEach((s) => { counts[s._id] = 0; });
    projectAllTasks.forEach((t) => {
      const sid = t.sprint?._id || t.sprint;
      if (!sid) {
        counts[BACKLOG] += 1;
      } else {
        counts[String(sid)] = (counts[String(sid)] || 0) + 1;
      }
    });
    return counts;
  }, [projectAllTasks, sprints]);

  const labelOptions = useMemo(() => (
    [...new Set(projectAllTasks.flatMap((t) => t.labels || []))].sort()
  ), [projectAllTasks]);

  const canAssign = useCanAssign();
  const teamOptions = useMemo(() => (
    users.filter(canAssign).map(displayName).filter(Boolean).sort()
  ), [users, canAssign]);

  const scopedTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projectAllTasks.filter((task) => {
      const taskSprintId = task.sprint?._id || task.sprint;
      if (selectedSprintId === BACKLOG && taskSprintId) return false;
      if (selectedSprintId !== ALL_TASKS && selectedSprintId !== BACKLOG && String(taskSprintId || '') !== String(selectedSprintId)) {
        return false;
      }
      if (priorityFilter !== 'all' && (task.priority || 'normal') !== priorityFilter) return false;
      if (assigneeFilter !== 'all' && !(task.assignedTo || []).includes(assigneeFilter)) return false;
      if (overdueOnly && !isOverdue(task)) return false;
      if (typeFilter !== 'all' && (task.issueType || 'task') !== typeFilter) return false;
      if (labelFilter !== 'all' && !(task.labels || []).includes(labelFilter)) return false;
      if (mineOnly && !isAssigneeOf(task, currentUser || {})) return false;
      if (q) {
        const hay = `${task.issueKey || ''} ${getTaskTitle(task)} ${task.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [projectAllTasks, selectedSprintId, priorityFilter, assigneeFilter, overdueOnly, searchQuery, typeFilter, labelFilter, mineOnly, myName]);

  const sprintStats = useMemo(() => {
    if (!activeSprint) return null;
    const sprintTasks = projectAllTasks.filter(
      (t) => String(t.sprint?._id || t.sprint || '') === String(activeSprint._id),
    );
    const done = sprintTasks.filter(isCompletedTask).length;
    const total = sprintTasks.length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return {
      done, total, pct, tasks: sprintTasks,
      points: sumPoints(sprintTasks),
      donePoints: sumPoints(sprintTasks.filter(isCompletedTask)),
    };
  }, [activeSprint, projectAllTasks]);


  const toggleSprintStar = async (sprint) => {
    try {
      await axios.put(
        `${import.meta.env.VITE_API_URL}/api/it-projects/sprints/${sprint._id}`,
        { starred: !sprint.starred },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      onSprintsChanged?.();
    } catch (err) {
      toast({ title: 'Could not update star', description: err?.response?.data?.message, status: 'error' });
    }
  };

  const handleDeleteProject = async () => {
    try {
      await axios.delete(`${import.meta.env.VITE_API_URL}/api/it-projects/${project._id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast({ title: 'Project deleted', status: 'success', duration: 2500 });
      deleteProjectDialog.onClose();
      onProjectDeleted?.();
    } catch (err) {
      toast({ title: 'Could not delete project', description: err?.response?.data?.message, status: 'error' });
    }
  };

  const handleDeleteSprint = async () => {
    const target = sprintToDelete || activeSprint;
    if (!target) return;
    setDeletingSprint(true);
    try {
      await axios.delete(`${import.meta.env.VITE_API_URL}/api/it-projects/sprints/${target._id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast({ title: 'Sprint deleted', status: 'success', duration: 2500 });
      deleteSprintDialog.onClose();
      setSprintToDelete(null);
      setSelectedSprintId(ALL_TASKS);
      onSprintsChanged?.();
      fetchTasks?.();
    } catch (err) {
      toast({ title: 'Could not delete sprint', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setDeletingSprint(false);
    }
  };

  return (
    <Box>
      {(viewMode === 'kanban' || viewMode === 'list') && (
      <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="2xl" p={3.5} mb={4} boxShadow="sm">
        <SprintSelectorBar
          sprints={sprints}
          counts={sprintCounts}
          selectedId={selectedSprintId}
          onSelect={setSelectedSprintId}
          backlogId={BACKLOG}
          allId={ALL_TASKS}
          canStar={canManage}
          onToggleStar={toggleSprintStar}
          right={viewMode === 'kanban' && (
            <HStack spacing={2} flexShrink={0} pl={2}>
              <Text fontSize="xs" color={mutedColor} fontWeight="600" display={{ base: 'none', md: 'block' }}>Group by</Text>
              <Select size="xs" w="110px" borderRadius="lg" value={swimlane} onChange={(e) => setSwimlane(e.target.value)}>
                <option value="none">None</option>
                <option value="assignee">Assignee</option>
                <option value="epic">Epic</option>
              </Select>
            </HStack>
          )}
        />

        {/* Active Sprint Banner */}
        {activeSprint && (
          <Flex mt={3} pt={3} borderTop="1px solid" borderColor={borderColor} align="center" justify="space-between" flexWrap="wrap" gap={3}>
            <HStack spacing={3} flexWrap="wrap">
              <Badge colorScheme={SPRINT_STATUS_COLOR[activeSprint.status] || 'gray'} borderRadius="full" textTransform="capitalize" px={2.5}>
                {activeSprint.status}
              </Badge>
              {(activeSprint.startDate || activeSprint.endDate) && (
                <Text fontSize="xs" color={mutedColor} fontWeight="600">
                  {formatDate(activeSprint.startDate) || '—'} — {formatDate(activeSprint.endDate) || '—'}
                </Text>
              )}
              {activeSprint.status === 'active' && getDaysRemaining(activeSprint.endDate) !== null && (
                <Badge colorScheme={getDaysRemaining(activeSprint.endDate) < 0 ? 'red' : 'gray'} borderRadius="full">
                  {getDaysRemaining(activeSprint.endDate) < 0
                    ? `${Math.abs(getDaysRemaining(activeSprint.endDate))}d over`
                    : `${getDaysRemaining(activeSprint.endDate)} days left`}
                </Badge>
              )}
              {activeSprint.goal && (
                <HStack spacing={1} fontSize="xs" color={headingColor} fontWeight="600">
                  <Icon as={FiFlag} color="blue.500" boxSize={3} />
                  <Text noOfLines={1} maxW="360px">{activeSprint.goal}</Text>
                </HStack>
              )}
            </HStack>

            <HStack spacing={3}>
              {sprintStats && (
                <HStack spacing={2} minW="170px">
                  <Progress value={sprintStats.pct} size="xs" borderRadius="full" colorScheme="blue" flex={1} />
                  <Text fontSize="xs" fontWeight="700" color={headingColor} whiteSpace="nowrap">
                    {sprintStats.done}/{sprintStats.total} · {sprintStats.donePoints}/{sprintStats.points} pts
                  </Text>
                </HStack>
              )}
              {canManage && activeSprint.status === 'planned' && (
                <Button
                  size="xs"
                  leftIcon={<FiPlay />}
                  bg="#2d6a4f"
                  color="white"
                  _hover={{ bg: '#3a7d5c' }}
                  isDisabled={sprints.some((s) => s.status === 'active') || !sprintStats?.total}
                  onClick={() => setStartTarget(activeSprint)}
                >
                  Start sprint
                </Button>
              )}
              {canManage && activeSprint.status === 'active' && (
                <Button size="xs" leftIcon={<FiCheckCircle />} colorScheme="blue" onClick={() => setCompleteTarget(activeSprint)}>
                  Complete sprint
                </Button>
              )}
              {canManage && (
                <HStack spacing={1}>
                  <IconButton aria-label="Edit sprint" icon={<FiEdit2 />} size="xs" variant="ghost" onClick={() => { setEditingSprint(activeSprint); setSprintFormOpen(true); }} />
                  {permissions?.canManageProjects && (
                    <IconButton aria-label="Delete sprint" icon={<FiTrash2 />} size="xs" variant="ghost" colorScheme="red" onClick={() => { setSprintToDelete(activeSprint); deleteSprintDialog.onOpen(); }} />
                  )}
                </HStack>
              )}
            </HStack>
          </Flex>
        )}

        {/* Filter Row */}
        <Flex mt={3} pt={3} borderTop="1px solid" borderColor={borderColor} gap={2} flexWrap="wrap" align="center">
          <InputGroup size="xs" maxW={{ base: '100%', sm: '200px' }}>
            <InputLeftElement pointerEvents="none"><Icon as={FiSearch} color="gray.400" /></InputLeftElement>
            <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search key or text..." borderRadius="lg" />
          </InputGroup>
          <Select size="xs" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} maxW="120px" borderRadius="lg" fontWeight="600">
            <option value="all">All types</option>
            {ISSUE_TYPE_LIST.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
          <Select size="xs" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} maxW="125px" borderRadius="lg" fontWeight="600">
            <option value="all">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </Select>
          <Select size="xs" value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} maxW="150px" borderRadius="lg" fontWeight="600">
            <option value="all">All assignees</option>
            {teamOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </Select>
          {labelOptions.length > 0 && (
            <Select size="xs" value={labelFilter} onChange={(e) => setLabelFilter(e.target.value)} maxW="130px" borderRadius="lg" fontWeight="600">
              <option value="all">All labels</option>
              {labelOptions.map((l) => <option key={l} value={l}>{l}</option>)}
            </Select>
          )}
          <Button size="xs" borderRadius="lg" variant={mineOnly ? 'solid' : 'outline'} colorScheme={mineOnly ? 'green' : 'gray'} leftIcon={<FiUser />} onClick={() => setMineOnly((v) => !v)}>
            Only my issues
          </Button>
          <Button size="xs" borderRadius="lg" variant={overdueOnly ? 'solid' : 'outline'} colorScheme={overdueOnly ? 'red' : 'gray'} leftIcon={<FiAlertCircle />} onClick={() => setOverdueOnly((v) => !v)}>
            Overdue
          </Button>
          {(searchQuery || priorityFilter !== 'all' || assigneeFilter !== 'all' || overdueOnly || typeFilter !== 'all' || labelFilter !== 'all' || mineOnly) && (
            <Button
              size="xs"
              variant="ghost"
              colorScheme="blue"
              onClick={() => {
                setSearchQuery('');
                setPriorityFilter('all');
                setAssigneeFilter('all');
                setOverdueOnly(false);
                setTypeFilter('all');
                setLabelFilter('all');
                setMineOnly(false);
              }}
            >
              Clear filters
            </Button>
          )}
        </Flex>
      </Box>
      )}

      {/* Views */}
      {sprintsLoading && sprints.length === 0 ? (
        <Flex justify="center" py={10}><Spinner /></Flex>
      ) : viewMode === 'kanban' ? (
        <ProjectsKanban
          tasks={scopedTasks}
          users={users}
          loading={loadingTasks}
          fetchTasks={fetchTasks}
          permissions={permissions}
          sprints={sprints}
          projectId={project._id}
          project={project}
          swimlane={swimlane}
        />
      ) : viewMode === 'list' ? (
        <ProjectTasksTable
          tasks={scopedTasks}
          users={users}
          loading={loadingTasks}
          fetchTasks={fetchTasks}
          permissions={permissions}
          sprints={sprints}
          projectId={project._id}
        />
      ) : viewMode === 'backlog' ? (
        <BacklogView
          project={project}
          sprints={sprints}
          tasks={tasks}
          users={users}
          fetchTasks={fetchTasks}
          permissions={permissions}
          onSprintsChanged={onSprintsChanged}
          onCreateSprint={() => { setEditingSprint(null); setSprintFormOpen(true); }}
          onEditSprint={(sprint) => { setEditingSprint(sprint); setSprintFormOpen(true); }}
          onDeleteSprint={permissions?.canManageProjects ? (sprint) => { setSprintToDelete(sprint); deleteSprintDialog.onOpen(); } : undefined}
        />
      ) : viewMode === 'sprints' ? (
        <SprintsView
          project={project}
          sprints={sprints}
          tasks={tasks}
          users={users}
          fetchTasks={fetchTasks}
          permissions={permissions}
          onSprintsChanged={onSprintsChanged}
          onToggleStar={toggleSprintStar}
          onOpenBoard={(id) => { setSelectedSprintId(id); setViewMode('kanban'); }}
          onCreateSprint={() => { setEditingSprint(null); setSprintFormOpen(true); }}
          onEditSprint={(sprint) => { setEditingSprint(sprint); setSprintFormOpen(true); }}
        />
      ) : viewMode === 'timeline' ? (
        <TimelineView project={project} sprints={sprints} tasks={tasks} users={users} fetchTasks={fetchTasks} permissions={permissions} />
      ) : viewMode === 'people' && canSeePeople ? (
        <ProjectPeoplePanel
          project={project}
          tasks={tasks}
          canManageTeam={Boolean(permissions?.canManageProjectTeam)}
          onManageTeam={() => setTeamOpen(true)}
        />
      ) : (
        <ProjectReportsPanel project={project} sprints={sprints} tasks={tasks} />
      )}
      {teamOpen && (
        <ProjectTeamModal isOpen={teamOpen} onClose={() => setTeamOpen(false)} project={project} onSaved={() => { setTeamOpen(false); onProjectUpdated?.(); ws.fetchProjects?.(); }} />
      )}

      <ProjectDetailsDrawer
        isOpen={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        project={project}
        sprints={sprints}
        tasks={tasks}
        canManage={Boolean(permissions?.canManageProjects)}
        canRequestDelete={Boolean(permissions?.canRequestProjectDelete)}
        canManageTeam={Boolean(permissions?.canManageProjectTeam)}
        onTeamSaved={() => { onProjectUpdated?.(); ws.fetchProjects?.(); }}
        onRequestChanged={() => ws.fetchProjects?.()}
        onEdit={() => { setDetailsOpen(false); setProjectFormOpen(true); }}
        onDelete={() => { setDetailsOpen(false); deleteProjectDialog.onOpen(); }}
      />

      <StartSprintModal
        isOpen={Boolean(startTarget)}
        sprint={startTarget}
        sprintTasks={startTarget ? projectAllTasks.filter((t) => idOf(t.sprint) === idOf(startTarget._id) && t.issueType !== 'epic') : []}
        onClose={() => setStartTarget(null)}
        onDone={() => { onSprintsChanged?.(); fetchTasks?.(); }}
      />
      <CompleteSprintModal
        isOpen={Boolean(completeTarget)}
        sprint={completeTarget}
        sprintTasks={completeTarget ? projectAllTasks.filter((t) => idOf(t.sprint) === idOf(completeTarget._id) && t.issueType !== 'epic') : []}
        otherSprints={sprints}
        onClose={() => setCompleteTarget(null)}
        onDone={() => { onSprintsChanged?.(); fetchTasks?.(); }}
      />

      <ProjectFormModal
        isOpen={projectFormOpen}
        project={project}
        onClose={() => setProjectFormOpen(false)}
        onSaved={onProjectUpdated}
      />

      <SprintFormModal
        isOpen={sprintFormOpen}
        projectId={project._id}
        sprint={editingSprint}
        onClose={() => setSprintFormOpen(false)}
        onSaved={onSprintsChanged}
      />

      <NewTaskModal
        isOpen={newTaskOpen}
        defaultKind="project"
        projectId={project._id}
        sprintId={(selectedSprintId === BACKLOG || selectedSprintId === ALL_TASKS) ? null : selectedSprintId}
        project={project}
        onClose={() => setNewTaskOpen(false)}
        onCreated={fetchTasks}
      />

      <AlertDialog isOpen={deleteProjectDialog.isOpen} leastDestructiveRef={deleteProjectRef} onClose={deleteProjectDialog.onClose} isCentered>
        <AlertDialogOverlay>
          <AlertDialogContent borderRadius="16px">
            <AlertDialogHeader>Delete project?</AlertDialogHeader>
            <AlertDialogBody>
              This deletes &quot;{project.name}&quot; and its sprints. Tasks inside it are kept, moved back to no project.
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={deleteProjectRef} onClick={deleteProjectDialog.onClose}>Cancel</Button>
              <Button colorScheme="red" onClick={handleDeleteProject} ml={3}>Delete</Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>

      <AlertDialog isOpen={deleteSprintDialog.isOpen} leastDestructiveRef={deleteSprintRef} onClose={deleteSprintDialog.onClose} isCentered>
        <AlertDialogOverlay>
          <AlertDialogContent borderRadius="16px">
            <AlertDialogHeader>Delete sprint?</AlertDialogHeader>
            <AlertDialogBody>
              This deletes &quot;{(sprintToDelete || activeSprint)?.name}&quot;. Its issues are kept and moved to the Backlog.
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={deleteSprintRef} onClick={deleteSprintDialog.onClose}>Cancel</Button>
              <Button colorScheme="red" onClick={handleDeleteSprint} ml={3} isLoading={deletingSprint}>Delete</Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </Box>
  );
}
