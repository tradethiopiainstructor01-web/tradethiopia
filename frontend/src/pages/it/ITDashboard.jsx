import RefreshButton from '../../desktop/RefreshButton';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Divider,
  Flex,
  Spinner,
  HStack,
  Icon,
  IconButton,
  Kbd,
  Progress,
  Tooltip,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  Text,
  useColorMode,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiAlertCircle, FiCheckSquare, FiInfo, FiLogOut, FiMessageSquare, FiMoon, FiPlus, FiSearch, FiSun, FiUser } from 'react-icons/fi';
import axios from 'axios';

import ITSidebar from './components/ITSidebar';
import OverviewView from './components/OverviewView';
import ProjectsSection from './components/ProjectsSection';
import TeamScorecards from './components/TeamScorecards';
import KPIView from './components/KPIView';
import ReportsView from './components/ReportsView';
import PerformancePage from './components/PerformancePage';
import FreshStartView from './components/FreshStartView';
import RecurringDutiesView from './components/RecurringDutiesView';
import TemplatesView from './components/TemplatesView';
import EmployeeRequestsPage from '../EmployeeRequestsPage';
import AlertCheckPage from '../../alertCheck/AlertCheckPage';
import SystemLogsView from '../../systemLogs/SystemLogsView';
import ITProfilePanel from './components/ITProfilePanel';
import NewTaskModal from './components/NewTaskModal';
import ProjectFormModal from './components/ProjectFormModal';
import MyDayView from './components/MyDayView';
import PushNotifications from './components/PushNotifications';
import { silencePushOnLogout } from './utils/pushNotifications';
import { reportLogout, usePresence } from './utils/itPresence';
import { keepUnchanged, loadSettled, useLiveUpdates } from './utils/itLive';
import SideTasksBoard from './components/SideTasksBoard';
import LeaderSideTasks from './components/LeaderSideTasks';
import RequestsInbox from './components/RequestsInbox';
import { isHiddenFromBoards, isRequest, intakeState } from './utils/itRequests';
import IssueSearchModal from './components/IssueSearchModal';
import TaskDetailModal from './components/TaskDetailModal';
import ProjectIcon from './components/ProjectIcon';
import { ITWorkspaceProvider } from './ITWorkspaceContext';

import NotesLauncher from '../../components/notes/NotesLauncher';
import ChatLauncher from '../../components/chat/ChatLauncher';
import NotificationBall from '../../components/notifications/NotificationBall';
import { useUserStore } from '../../store/user';
import { isReportLeader } from '../../utils/departmentReports';
import { leaderTaskRights } from './utils/leaderRules';
import { useLeaderPrivileges } from './utils/useLeaderPrivileges';
import { getItPersona, withPrivileges, filterTasksForPersona, isMyTask, IT_ROLE_KEYS } from './utils/itRbac';
import { itRoleLabel } from './utils/itSpecialties';
import OfficerHome from './components/OfficerHome';
import { isCompletedTask, isOverdue, isProjectTask, isSideTask } from './utils/itProject';
import { useAssistantRecord } from '../../assistant/pageContext';
import { useAssistantStore } from '../../assistant/assistantStore';
import CheckUpdatesMenuItem from '../../updates/CheckUpdatesMenuItem';

// The assistant's settings live in the IT Workspace, loaded only when opened.
const AssistantSettings = React.lazy(() => import('../../assistant/AssistantSettingsPage'));
const LeaderPrivileges = React.lazy(() => import('./components/LeaderPrivileges'));
const LoginDesignSettings = React.lazy(() => import('../../login/LoginDesignSettings'));

const SECTION_TITLES = {
  'fresh-start': 'Fresh start',
  dashboard: 'Overview',
  mywork: 'My day',
  sidetasks: 'Side tasks',
  requests: 'Requests',
  projects: 'Projects',
  team: 'Team',
  performance: 'Team performance',
  reviews: 'Team performance',
  duties: 'Recurring duties',
  templates: 'Templates & checklists',
  kpis: 'Department KPIs',
  reports: 'Reports',
  profile: 'Profile',
  'employee-requests': 'Employee Requests',
  'ai-settings': 'AI assistant',
  'login-design': 'Login page',
  privileges: 'Roles & privileges',
  'alert-check': 'Alert check',
  'system-logs': 'System logs',
};

// IT Officers get their own dashboard and only these sections.
const OFFICER_SECTIONS = ['dashboard', 'mywork', 'requests', 'projects', 'duties', 'templates', 'performance', 'reviews', 'profile', 'employee-requests'];
// The Team Leader's workspace leaves out manager-only pages.
const LEADER_HIDDEN_SECTIONS = ['kpis', 'reports', 'fresh-start', 'ai-settings', 'login-design', 'system-logs', 'privileges'];
const OFFICER_TITLES = { dashboard: 'My dashboard', requests: 'My requests', performance: 'My performance', reviews: 'My performance' };

export default function ITDashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSection = searchParams.get('tab') || 'dashboard';
  const selectedProjectId = searchParams.get('projectId') || null;

  const { currentUser, users, loading: usersLoading, error: usersError, fetchUsers, clearUser } = useUserStore();
  const token = currentUser?.token;
  const basePersona = getItPersona(currentUser || {});
  const isOfficer = basePersona.key === IT_ROLE_KEYS.STAFF;
  const isLeader = basePersona.key === IT_ROLE_KEYS.TEAM_LEADER;
  const privileges = useLeaderPrivileges(isLeader);
  const persona = withPrivileges(basePersona, privileges);
  const activeSection = (isOfficer && !OFFICER_SECTIONS.includes(requestedSection))
    || (isLeader && LEADER_HIDDEN_SECTIONS.includes(requestedSection))
    ? 'dashboard' : requestedSection;
  const greetingName = (currentUser?.fullName || currentUser?.username || '').split(' ')[0];

  const [tasks, setTasks] = useState([]);
  const [reports, setReports] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [loadingReports, setLoadingReports] = useState(true);
  const [isSidebarCollapsed, setSidebarCollapsed] = useState(false);

  // When the assistant is docked beside the page and space runs short, fold the
  // sidebar to icons; unfold it again when the assistant closes (if we folded it).
  const assistantDocked = useAssistantStore((s) => s.dockedWidth || 0);
  const foldedForAssistant = useRef(false);
  useEffect(() => {
    const fit = () => {
      const tight = assistantDocked > 0 && window.innerWidth - assistantDocked < 1180;
      if (tight) {
        setSidebarCollapsed((was) => { if (!was) foldedForAssistant.current = true; return true; });
      } else if (foldedForAssistant.current) {
        foldedForAssistant.current = false;
        setSidebarCollapsed(false);
      }
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [assistantDocked]);
  const [sideTaskOpen, setSideTaskOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [openIssueId, setOpenIssueId] = useState(null);
  // Set by the open project page so its breadcrumb and actions live in the navbar.
  const [projectHeader, setProjectHeader] = useState(null);

  // Jira-style shortcuts: Ctrl/Cmd+K or "/" opens issue search.
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      const typing = ['input', 'textarea', 'select'].includes(tag) || e.target?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === '/' && !typing) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { colorMode, toggleColorMode } = useColorMode();
  const pageBg = useColorModeValue('gray.50', 'gray.900');
  const topBarBg = useColorModeValue('white', 'rgba(15, 23, 42, 0.95)');
  const borderColor = useColorModeValue('gray.200', 'rgba(255,255,255,0.08)');
  const breadcrumbMuted = useColorModeValue('gray.400', 'gray.500');
  const breadcrumbSep = useColorModeValue('gray.300', 'gray.600');
  const breadcrumbActive = useColorModeValue('gray.800', 'white');
  const menuBorderColor = useColorModeValue('gray.100', 'gray.700');
  const logoutHoverBg = useColorModeValue('red.50', 'red.900');
  const iconMutedColor = useColorModeValue('gray.500', 'gray.400');
  const iconHoverBg = useColorModeValue('gray.100', 'whiteAlpha.100');

  const navPhotoSrc = currentUser?.photoUrl || currentUser?.photo || currentUser?.photoURL;
  const safeNavPhoto =
    navPhotoSrc &&
    typeof navPhotoSrc === 'string' &&
    navPhotoSrc.trim() !== '' &&
    navPhotoSrc !== 'null' &&
    navPhotoSrc !== 'undefined'
      ? navPhotoSrc
      : undefined;

  const presence = usePresence(token);
  const hasLoadedTasksRef = useRef(false);
  const taskLoadRef = useRef({ started: 0, shown: 0 });
  const hasLoadedReportsRef = useRef(false);

  const fetchTasks = useCallback(async () => {
    if (!token) return false;
    taskLoadRef.current.started += 1;
    const turn = taskLoadRef.current.started;
    // Only show the full loading state on the first load — a drag, edit, or
    // bulk action triggers this same refetch in the background and shouldn't
    // make the board (or its spinner) disappear and reappear.
    if (!hasLoadedTasksRef.current) setLoadingTasks(true);
    try {
      const response = await loadSettled(() => axios.get(`${import.meta.env.VITE_API_URL}/api/it`, {
        headers: { Authorization: `Bearer ${token}` },
      }));
      // A slow older answer must not replace a newer one.
      if (turn > taskLoadRef.current.shown) {
        taskLoadRef.current.shown = turn;
        setTasks((prev) => keepUnchanged(prev, response.data.data || response.data || []));
      }
      hasLoadedTasksRef.current = true;
      return true;
    } catch (err) {
      console.error('Failed to fetch tasks', err);
      return false;
    } finally {
      setLoadingTasks(false);
    }
  }, [token]);

  const fetchReports = useCallback(async () => {
    if (!token) return false;
    if (!hasLoadedReportsRef.current) setLoadingReports(true);
    try {
      const response = await axios.get(`${import.meta.env.VITE_API_URL}/api/it/reports/all`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setReports(response.data.data || response.data || []);
      hasLoadedReportsRef.current = true;
      return true;
    } catch (err) {
      console.error('Failed to fetch reports', err);
      return false;
    } finally {
      setLoadingReports(false);
    }
  }, [token]);

  const fetchProjects = useCallback(async () => {
    if (!token) return false;
    try {
      const response = await axios.get(`${import.meta.env.VITE_API_URL}/api/it-projects`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setProjects((prev) => keepUnchanged(prev, response.data.data || response.data || []));
      return true;
    } catch (err) {
      console.error('Failed to fetch projects', err);
      return false;
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      fetchTasks();
      fetchReports();
      fetchProjects();
    }
  }, [token, fetchTasks, fetchReports, fetchProjects]);

  // Anyone's change shows up here within a few seconds, without a reload.
  const live = useLiveUpdates(token, async (topics) => {
    const jobs = [];
    const run = (names, load) => {
      const wanted = names.filter((n) => topics.includes(n));
      if (wanted.length) jobs.push(load().then((ok) => (ok ? [] : wanted)));
    };
    run(['tasks'], fetchTasks);
    run(['projects', 'sprints'], fetchProjects);
    run(['reports'], fetchReports);
    const failed = (await Promise.all(jobs)).flat();
    // A task change usually comes with a notification: update the bell too.
    if (topics.includes('tasks')) window.dispatchEvent(new Event('notifications:refresh'));
    return failed;
  });

  useEffect(() => {
    if (users.length === 0 && !usersLoading && !usersError) {
      fetchUsers();
    }
  }, [users.length, usersLoading, usersError, fetchUsers]);

  const handleTabChange = (tab) => {
    if (tab === 'dashboard') {
      setSearchParams({});
    } else {
      setSearchParams({ tab });
    }
  };

  const handleOpenProject = (project) => {
    const id = typeof project === 'string' ? project : project?._id;
    if (id) {
      setSearchParams({ tab: 'projects', projectId: id });
    } else {
      setSearchParams({ tab: 'projects' });
    }
  };

  const handleLogout = () => {
    void silencePushOnLogout();
    reportLogout(token);
    clearUser();
    localStorage.removeItem('userToken');
    localStorage.removeItem('userRole');
    localStorage.removeItem('userStatus');
    localStorage.removeItem('userName');
    localStorage.removeItem('infoStatus');
    localStorage.removeItem('userId');
    navigate('/login');
  };

  // Derived lists are memoized: new arrays on every render made project pages
  // re-render in a loop, which starved router updates (URL changed, page did not).
  const allUsers = useMemo(() => (Array.isArray(users) ? users : []), [users]);
  // The Team Leader's team view never includes the IT Manager.
  const safeUsers = useMemo(
    () => (isLeader ? allUsers.filter((u) => itRoleLabel(u.role) !== 'IT Manager') : allUsers),
    [allUsers, isLeader],
  );
  const personaKey = persona.key;
  const currentUserId = currentUser?._id || currentUser?.id || '';
  const currentUserName = currentUser?.fullName || currentUser?.username || '';
  const personaTasks = useMemo(
    () => filterTasksForPersona(Array.isArray(tasks) ? tasks : [], persona, currentUser || {}),
    [tasks, personaKey, currentUserId, currentUserName], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // New and declined requests live only in the Requests inbox.
  const visibleTasks = useMemo(() => personaTasks.filter((t) => !isHiddenFromBoards(t)), [personaTasks]);
  const requestTasks = useMemo(() => personaTasks.filter(isRequest), [personaTasks]);
  const newRequestCount = requestTasks.filter((t) => intakeState(t) === 'new').length;
  const safeProjects = useMemo(() => (Array.isArray(projects) ? projects : []), [projects]);
  const activeProjectsCount = safeProjects.filter((p) => p.status === 'active').length;
  const overdueTasksCount = visibleTasks.filter((t) => isProjectTask(t) && isOverdue(t)).length;
  const pendingReviewCount = visibleTasks.filter(
    (t) => t.workflowStatus === 'submitted' || t.approvalStatus === 'pending_approval',
  ).length;

  // What this person may do with one task (only the Team Leader has limits per task).
  const managerIds = useMemo(() => allUsers.filter((u) => itRoleLabel(u.role) === 'IT Manager').map((u) => String(u._id)), [allUsers]);
  const taskRights = (task) => (isLeader && task
    ? leaderTaskRights(task, currentUser || {}, privileges, managerIds)
    : { signOff: !isOfficer, viewOnly: false, why: '' });

  // Side tasks needing attention: for the Team Leader their own open ones, for the manager those waiting for review or overdue.
  const sideTaskAttention = visibleTasks.filter((t) => isSideTask(t) && !isCompletedTask(t)
    && (isLeader ? isMyTask(t, currentUser || {}) && t.workflowStatus !== 'submitted' : t.workflowStatus === 'submitted' || isOverdue(t))).length;
  const myOpenCount = visibleTasks.filter((t) => isMyTask(t, currentUser || {})
    && !(t.status === 'done' || t.workflowStatus === 'completed')).length;

  const sidebarBadges = {
    dashboard: overdueTasksCount > 0 ? { count: overdueTasksCount, color: 'red' } : undefined,
    projects: activeProjectsCount > 0 ? { count: activeProjectsCount, color: 'blue' } : undefined,
    kpis: pendingReviewCount > 0 ? { count: pendingReviewCount, color: 'orange' } : undefined,
    mywork: myOpenCount > 0 ? { count: myOpenCount, color: 'blue' } : undefined,
    sidetasks: sideTaskAttention > 0 ? { count: sideTaskAttention, color: 'purple' } : undefined,
    requests: newRequestCount > 0 ? { count: newRequestCount, color: 'red' } : undefined,
  };

  const workspaceValue = {
    tasks: visibleTasks,
    projects: safeProjects,
    users: safeUsers,
    permissions: persona,
    taskRights,
    currentUser,
    presence,
    live: live.rev,
    fetchTasks,
    fetchProjects,
    openIssue: (id) => setOpenIssueId(id ? String(id) : null),
    setProjectHeader,
    // Replace one task in place (no full refetch) — used for instant edits.
    patchTask: (updated) => {
      if (!updated?._id) return;
      setTasks((prev) => prev.map((t) => (String(t._id) === String(updated._id) ? { ...t, ...updated } : t)));
    },
    removeTask: (id) => setTasks((prev) => prev.filter((t) => String(t._id) !== String(id))),
  };
  // Links from notifications: /it?task=<id> opens that task. Side tasks open
  // on My day (or the Side tasks board for leads), not on Projects.
  const linkedTaskId = searchParams.get('task');
  useEffect(() => {
    if (!linkedTaskId || loadingTasks) return;
    const linked = personaTasks.find((t) => String(t._id) === String(linkedTaskId));
    const next = new URLSearchParams(searchParams);
    next.delete('task');
    next.delete('comment');
    if (linked) {
      setOpenIssueId(String(linked._id));
      if (isSideTask(linked) && ['projects', 'tickets'].includes(next.get('tab') || '')) {
        next.set('tab', isOfficer ? 'mywork' : 'sidetasks');
      }
    }
    setSearchParams(next, { replace: true });
  }, [linkedTaskId, loadingTasks, personaTasks]); // eslint-disable-line react-hooks/exhaustive-deps

  const inProject = activeSection === 'projects' && Boolean(projectHeader?.project);
  // The assistant knows which project is open.
  useAssistantRecord(inProject ? { type: 'it_project', id: projectHeader.project._id, label: projectHeader.project.key || projectHeader.project.name } : null);
  const openIssueTask = openIssueId ? personaTasks.find((t) => String(t._id) === openIssueId) : null;

  const renderContent = () => {
    switch (activeSection) {
      case 'mywork':
        return <MyDayView permissions={persona} />;
      case 'sidetasks':
        if (isLeader) return <LeaderSideTasks onNewSideTask={() => setSideTaskOpen(true)} />;
        return <SideTasksBoard onNewSideTask={() => setSideTaskOpen(true)} />;
      case 'requests':
        return <RequestsInbox requests={requestTasks} permissions={persona} />;
      case 'projects':
        return (
          <ProjectsSection
            tasks={visibleTasks}
            users={safeUsers}
            loadingTasks={loadingTasks}
            fetchTasks={fetchTasks}
            permissions={persona}
            selectedProjectId={selectedProjectId}
            onSelectProjectId={handleOpenProject}
            onProjectsChanged={fetchProjects}
          />
        );
      case 'performance':
      case 'reviews':
        return <PerformancePage permissions={persona} initialTab={activeSection === 'reviews' ? 'reviews' : 'numbers'} />;
      case 'duties':
        return <RecurringDutiesView />;
      case 'templates':
        return <TemplatesView />;
      case 'team':
        return (
          <TeamScorecards
            tasks={visibleTasks}
            reports={reports}
            projects={safeProjects}
            users={safeUsers}
            usersLoading={usersLoading}
            permissions={persona}
            fetchUsers={fetchUsers}
          />
        );
      case 'kpis':
        return (
          <KPIView
            tasks={visibleTasks}
            reports={reports}
            projects={safeProjects}
            users={safeUsers}
            permissions={persona}
            fetchTasks={fetchTasks}
          />
        );
      case 'fresh-start':
        return <FreshStartView />;
      case 'reports':
        return (
          <ReportsView
            reports={reports}
            loading={loadingReports}
            isReportLeader={isReportLeader(currentUser)}
          />
        );
      case 'profile':
        return <ITProfilePanel user={currentUser} persona={persona} tasks={visibleTasks} />;
      case 'employee-requests':
        return <EmployeeRequestsPage />;
      case 'alert-check':
        return <AlertCheckPage />;
      case 'system-logs':
        return <SystemLogsView />;
      case 'ai-settings':
        return (
          <React.Suspense fallback={<Flex justify="center" py={16}><Spinner /></Flex>}>
            <AssistantSettings embedded />
          </React.Suspense>
        );
      case 'privileges':
        return (
          <React.Suspense fallback={<Flex justify="center" py={16}><Spinner /></Flex>}>
            <LeaderPrivileges />
          </React.Suspense>
        );
      case 'login-design':
        return (
          <React.Suspense fallback={<Flex justify="center" py={16}><Spinner /></Flex>}>
            <LoginDesignSettings />
          </React.Suspense>
        );
      case 'dashboard':
      default:
        if (isOfficer) return <OfficerHome requests={requestTasks} onNavigate={handleTabChange} />;
        return (
          <OverviewView
            tasks={visibleTasks}
            users={safeUsers}
            projects={safeProjects}
            fetchTasks={fetchTasks}
            loading={loadingTasks}
            permissions={persona}
            greetingName={greetingName}
            onOpenProject={handleOpenProject}
            onNavigateTab={handleTabChange}
            onNewProject={() => setNewProjectOpen(true)}
            onNewSideTask={() => setSideTaskOpen(true)}
          />
        );
    }
  };

  return (
    <ITWorkspaceProvider value={workspaceValue}>
    <Flex minH="100vh" bg={pageBg} w="100%" overflowX="clip">
      <ITSidebar
        activeSection={activeSection}
        setActiveSection={handleTabChange}
        onNewProject={() => setNewProjectOpen(true)}
        handleLogout={handleLogout}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setSidebarCollapsed}
        badges={sidebarBadges}
        currentUser={currentUser}
        personaLabel={persona.label}
        isOfficer={isOfficer}
        isLeader={isLeader}
        canCreateProject={Boolean(persona.canCreateProjects)}
      />

      <Box
        flex="1"
        ml={{ base: '60px', lg: isSidebarCollapsed ? '60px' : '220px' }}
        w={{ base: 'calc(100% - 60px)', lg: isSidebarCollapsed ? 'calc(100% - 60px)' : 'calc(100% - 220px)' }}
        transition="margin-left 0.25s cubic-bezier(0.4, 0, 0.2, 1), width 0.25s cubic-bezier(0.4, 0, 0.2, 1)"
        minW={0}
      >
        <Box position="sticky" top={0} zIndex={20} bg={topBarBg} borderBottom="1px solid" borderColor={borderColor} boxShadow={inProject ? 'xs' : undefined}>
        <Flex
          h="56px"
          align="center"
          justify="space-between"
          px={{ base: 3, md: 5 }}
          gap={3}
          transition="all 0.25s ease"
        >
          {/* Left: Classic HR-style Breadcrumb */}
          <HStack spacing={2} minW={0} flexShrink={0}>
            <Text fontSize="13px" fontWeight="500" color={breadcrumbMuted} display={{ base: 'none', sm: 'inline' }}>
              IT Workspace
            </Text>
            <Text fontSize="13px" color={breadcrumbSep} display={{ base: 'none', sm: 'inline' }}>/</Text>
            {inProject ? (
              <>
                <Text
                  as="button"
                  fontSize="13px"
                  fontWeight="500"
                  color={breadcrumbMuted}
                  _hover={{ color: breadcrumbActive, textDecoration: 'underline' }}
                  onClick={projectHeader.onBack}
                >
                  Projects
                </Text>
                <Text fontSize="13px" color={breadcrumbSep}>/</Text>
                <Tooltip label="Project details, plan & documents">
                  <HStack as="button" spacing={2} onClick={projectHeader.onOpenDetails} _hover={{ opacity: 0.85 }}>
                    <ProjectIcon project={projectHeader.project} size={26} />
                    <Text fontSize="13px" fontWeight="700" color={breadcrumbActive} noOfLines={1} maxW={{ base: '120px', md: '260px' }}>
                      {projectHeader.project.name}
                    </Text>
                  </HStack>
                </Tooltip>
              </>
            ) : (
              <Text fontSize="13px" fontWeight="700" color={breadcrumbActive} noOfLines={1}>
                {(isOfficer && OFFICER_TITLES[activeSection]) || SECTION_TITLES[activeSection] || 'Overview'}
              </Text>
            )}
            <Tooltip label={live.connected ? 'Live: changes by anyone appear here by themselves' : 'Connection lost. Trying again…'}>
              <HStack spacing={1.5} role="status" flexShrink={0}>
                <Box w="7px" h="7px" borderRadius="full" bg={live.connected ? 'green.400' : 'orange.400'} />
                <Text fontSize="11px" fontWeight="600" color={breadcrumbMuted} display={{ base: 'none', md: 'inline' }}>
                  {live.connected ? 'Live' : 'Reconnecting…'}
                </Text>
              </HStack>
            </Tooltip>
            {overdueTasksCount > 0 && (
              <Badge
                colorScheme="red"
                variant="subtle"
                borderRadius="full"
                px={2}
                py={0.5}
                fontSize="10px"
                fontWeight="700"
                display={{ base: 'none', md: 'inline-flex' }}
                alignItems="center"
              >
                <Icon as={FiAlertCircle} boxSize={2.5} mr={1} />
                {overdueTasksCount} overdue
              </Badge>
            )}
          </HStack>

          {/* Right: Actions + User Menu + Theme Toggle */}
          <HStack spacing={2.5} align="center" flexShrink={0}>
            {inProject && projectHeader.canManage && (
              <Button
                size="xs"
                variant="outline"
                borderColor={borderColor}
                borderRadius="lg"
                fontWeight="600"
                leftIcon={<FiPlus />}
                onClick={projectHeader.onNewSprint}
                display={{ base: 'none', md: 'inline-flex' }}
              >
                New sprint
              </Button>
            )}
            {persona.canCreateTasks && (
              <>
                <Button
                  size="xs"
                  bg="#2d6a4f"
                  color="white"
                  _hover={{ bg: '#3a7d5c' }}
                  borderRadius="lg"
                  fontWeight="700"
                  leftIcon={<FiCheckSquare />}
                  onClick={() => (inProject ? projectHeader.onNewIssue() : setNewTaskOpen(true))}
                >
                  Create issue
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  borderColor={borderColor}
                  borderRadius="lg"
                  fontWeight="600"
                  leftIcon={<FiPlus />}
                  onClick={() => setSideTaskOpen(true)}
                  display={{ base: 'none', md: 'inline-flex' }}
                >
                  Side task
                </Button>
              </>
            )}
            <Tooltip label="Search issues (Ctrl+K)">
              <Button
                size="xs"
                variant="outline"
                borderColor={borderColor}
                borderRadius="lg"
                leftIcon={<FiSearch />}
                color={iconMutedColor}
                fontWeight="500"
                onClick={() => setSearchOpen(true)}
                display={{ base: 'none', md: 'inline-flex' }}
              >
                Search <Kbd ml={2} fontSize="9px">Ctrl K</Kbd>
              </Button>
            </Tooltip>
            <IconButton
              aria-label="Search issues"
              icon={<FiSearch />}
              size="sm"
              variant="ghost"
              color={iconMutedColor}
              display={{ base: 'inline-flex', md: 'none' }}
              onClick={() => setSearchOpen(true)}
            />
            <RefreshButton color={iconMutedColor} />
            <NotificationBall />
            <ChatLauncher
              icon={<FiMessageSquare />}
              ariaLabel="Open IT workspace chat"
              preferredView="it"
              iconButtonProps={{ size: 'sm', variant: 'ghost', color: iconMutedColor, borderRadius: 'lg' }}
            />
            <NotesLauncher
              buttonProps={{ size: 'sm', variant: 'ghost', color: iconMutedColor, borderRadius: 'lg', 'aria-label': 'Notes' }}
              tooltipLabel="Notes"
            />

            {/* User Profile Dropdown (matches HR Navbar) */}
            <Menu>
              <MenuButton cursor="pointer">
                <HStack spacing={2}>
                  <Avatar
                    size="sm"
                    name={currentUser?.fullName || currentUser?.username}
                    src={safeNavPhoto}
                    ignoreFallback={!safeNavPhoto}
                    bg="#2d6a4f"
                    color="white"
                  />
                  <Box display={{ base: 'none', lg: 'block' }} textAlign="left">
                    <Text fontSize="xs" fontWeight="700" lineHeight="short" color={breadcrumbActive}>
                      {currentUser?.fullName || currentUser?.username}
                    </Text>
                    <Badge fontSize="9px" colorScheme="green" variant="subtle" borderRadius="full" px={1.5} textTransform="capitalize">
                      {persona.label}
                    </Badge>
                  </Box>
                </HStack>
              </MenuButton>
              <MenuList borderRadius="xl" boxShadow="lg" border="1px solid" borderColor={menuBorderColor} p={2}>
                <Box p={3} textAlign="center">
                  <Avatar
                    size="lg"
                    name={currentUser?.fullName || currentUser?.username}
                    src={safeNavPhoto}
                    ignoreFallback={!safeNavPhoto}
                    mb={2}
                    bg="#2d6a4f"
                    color="white"
                  />
                  <Text fontSize="sm" fontWeight="bold">{currentUser?.fullName || currentUser?.username}</Text>
                  <Text fontSize="xs" color="gray.500">{currentUser?.jobTitle || persona.label}</Text>
                </Box>
                <Divider />
                <MenuItem
                  icon={<Icon as={FiUser} boxSize={4} />}
                  borderRadius="lg"
                  fontSize="sm"
                  mt={1}
                  onClick={() => handleTabChange('profile')}
                >
                  My Profile
                </MenuItem>
                <CheckUpdatesMenuItem borderRadius="lg" fontSize="sm" mt={1} />
                <MenuItem
                  icon={<Icon as={FiLogOut} boxSize={4} />}
                  borderRadius="lg"
                  fontSize="sm"
                  mt={1}
                  color="red.500"
                  _hover={{ bg: logoutHoverBg }}
                  onClick={handleLogout}
                >
                  Logout
                </MenuItem>
              </MenuList>
            </Menu>

            <IconButton
              aria-label={colorMode === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              icon={<Icon as={colorMode === 'light' ? FiMoon : FiSun} boxSize={3.5} />}
              onClick={toggleColorMode}
              variant="ghost"
              rounded="lg"
              size="sm"
              color={iconMutedColor}
              _hover={{ bg: iconHoverBg }}
            />
          </HStack>
        </Flex>

        {inProject && (
          <Flex
            h="42px"
            align="center"
            justify="space-between"
            px={{ base: 2, md: 4 }}
            borderTop="1px solid"
            borderColor={borderColor}
            gap={3}
          >
            <HStack spacing={0.5} overflowX="auto" h="100%" sx={{ scrollbarWidth: 'none' }}>
              {(projectHeader.tabs || []).map((tab) => {
                const active = projectHeader.viewMode === tab.key;
                return (
                  <Button
                    key={tab.key}
                    size="sm"
                    variant="ghost"
                    h="100%"
                    leftIcon={<Icon as={tab.icon} />}
                    borderRadius="0"
                    borderBottom="2px solid"
                    borderColor={active ? '#2d6a4f' : 'transparent'}
                    color={active ? '#2d6a4f' : iconMutedColor}
                    _dark={{ color: active ? 'green.300' : 'gray.400', borderColor: active ? 'green.300' : 'transparent' }}
                    fontWeight="700"
                    fontSize="13px"
                    onClick={() => projectHeader.onChangeView(tab.key)}
                    flexShrink={0}
                  >
                    {tab.label}
                  </Button>
                );
              })}
            </HStack>
            <HStack spacing={3} flexShrink={0}>
              {projectHeader.health && (
                <Badge colorScheme={projectHeader.health.color} variant="subtle" borderRadius="full" fontSize="10px" display={{ base: 'none', md: 'inline-flex' }}>
                  {projectHeader.health.label}
                </Badge>
              )}
              {projectHeader.stats && (
                <Tooltip label={`${projectHeader.stats.completed} of ${projectHeader.stats.total} issues done`}>
                  <HStack spacing={2} w="130px" display={{ base: 'none', lg: 'flex' }}>
                    <Progress value={projectHeader.stats.completionPct} size="xs" borderRadius="full" colorScheme="green" flex={1} />
                    <Text fontSize="11px" fontWeight="700" color={breadcrumbActive}>{projectHeader.stats.completionPct}%</Text>
                  </HStack>
                </Tooltip>
              )}
              <Button size="xs" variant="ghost" leftIcon={<FiInfo />} onClick={projectHeader.onOpenDetails} fontWeight="600" color={iconMutedColor}>
                Project details
              </Button>
            </HStack>
          </Flex>
        )}
        </Box>

        <Box p={{ base: 3, md: 4, lg: 5 }}>
          {activeSection !== 'profile' && <PushNotifications banner />}
          {renderContent()}
        </Box>
      </Box>

      <NewTaskModal
        isOpen={sideTaskOpen}
        defaultKind="quick"
        onClose={() => setSideTaskOpen(false)}
        onCreated={fetchTasks}
      />

      <NewTaskModal
        isOpen={newTaskOpen}
        defaultKind="project"
        projects={safeProjects}
        onClose={() => setNewTaskOpen(false)}
        onCreated={() => { fetchTasks(); fetchProjects(); }}
      />

      <ProjectFormModal
        isOpen={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onSaved={() => { fetchProjects(); handleTabChange('projects'); }}
      />

      <IssueSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />

      {openIssueTask && (
        <TaskDetailModal
          task={openIssueTask}
          users={safeUsers}
          permissions={persona}
          onClose={() => setOpenIssueId(null)}
          onChanged={(updated, deletedId) => {
            if (deletedId) setOpenIssueId(null);
          }}
        />
      )}
    </Flex>
    </ITWorkspaceProvider>
  );
}
