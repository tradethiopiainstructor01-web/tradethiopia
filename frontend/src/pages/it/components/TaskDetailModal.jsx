import React, { useEffect, useMemo, useRef, useState } from 'react';
import TaskQuickActions from './TaskQuickActions';
import { isAssigneeOf } from '../utils/itRbac';
import { markTaskSeen, seenAt } from '../utils/itPresence';
import {
  Avatar,
  AvatarGroup,
  Badge,
  Box,
  Button,
  Checkbox,
  Divider,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  Menu,
  MenuButton,
  MenuItem,
  MenuItemOption,
  MenuList,
  MenuOptionGroup,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalFooter,
  ModalHeader,
  ModalContent,
  ModalOverlay,
  Portal,
  NumberInput,
  NumberInputField,
  Progress,
  Select,
  SimpleGrid,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Tag,
  TagCloseButton,
  TagLabel,
  Text,
  Textarea,
  Tooltip,
  VStack,
  Wrap,
  WrapItem,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import {
  FiAlertOctagon,
  FiCornerUpRight,
  FiChevronDown,
  FiClock,
  FiCopy,
  FiEye,
  FiEyeOff,
  FiLink2,
  FiMoreHorizontal,
  FiPlus,
  FiSend,
  FiTrash2,
  FiX,
} from 'react-icons/fi';
import axios from 'axios';
import { isNetworkFailure, offlineRule } from '../../../offline/rules.mjs';
import { enqueue, SYNCED } from '../../../offline/outbox';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import IssueTypeIcon from './IssueTypeIcon';
import IssueDevelopment from './IssueDevelopment';
import WorkRecognition from './WorkRecognition';
import { CATEGORY_BY_ID, WORK_CATEGORIES } from '../utils/itCategories';
import {
  KANBAN_COLUMNS,
  PRIORITY_META,
  formatDate,
  getColumnForTask,
  getTaskTitle,
  initialsFor,
  isCompletedTask,
  isActiveTeamMember,
  isOverdue,
} from '../utils/itProject';
import {
  ISSUE_TYPE_LIST,
  LINK_LABEL,
  LINK_TYPES,
  STORY_POINT_OPTIONS,
  describeAuditEntry,
  formatHours,
  getIssueKey,
  getIssueType,
  getLoggedHours,
  getSubtaskProgress,
  idOf,
  isBlocked,
  timeAgo,
} from '../utils/itIssue';

import OffboardingClearance from './OffboardingClearance';
import { useCanAssign } from '../utils/useCanAssign';
import { useAssistantRecord } from '../../../assistant/pageContext';
const API = () => import.meta.env.VITE_API_URL;
const displayName = (user = {}) => user.fullName || user.name || user.username || user.email || '';
const toDateInput = (value) => (value ? new Date(value).toISOString().slice(0, 10) : '');
const COLUMN_SCHEME = { todo: 'gray', in_progress: 'blue', review: 'purple', done: 'green' };
const BRAND = '#2d6a4f';

// Sprints per project, so the Sprint dropdown is filled instantly on reopen.
const sprintCache = new Map();

const normalizeRoleKey = (v = '') => String(v).toLowerCase().replace(/[^a-z0-9]/g, '');

// Default delegate: the project lead, else a team leader, else the IT manager.
const pickDefaultDelegate = (users, project, me) => {
  const active = users.filter(isActiveTeamMember);
  const name = (u) => displayName(u);
  if (project?.lead && project.lead !== me && active.some((u) => name(u) === project.lead)) return project.lead;
  const leader = active.find((u) => name(u) !== me && (normalizeRoleKey(u.role).includes('teamleader')
    || /team\s*lead/i.test(u.jobTitle || '') || /team\s*lead/i.test(u.displayRole || '')));
  if (leader) return name(leader);
  const manager = active.find((u) => name(u) !== me && (normalizeRoleKey(u.role) === 'itmanager' || /it\s*manager/i.test(u.jobTitle || '')));
  return manager ? name(manager) : '';
};

function DelegateModal({ isOpen, onClose, options, defaultTo, onSubmit, saving }) {
  const [to, setTo] = useState(defaultTo);
  const [note, setNote] = useState('');
  useEffect(() => { if (isOpen) { setTo(defaultTo); setNote(''); } }, [isOpen, defaultTo]);
  return (
    <Modal isOpen={isOpen} onClose={onClose} isCentered size="sm">
      <ModalOverlay />
      <ModalContent borderRadius="xl">
        <ModalHeader fontSize="md">Delegate issue</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <Text fontSize="12px" color="gray.500" mb={1}>Hand this issue over to</Text>
          <Select size="sm" value={to} onChange={(e) => setTo(e.target.value)} placeholder="Choose a person" fontSize="13px" mb={3}>
            {options.map((o) => (
              <option key={o.name} value={o.name}>{o.name}{o.tag ? ` — ${o.tag}` : ''}</option>
            ))}
          </Select>
          <Text fontSize="12px" color="gray.500" mb={1}>Note (optional)</Text>
          <Textarea size="sm" rows={3} fontSize="13px" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Context for the person taking over..." />
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" mr={2} onClick={onClose}>Cancel</Button>
          <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} leftIcon={<FiCornerUpRight />} isDisabled={!to} isLoading={saving} onClick={() => onSubmit(to, note)}>
            Delegate
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

const COLUMN_STATUS = { todo: 'pending', in_progress: 'ongoing', review: 'ongoing', done: 'done' };

function FieldRow({ label, children }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  const hover = useColorModeValue('gray.50', 'whiteAlpha.50');
  return (
    <Flex className="field-row" align="center" minH="32px" gap={2} mx={-2} px={2} borderRadius="md" _hover={{ bg: hover }}>
      <Text fontSize="12px" fontWeight="500" color={muted} w="96px" flexShrink={0}>{label}</Text>
      <Box flex={1} minW={0} fontSize="13px">{children}</Box>
    </Flex>
  );
}

function SectionTitle({ children, right }) {
  const muted = useColorModeValue('gray.600', 'gray.300');
  return (
    <Flex justify="space-between" align="center" mb={2}>
      <Text fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" letterSpacing="0.06em">{children}</Text>
      {right}
    </Flex>
  );
}

export default function TaskDetailModal({ task: initialTask, users: usersProp, onClose, onChanged, permissions: permissionsProp }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const ws = useITWorkspace();
  const users = usersProp?.length ? usersProp : (ws.users || []);
  const permissions = permissionsProp || ws.permissions || {};
  // The assistant knows which issue is open, so "summarise this" works.
  useAssistantRecord(initialTask?._id ? { type: 'it_task', id: initialTask._id, label: initialTask.issueKey || initialTask.taskName } : null);

  const surface = useColorModeValue('white', 'gray.800');
  const panelBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const hoverBg = useColorModeValue('gray.100', 'whiteAlpha.100');
  const headingColor = useColorModeValue('gray.900', 'white');

  const [task, setTask] = useState(initialTask);
  const [saving, setSaving] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState('');
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [labelDraft, setLabelDraft] = useState('');
  const [comment, setComment] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkType, setLinkType] = useState('relates_to');
  const [linkTarget, setLinkTarget] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [logHours, setLogHours] = useState('');
  const [logNote, setLogNote] = useState('');
  const [logDate, setLogDate] = useState(toDateInput(new Date()));
  const [sprints, setSprints] = useState([]);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [delegateOpen, setDelegateOpen] = useState(false);
  const latestReq = useRef(0);

  useEffect(() => { setTask(initialTask); }, [initialTask]);

  const projectId = idOf(task?.project);
  const isQuick = task?.taskKind === 'quick';

  useEffect(() => {
    if (!projectId || !token) { setSprints([]); return undefined; }
    if (sprintCache.has(projectId)) setSprints(sprintCache.get(projectId));
    let cancelled = false;
    axios.get(`${API()}/api/it-projects/${projectId}/sprints`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        const list = res.data?.data || [];
        sprintCache.set(projectId, list);
        if (!cancelled) setSprints(list);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [projectId, token, ws.live?.sprints]);

  const allTasks = ws.tasks || [];
  const tasksById = useMemo(() => new Map(allTasks.map((t) => [idOf(t._id), t])), [allTasks]);
  const project = (ws.projects || []).find((p) => idOf(p._id) === projectId);

  // The open task follows changes made by others. Text being typed is kept apart, so it stays.
  const listed = tasksById.get(idOf(initialTask?._id));
  const wasListed = useRef(false);
  useEffect(() => {
    if (listed) {
      wasListed.current = true;
      setTask(listed);
    } else if (wasListed.current) {
      wasListed.current = false;
      toast({ title: 'This task is no longer in your list', description: 'It was deleted, declined or given to someone else.', status: 'info', duration: 5000 });
      onClose?.();
    }
  }, [listed]); // eslint-disable-line react-hooks/exhaustive-deps

  const canAssign = useCanAssign();
  const teamOptions = useMemo(() => (
    users.filter(canAssign).map(displayName).filter(Boolean).sort()
  ), [users, canAssign]);

  const epicOptions = useMemo(() => (
    allTasks.filter((t) => t.issueType === 'epic' && idOf(t.project) === projectId && idOf(t._id) !== idOf(task?._id))
  ), [allTasks, projectId, task?._id]);

  const childIssues = useMemo(() => (
    task?.issueType === 'epic' ? allTasks.filter((t) => idOf(t.epic) === idOf(task._id)) : []
  ), [allTasks, task?._id, task?.issueType]);

  const linkCandidates = useMemo(() => (
    allTasks
      .filter((t) => t.taskKind !== 'quick' && idOf(t._id) !== idOf(task?._id))
      .sort((a, b) => (getIssueKey(a) || '').localeCompare(getIssueKey(b) || ''))
  ), [allTasks, task?._id]);

  // Opening a task records it for its assignee; a lead gets the latest "opened" times.
  const patchSeen = ws.patchTask;
  useEffect(() => {
    if (!task?._id || !token || !(task.assignedTo || []).some((n) => !seenAt(task, n))) return;
    const mine = isAssigneeOf(task, currentUser || {});
    if (mine && (task.seenBy || []).some((s) => idOf(s.user) === idOf(currentUser?._id))) return;
    if (!mine && !permissions?.canApproveTasks) return;
    const read = mine
      ? markTaskSeen(task._id, token)
      : axios.get(`${API()}/api/it/${task._id}`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.data?.data);
    read.then((d) => {
      if (!d?.seenBy) return;
      setTask((t) => (idOf(t?._id) === idOf(d._id) ? { ...t, seenBy: d.seenBy } : t));
      patchSeen?.({ _id: d._id, seenBy: d.seenBy });
    }).catch(() => {});
  }, [task?._id, token]); // eslint-disable-line react-hooks/exhaustive-deps

  // A change made offline reached the server: show the saved version.
  useEffect(() => {
    if (!task?._id) return undefined;
    const synced = (event) => {
      const saved = event.detail;
      if (idOf(saved?._id) !== idOf(task._id)) return;
      setTask(saved);
      ws.patchTask?.(saved);
      onChanged?.(saved);
    };
    window.addEventListener(SYNCED, synced);
    return () => window.removeEventListener(SYNCED, synced);
  }, [task?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!task) return null;

  const myName = displayName(currentUser || {});
  const isAssignee = isAssigneeOf(task, currentUser || {});
  const rights = ws.taskRights?.(task) || { signOff: Boolean(permissions?.canApproveTasks), viewOnly: false, why: '' };
  const canSignOff = Boolean(permissions?.canApproveTasks) && rights.signOff;
  const canManage = Boolean(permissions?.canCreateTasks || permissions?.canDeleteTasks) && !rights.viewOnly;
  const canEdit = canManage || isAssignee;
  const column = getColumnForTask(task);
  const overdue = isOverdue(task);
  const typeMeta = getIssueType(task);
  const subtaskProgress = getSubtaskProgress(task);
  const logged = getLoggedHours(task);
  const estimate = Number(task.estimateHours) || 0;
  const remaining = Math.max(0, estimate - logged);
  const timePct = estimate > 0 ? Math.min(100, Math.round((logged / estimate) * 100)) : (logged > 0 ? 100 : 0);
  const watching = (task.watchers || []).includes(myName);
  const blocked = isBlocked(task, tasksById);
  const epic = task.epic ? tasksById.get(idOf(task.epic)) : null;
  const reporter = users.find((u) => idOf(u._id) === idOf(task.createdBy));
  const key = getIssueKey(task);

  const applyUpdate = (updated) => {
    if (!updated) return;
    setTask(updated);
    ws.patchTask?.(updated);
    onChanged?.(updated);
  };

  /**
   * Send a change. With `optimistic`, the screen updates immediately and the
   * server reply (or a revert on error) follows. Only the newest request's
   * reply is applied, so quick successive clicks can't undo each other.
   */
  // Offline, a person's own work waits on this computer and is sent when the network is back
  // (src/offline). Comments and work logs show at once, marked "Waiting to sync".
  const queueOffline = async (method, url, body, rule, optimistic) => {
    const item = await enqueue({ method, path: url, body, base: task.updatedAt, rule, title: task.taskName || key || 'IT task' });
    const now = new Date().toISOString();
    let local = optimistic ? { ...task, ...optimistic } : task;
    if (rule.kind === 'comment') {
      local = { ...local, comments: [...(local.comments || []), { _id: item.id, body: body.body, authorName: myName, createdAt: now, pending: true }] };
    } else if (rule.kind === 'worklog') {
      local = { ...local, workLogs: [...(local.workLogs || []), { _id: item.id, user: currentUser?._id, userName: myName, hours: Number(body.hours) || 0, note: body.note, loggedAt: body.loggedAt || now, pending: true }] };
    }
    setTask(local);
    ws.patchTask?.(local);
    toast({ title: 'Saved on this computer', description: 'You are offline. It will be sent as soon as you are back online.', status: 'info', duration: 3000 });
    return local;
  };

  const request = async (method, url, body, successMsg, optimistic) => {
    const rule = offlineRule(method, url, body);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (rule.ok) return queueOffline(method, url, body, rule, optimistic);
      toast({ title: 'You are offline', description: 'This needs the internet. Try again when you are connected.', status: 'warning' });
      return null;
    }
    const reqId = ++latestReq.current;
    const before = task;
    if (optimistic) {
      const next = { ...task, ...optimistic };
      setTask(next);
      ws.patchTask?.(next);
    } else {
      setSaving(true);
    }
    try {
      const { data } = await axios({ method, url: `${API()}${url}`, data: body, headers: { Authorization: `Bearer ${token}` } });
      // A newer change is in flight; its reply will carry this one too.
      if (reqId === latestReq.current) applyUpdate(data?.data);
      if (successMsg) toast({ title: successMsg, status: 'success', duration: 1500 });
      return data?.data || true;
    } catch (err) {
      // The network dropped: keep the person's work instead of losing it.
      if (isNetworkFailure(err) && rule.ok) return queueOffline(method, url, body, rule, optimistic);
      if (optimistic && reqId === latestReq.current) {
        setTask(before);
        ws.patchTask?.(before);
      }
      toast(isNetworkFailure(err)
        ? { title: 'No connection', description: 'This needs the internet. Try again when you are connected.', status: 'warning' }
        : { title: 'Could not save', description: err?.response?.data?.message || err.message, status: 'error' });
      return null;
    } finally {
      if (!optimistic) setSaving(false);
    }
  };

  const updateFields = (fields, msg) => {
    const optimistic = { ...fields };
    if ('storyPoints' in optimistic) optimistic.storyPoints = optimistic.storyPoints === '' || optimistic.storyPoints === null ? null : Number(optimistic.storyPoints);
    if ('estimateHours' in optimistic) optimistic.estimateHours = optimistic.estimateHours === '' || optimistic.estimateHours === null ? null : Number(optimistic.estimateHours);
    return request('put', `/api/it/${task._id}`, fields, msg, optimistic);
  };

  const changeColumn = (columnKey) => {
    const col = KANBAN_COLUMNS.find((c) => c.key === columnKey);
    if (!col || col.key === column) return;
    request('post', `/api/it/${task._id}/workflow`, { workflowStatus: col.workflow }, null, {
      workflowStatus: col.workflow,
      status: COLUMN_STATUS[col.key],
    });
  };

  // Only save a date once it is complete (typing in the field fires partial values).
  const saveDate = (field, value) => {
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    if ((toDateInput(task[field]) || '') === (value || '')) return;
    updateFields({ [field]: value || null });
  };

  const saveTitle = () => {
    setEditingTitle(false);
    const next = titleDraft.trim();
    if (next && next !== getTaskTitle(task)) updateFields({ taskName: next });
  };

  const saveDescription = () => {
    setEditingDesc(false);
    if (descDraft !== (task.description || '')) updateFields({ description: descDraft });
  };

  const subtasks = task.subtasks || [];
  const saveSubtasks = (next) => updateFields({ subtasks: next });
  const addSubtask = () => {
    const title = subtaskDraft.trim();
    if (!title) return;
    setSubtaskDraft('');
    saveSubtasks([...subtasks, { title, done: false }]);
  };

  const addLabel = () => {
    const value = labelDraft.trim().toLowerCase().replace(/\s+/g, '-');
    setLabelDraft('');
    if (!value || (task.labels || []).includes(value)) return;
    updateFields({ labels: [...(task.labels || []), value] });
  };

  const addLink = async () => {
    if (!linkTarget) return;
    const ok = await request('post', `/api/it/${task._id}/links`, { linkType, targetId: linkTarget }, 'Issue linked');
    if (ok) {
      setLinkOpen(false);
      setLinkTarget('');
      ws.fetchTasks?.();
    }
  };

  const removeLink = async (linkId) => {
    await request('delete', `/api/it/${task._id}/links/${linkId}`);
    ws.fetchTasks?.();
  };

  const submitWorkLog = async () => {
    const ok = await request('post', `/api/it/${task._id}/worklog`, { hours: logHours, note: logNote, loggedAt: logDate }, 'Work logged');
    if (ok) {
      setLogOpen(false);
      setLogHours('');
      setLogNote('');
    }
  };

  const submitComment = async () => {
    if (!comment.trim()) return;
    const ok = await request('post', `/api/it/${task._id}/comments`, { body: comment.trim() });
    if (ok) setComment('');
  };

  const deleteTask = async () => {
    if (!window.confirm(`Delete ${key || 'this issue'}? This cannot be undone.`)) return;
    setSaving(true);
    try {
      await axios.delete(`${API()}/api/it/${task._id}`, { headers: { Authorization: `Bearer ${token}` } });
      toast({ title: 'Issue deleted', status: 'success', duration: 2000 });
      onChanged?.(null, task._id);
      onClose();
    } catch (err) {
      toast({ title: 'Could not delete', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const defaultDelegate = pickDefaultDelegate(users.filter(canAssign), project, myName);
  const delegateOptions = teamOptions.filter((n) => n !== myName).map((n) => ({
    name: n,
    tag: n === defaultDelegate ? 'team leader (default)' : '',
  }));
  const canDelegate = isAssignee || canManage || String(task.taskLeader || '').trim().toLowerCase() === String(myName || '').trim().toLowerCase();
  const submitDelegate = async (to, note) => {
    const ok = await request('post', `/api/it/${task._id}/delegate`, { to, note }, `Delegated to ${to}`);
    if (ok) setDelegateOpen(false);
  };

  const copyKey = () => {
    const text = key ? `${key} ${getTaskTitle(task)}` : getTaskTitle(task);
    navigator.clipboard?.writeText(text);
    toast({ title: 'Copied to clipboard', status: 'info', duration: 1500 });
  };

  const openOther = (id) => {
    if (!ws.openIssue) return;
    onClose();
    setTimeout(() => ws.openIssue(id), 50);
  };

  const groupedLinks = (task.links || []).reduce((acc, link) => {
    (acc[link.linkType] = acc[link.linkType] || []).push(link);
    return acc;
  }, {});

  const history = [...(task.auditLog || [])].reverse();
  const workLogs = [...(task.workLogs || [])].sort((a, b) => new Date(b.loggedAt) - new Date(a.loggedAt));

  const IssueChip = ({ issue }) => (
    <HStack
      spacing={2}
      p={2}
      borderRadius="md"
      border="1px solid"
      borderColor={borderColor}
      cursor="pointer"
      _hover={{ bg: hoverBg }}
      onClick={() => openOther(issue._id)}
      flex={1}
      minW={0}
    >
      <IssueTypeIcon task={issue} size={14} />
      <Text fontSize="12px" fontWeight="700" color={muted} flexShrink={0}>{getIssueKey(issue)}</Text>
      <Text
        fontSize="13px"
        noOfLines={1}
        flex={1}
        textDecoration={isCompletedTask(issue) ? 'line-through' : undefined}
      >
        {getTaskTitle(issue)}
      </Text>
      <Badge fontSize="9px" colorScheme={COLUMN_SCHEME[getColumnForTask(issue)]}>
        {KANBAN_COLUMNS.find((c) => c.key === getColumnForTask(issue))?.label}
      </Badge>
    </HStack>
  );

  return (
    <Modal isOpen onClose={onClose} size={{ base: 'full', md: '5xl', xl: '6xl' }} scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.600" backdropFilter="blur(2px)" />
      <ModalContent
        borderRadius={{ base: 0, md: 'xl' }}
        overflow="hidden"
        bg={surface}
        maxH={{ md: '90vh' }}
        sx={{
          'input, textarea, select': { fontSize: '13px' },
          '.field-row .chakra-select__icon-wrapper': { opacity: 0, transition: 'opacity 0.15s', width: '1rem', fontSize: '14px' },
          '.field-row:hover .chakra-select__icon-wrapper': { opacity: 0.6 },
          '.field-row select': { paddingInlineEnd: '1.25rem', cursor: 'pointer' },
          '.field-row input[type="date"]': { cursor: 'pointer' },
        }}
      >
        {/* Top bar: breadcrumb + actions */}
        <Flex px={5} py={3} align="center" justify="space-between" borderBottom="1px solid" borderColor={borderColor} gap={3}>
          <HStack spacing={2} fontSize="12px" color={muted} minW={0} flexWrap="wrap">
            {project && <Text fontWeight="600" noOfLines={1}>{project.name}</Text>}
            {project && <Text>/</Text>}
            {epic && (
              <>
                <HStack spacing={1} cursor="pointer" onClick={() => openOther(epic._id)} _hover={{ textDecoration: 'underline' }}>
                  <IssueTypeIcon task={epic} size={14} />
                  <Text fontWeight="600">{getIssueKey(epic) || getTaskTitle(epic)}</Text>
                </HStack>
                <Text>/</Text>
              </>
            )}
            <HStack spacing={1.5}>
              <IssueTypeIcon task={task} size={16} />
              <Text fontWeight="700" color={headingColor}>{key || (isQuick ? 'Side task' : 'Task')}</Text>
            </HStack>
            {blocked && (
              <Badge colorScheme="red" display="inline-flex" alignItems="center" gap={1}>
                <Icon as={FiAlertOctagon} /> Blocked
              </Badge>
            )}
            {overdue && <Badge colorScheme="red" variant="subtle">Overdue</Badge>}
          </HStack>
          <HStack spacing={1}>
            {canDelegate && (
              <Tooltip label="Hand this issue over to someone (defaults to the team leader)">
                <Button size="sm" variant="ghost" leftIcon={<FiCornerUpRight />} fontSize="13px" onClick={() => setDelegateOpen(true)}>
                  Delegate
                </Button>
              </Tooltip>
            )}
            <Tooltip label={watching ? 'Stop watching' : 'Watch this issue'}>
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Icon as={watching ? FiEyeOff : FiEye} />}
                onClick={() => request('post', `/api/it/${task._id}/watch`)}
              >
                {(task.watchers || []).length}
              </Button>
            </Tooltip>
            <Menu placement="bottom-end">
              <MenuButton as={IconButton} icon={<FiMoreHorizontal />} size="sm" variant="ghost" aria-label="More actions" />
              <MenuList fontSize="13px">
                <MenuItem icon={<FiCopy />} onClick={copyKey}>Copy key & title</MenuItem>
                {permissions?.canDeleteTasks && (
                  <MenuItem icon={<FiTrash2 />} color="red.500" onClick={deleteTask}>Delete issue</MenuItem>
                )}
              </MenuList>
            </Menu>
            <IconButton icon={<FiX />} size="sm" variant="ghost" aria-label="Close" onClick={onClose} />
          </HStack>
        </Flex>

        <ModalBody p={0}>
          <Flex direction={{ base: 'column', lg: 'row' }} minH="60vh">
            {/* ── Main column ── */}
            <Box flex={1} minW={0} px={{ base: 4, md: 6 }} py={5}>
              {editingTitle ? (
                <Input
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={saveTitle}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveTitle(); if (e.key === 'Escape') setEditingTitle(false); }}
                  fontSize="18px"
                  fontWeight="700"
                  mb={4}
                  size="sm"
                />
              ) : (
                <Text
                  fontSize="18px"
                  fontWeight="700"
                  lineHeight="1.3"
                  color={headingColor}
                  mb={4}
                  px={1}
                  mx={-1}
                  borderRadius="md"
                  cursor={canEdit ? 'text' : 'default'}
                  _hover={canEdit ? { bg: hoverBg } : undefined}
                  onClick={() => { if (canEdit) { setTitleDraft(getTaskTitle(task)); setEditingTitle(true); } }}
                >
                  {getTaskTitle(task)}
                </Text>
              )}

              {/* Description */}
              <Box mb={6}>
                <SectionTitle>Description</SectionTitle>
                {editingDesc ? (
                  <Box>
                    <Textarea
                      autoFocus
                      value={descDraft}
                      onChange={(e) => setDescDraft(e.target.value)}
                      rows={6}
                      fontSize="13px"
                      placeholder="Describe the work, acceptance criteria, steps to reproduce..."
                    />
                    <HStack mt={2}>
                      <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} onClick={saveDescription}>Save</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingDesc(false)}>Cancel</Button>
                    </HStack>
                  </Box>
                ) : (
                  <Box
                    p={2}
                    mx={-2}
                    borderRadius="md"
                    cursor={canEdit ? 'text' : 'default'}
                    _hover={canEdit ? { bg: hoverBg } : undefined}
                    onClick={() => { if (canEdit) { setDescDraft(task.description || ''); setEditingDesc(true); } }}
                  >
                    <Text fontSize="13px" whiteSpace="pre-wrap" color={task.description ? undefined : muted}>
                      {task.description || (canEdit ? 'Add a description...' : 'No description.')}
                    </Text>
                  </Box>
                )}
              </Box>

              <OffboardingClearance task={task} permissions={permissions} myName={myName} onUpdated={applyUpdate} />

              {/* Subtasks / checklist */}
              <Box mb={6}>
                <SectionTitle right={subtaskProgress.total > 0 && (
                  <Text fontSize="12px" color={muted} fontWeight="600">{subtaskProgress.done}/{subtaskProgress.total} done</Text>
                )}
                >
                  Subtasks
                </SectionTitle>
                {subtaskProgress.total > 0 && (
                  <Progress value={subtaskProgress.pct} size="xs" colorScheme="green" borderRadius="full" mb={2} />
                )}
                <VStack align="stretch" spacing={1}>
                  {subtasks.map((st, idx) => (
                    <HStack key={st._id || idx} px={2} py={1.5} borderRadius="md" _hover={{ bg: hoverBg }} role="group">
                      <Checkbox
                        isChecked={st.done}
                        isDisabled={!canEdit || saving}
                        colorScheme="green"
                        onChange={() => saveSubtasks(subtasks.map((s, i) => (i === idx ? { ...s, done: !s.done } : s)))}
                      />
                      <Text fontSize="13px" flex={1} textDecoration={st.done ? 'line-through' : undefined} color={st.done ? muted : undefined}>
                        {st.title}
                      </Text>
                      {canEdit && (
                        <IconButton
                          icon={<FiX />}
                          size="xs"
                          variant="ghost"
                          aria-label="Remove subtask"
                          opacity={0}
                          _groupHover={{ opacity: 1 }}
                          onClick={() => saveSubtasks(subtasks.filter((_, i) => i !== idx))}
                        />
                      )}
                    </HStack>
                  ))}
                </VStack>
                {canEdit && (
                  <HStack mt={2}>
                    <Input
                      size="sm"
                      placeholder="Add a subtask and press Enter"
                      fontSize="13px"
                      h="30px"
                      value={subtaskDraft}
                      onChange={(e) => setSubtaskDraft(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addSubtask()}
                      borderRadius="md"
                    />
                    <IconButton icon={<FiPlus />} size="sm" aria-label="Add subtask" onClick={addSubtask} />
                  </HStack>
                )}
              </Box>

              {/* Child issues of an epic */}
              {task.issueType === 'epic' && (
                <Box mb={6}>
                  <SectionTitle right={childIssues.length > 0 && (
                    <Text fontSize="12px" color={muted} fontWeight="600">
                      {childIssues.filter(isCompletedTask).length}/{childIssues.length} done
                    </Text>
                  )}
                  >
                    Issues in this epic
                  </SectionTitle>
                  {childIssues.length > 0 && (
                    <Progress
                      value={Math.round((childIssues.filter(isCompletedTask).length / childIssues.length) * 100)}
                      size="xs"
                      colorScheme="purple"
                      borderRadius="full"
                      mb={2}
                    />
                  )}
                  <VStack align="stretch" spacing={1.5}>
                    {childIssues.length === 0 && (
                      <Text fontSize="13px" color={muted}>No issues yet. Set &quot;Epic&quot; on an issue to add it here.</Text>
                    )}
                    {childIssues.map((child) => <IssueChip key={child._id} issue={child} />)}
                  </VStack>
                </Box>
              )}

              {/* Linked issues */}
              {!isQuick && (
                <Box mb={6}>
                  <SectionTitle right={canEdit && !linkOpen && (
                    <Button size="xs" variant="ghost" leftIcon={<FiLink2 />} onClick={() => setLinkOpen(true)}>Link issue</Button>
                  )}
                  >
                    Linked issues
                  </SectionTitle>
                  {linkOpen && (
                    <Flex gap={2} mb={3} flexWrap="wrap">
                      <Select size="sm" w="170px" value={linkType} onChange={(e) => setLinkType(e.target.value)}>
                        {LINK_TYPES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                      </Select>
                      <Select size="sm" flex={1} minW="200px" placeholder="Choose an issue" value={linkTarget} onChange={(e) => setLinkTarget(e.target.value)}>
                        {linkCandidates.map((t) => (
                          <option key={t._id} value={t._id}>
                            {getIssueKey(t) ? `${getIssueKey(t)} — ` : ''}{getTaskTitle(t)}
                          </option>
                        ))}
                      </Select>
                      <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} onClick={addLink} isDisabled={!linkTarget} isLoading={saving}>Link</Button>
                      <Button size="sm" variant="ghost" onClick={() => setLinkOpen(false)}>Cancel</Button>
                    </Flex>
                  )}
                  {(task.links || []).length === 0 && !linkOpen && (
                    <Text fontSize="13px" color={muted}>No linked issues.</Text>
                  )}
                  <VStack align="stretch" spacing={3}>
                    {Object.entries(groupedLinks).map(([type, links]) => (
                      <Box key={type}>
                        <Text fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" mb={1}>{LINK_LABEL[type]}</Text>
                        <VStack align="stretch" spacing={1.5}>
                          {links.map((link) => {
                            const other = tasksById.get(idOf(link.task));
                            return (
                              <HStack key={link._id} spacing={1}>
                                {other ? <IssueChip issue={other} /> : (
                                  <Text fontSize="13px" color={muted} flex={1}>Issue not visible to you</Text>
                                )}
                                {canEdit && (
                                  <IconButton icon={<FiX />} size="xs" variant="ghost" aria-label="Remove link" onClick={() => removeLink(link._id)} />
                                )}
                              </HStack>
                            );
                          })}
                        </VStack>
                      </Box>
                    ))}
                  </VStack>
                </Box>
              )}

              {/* Result: time taken, deadline, quality review, kudos */}
              <WorkRecognition
                task={task}
                myName={myName}
                request={request}
                canReview={canSignOff && (Boolean(permissions?.canDeleteTasks) || !isAssignee)}
              />

              {/* Development (GitHub) */}
              <IssueDevelopment project={project} issueKey={key} title={getTaskTitle(task)} devLinks={task.devLinks} />

              {/* Activity */}
              <Box>
                <SectionTitle>Activity</SectionTitle>
                <Tabs size="sm" colorScheme="green" variant="soft-rounded" sx={{ '.chakra-tabs__tab': { fontSize: '12px', py: 1, px: 3 } }}>
                  <TabList mb={3}>
                    <Tab>Comments ({(task.comments || []).length})</Tab>
                    <Tab>Work log ({workLogs.length})</Tab>
                    <Tab>History</Tab>
                  </TabList>
                  <TabPanels>
                    <TabPanel p={0}>
                      <HStack align="flex-start" mb={4}>
                        <Avatar size="xs" name={myName} bg={BRAND} color="white" mt={1} />
                        <Box flex={1}>
                          <Textarea
                            size="sm"
                            rows={2}
                            placeholder="Add a comment... (Ctrl+Enter to send)"
                            value={comment}
                            onChange={(e) => setComment(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submitComment(); }}
                            borderRadius="md"
                          />
                          {comment.trim() && (
                            <Button mt={2} size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} rightIcon={<FiSend />} onClick={submitComment} isLoading={saving}>
                              Save
                            </Button>
                          )}
                        </Box>
                      </HStack>
                      <VStack align="stretch" spacing={4}>
                        {[...(task.comments || [])].reverse().map((c, idx) => (
                          <HStack key={c._id || idx} align="flex-start" spacing={3}>
                            <Avatar size="xs" name={c.authorName || 'Someone'} getInitials={() => initialsFor(c.authorName || 'S')} />
                            <Box flex={1} minW={0}>
                              <HStack spacing={2}>
                                <Text fontSize="13px" fontWeight="700">{c.authorName || 'Someone'}</Text>
                                <Text fontSize="xs" color={muted}>{timeAgo(c.createdAt)}</Text>
                                {c.pending && <Badge colorScheme="orange" fontSize="10px">Waiting to sync</Badge>}
                              </HStack>
                              <Text fontSize="13px" whiteSpace="pre-wrap">{c.body}</Text>
                            </Box>
                          </HStack>
                        ))}
                      </VStack>
                    </TabPanel>

                    <TabPanel p={0}>
                      <VStack align="stretch" spacing={3}>
                        {workLogs.length === 0 && <Text fontSize="13px" color={muted}>No work logged yet. Use &quot;Log work&quot; in the details panel.</Text>}
                        {workLogs.map((log) => (
                          <HStack key={log._id} align="flex-start" spacing={3}>
                            <Avatar size="xs" name={log.userName} getInitials={() => initialsFor(log.userName)} />
                            <Box flex={1}>
                              <HStack spacing={2}>
                                <Text fontSize="13px" fontWeight="700">{log.userName}</Text>
                                <Text fontSize="13px">logged <b>{formatHours(log.hours)}</b></Text>
                                <Text fontSize="xs" color={muted}>{formatDate(log.loggedAt)}</Text>
                                {log.pending && <Badge colorScheme="orange" fontSize="10px">Waiting to sync</Badge>}
                              </HStack>
                              {log.note && <Text fontSize="13px" color={muted}>{log.note}</Text>}
                            </Box>
                            {!log.pending && (idOf(log.user) === idOf(currentUser?._id) || permissions?.canDeleteTasks) && (
                              <IconButton
                                icon={<FiTrash2 />}
                                size="xs"
                                variant="ghost"
                                aria-label="Delete work log"
                                onClick={() => request('delete', `/api/it/${task._id}/worklog/${log._id}`)}
                              />
                            )}
                          </HStack>
                        ))}
                      </VStack>
                    </TabPanel>

                    <TabPanel p={0}>
                      <VStack align="stretch" spacing={3}>
                        {history.length === 0 && <Text fontSize="13px" color={muted}>No history recorded.</Text>}
                        {history.slice(0, 60).map((entry, idx) => (
                          <HStack key={entry._id || idx} align="flex-start" spacing={3}>
                            <Avatar size="xs" name={entry.actorName || 'System'} getInitials={() => initialsFor(entry.actorName || 'S')} />
                            <Box>
                              <Text fontSize="13px">
                                <b>{entry.actorName || 'System'}</b> {describeAuditEntry(entry)}
                              </Text>
                              <Text fontSize="xs" color={muted}>{timeAgo(entry.createdAt)}</Text>
                            </Box>
                          </HStack>
                        ))}
                      </VStack>
                    </TabPanel>
                  </TabPanels>
                </Tabs>
              </Box>
            </Box>

            {/* ── Details sidebar ── */}
            <Box
              w={{ base: '100%', lg: '340px' }}
              flexShrink={0}
              borderLeft={{ lg: '1px solid' }}
              borderTop={{ base: '1px solid', lg: 'none' }}
              borderColor={borderColor}
              bg={panelBg}
              px={5}
              py={5}
            >
              {/* Status */}
              <Menu>
                <MenuButton
                  as={Button}
                  size="sm"
                  rightIcon={<FiChevronDown />}
                  colorScheme={COLUMN_SCHEME[column]}
                  isDisabled={!canEdit || saving}
                  mb={4}
                  textTransform="uppercase"
                  fontSize="11px"
                  letterSpacing="0.04em"
                  h="28px"
                >
                  {KANBAN_COLUMNS.find((c) => c.key === column)?.label}
                </MenuButton>
                <Box display="inline-block" ml={2} verticalAlign="top">
                  <TaskQuickActions task={task} isLead={canSignOff} size="sm" onUpdated={applyUpdate} />
                </Box>
                <MenuList fontSize="13px">
                  {/* Officers submit for review; only a lead marks work Done. */}
                  {KANBAN_COLUMNS.filter((c) => canSignOff || c.key !== 'done').map((c) => (
                    <MenuItem key={c.key} onClick={() => changeColumn(c.key)}>
                      <Badge colorScheme={COLUMN_SCHEME[c.key]} mr={2}>{c.label}</Badge>
                    </MenuItem>
                  ))}
                </MenuList>
              </Menu>

              {rights.why === 'own' && column !== 'done' && (
                <Text fontSize="12px" color={muted} mb={3}>{column === 'review' ? 'Waiting for the IT Manager to approve it.' : 'The IT Manager approves this task. Submit it when it is ready.'}</Text>
              )}
              {rights.viewOnly && <Text fontSize="12px" color={muted} mb={3}>Given by the IT Manager. You can follow it, comment and send a reminder.</Text>}

              <Box bg={surface} border="1px solid" borderColor={borderColor} borderRadius="lg" px={4} py={2} mb={4}>
                <Text fontSize="12px" fontWeight="700" py={2} borderBottom="1px solid" borderColor={borderColor} mb={1}>Details</Text>

                <FieldRow label={(task.assignedTo || []).length > 1 ? 'Assignees' : 'Assignee'}>
                  {canManage ? (
                    <Menu closeOnSelect={false} isLazy onClose={() => setPeopleQuery('')} placement="bottom-start">
                      <MenuButton as={Box} cursor="pointer" py={1}>
                        {(task.assignedTo || []).length ? (
                          <HStack spacing={1.5} overflow="hidden">
                            <AvatarGroup size="2xs" max={3} spacing="-4px">
                              {task.assignedTo.map((n) => <Avatar key={n} name={n} getInitials={() => initialsFor(n)} />)}
                            </AvatarGroup>
                            <Text fontSize="13px" noOfLines={1}>{task.assignedTo.join(', ')}</Text>
                          </HStack>
                        ) : (
                          <HStack spacing={1.5}><Avatar size="2xs" bg="gray.300" /><Text fontSize="13px" color={muted}>Unassigned</Text></HStack>
                        )}
                      </MenuButton>
                      <Portal>
                        <MenuList fontSize="13px" zIndex={1500} minW="250px" py={1}>
                          <Box px={2} pb={1}>
                            <Input
                              size="sm"
                              autoFocus
                              placeholder="Search people..."
                              value={peopleQuery}
                              onChange={(e) => setPeopleQuery(e.target.value)}
                              onKeyDown={(e) => e.stopPropagation()}
                              borderRadius="md"
                              fontSize="13px"
                            />
                          </Box>
                          {myName && !isAssignee && teamOptions.includes(myName) && (
                            <MenuItem fontSize="13px" color="blue.500" onClick={() => updateFields({ assignedTo: [...(task.assignedTo || []), myName] })}>
                              Assign to me
                            </MenuItem>
                          )}
                          <Box maxH="240px" overflowY="auto">
                            <MenuOptionGroup
                              type="checkbox"
                              value={task.assignedTo || []}
                              onChange={(value) => updateFields({ assignedTo: Array.isArray(value) ? value : [value] })}
                            >
                              {teamOptions
                                .filter((n) => n.toLowerCase().includes(peopleQuery.trim().toLowerCase()))
                                .map((name) => (
                                  <MenuItemOption key={name} value={name} fontSize="13px">
                                    <HStack spacing={2}>
                                      <Avatar size="2xs" name={name} getInitials={() => initialsFor(name)} />
                                      <Text>{name}</Text>
                                    </HStack>
                                  </MenuItemOption>
                                ))}
                            </MenuOptionGroup>
                          </Box>
                          {(task.assignedTo || []).length > 0 && (
                            <MenuItem fontSize="12px" color={muted} borderTop="1px solid" borderColor={borderColor} mt={1} onClick={() => updateFields({ assignedTo: [] })}>
                              Unassign everyone
                            </MenuItem>
                          )}
                        </MenuList>
                      </Portal>
                    </Menu>
                  ) : (
                    <Text fontSize="13px">{(task.assignedTo || []).join(', ') || 'Unassigned'}</Text>
                  )}
                </FieldRow>

                {(task.assignedTo || []).length > 0 && (
                  <FieldRow label="Opened">
                    <Box>
                      {task.assignedTo.map((n) => {
                        const at = seenAt(task, n);
                        const waiting = getColumnForTask(task) === 'todo' && !task.startedAt;
                        let text = waiting ? 'Not opened yet' : 'Not recorded';
                        if (at) text = new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
                        return (
                          <Text key={n} fontSize="13px" color={!at && waiting ? 'orange.500' : undefined}>
                            {task.assignedTo.length > 1 ? `${n}: ` : ''}{text}
                          </Text>
                        );
                      })}
                    </Box>
                  </FieldRow>
                )}

                <FieldRow label="Reporter">
                  <HStack spacing={1.5}>
                    <Avatar size="2xs" name={displayName(reporter || {}) || task.requestedBy || 'Unknown'} />
                    <Text fontSize="13px">{displayName(reporter || {}) || task.requestedBy || '—'}</Text>
                  </HStack>
                </FieldRow>

                {!isQuick && (
                  <FieldRow label="Issue type">
                    <Select
                      size="xs"
                      variant="unstyled"
                      value={task.issueType || 'task'}
                      isDisabled={!canManage}
                      onChange={(e) => updateFields({ issueType: e.target.value })}
                      fontSize="13px"
                    >
                      {ISSUE_TYPE_LIST.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </Select>
                  </FieldRow>
                )}

                <FieldRow label="Area">
                  <Select
                    size="xs"
                    variant="unstyled"
                    value={task.workCategory || ''}
                    isDisabled={!canEdit}
                    onChange={(e) => updateFields({ workCategory: e.target.value })}
                    fontSize="13px"
                  >
                    <option value="">{project?.workCategory ? `Same as project (${CATEGORY_BY_ID[project.workCategory]?.label})` : 'Not set'}</option>
                    {WORK_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </Select>
                </FieldRow>

                <FieldRow label="Priority">
                  <Select
                    size="xs"
                    variant="unstyled"
                    value={task.priority || 'normal'}
                    isDisabled={!canEdit}
                    onChange={(e) => updateFields({ priority: e.target.value })}
                    fontSize="13px"
                    color={`${(PRIORITY_META[task.priority] || PRIORITY_META.normal).color}.500`}
                    fontWeight="600"
                  >
                    {Object.entries(PRIORITY_META).map(([value, meta]) => (
                      <option key={value} value={value}>{meta.label}</option>
                    ))}
                  </Select>
                </FieldRow>

                {!isQuick && (
                  <>
                    <FieldRow label="Story points">
                      <Select
                        size="xs"
                        variant="unstyled"
                        value={task.storyPoints ?? ''}
                        isDisabled={!canEdit}
                        onChange={(e) => updateFields({ storyPoints: e.target.value })}
                        fontSize="13px"
                      >
                        <option value="">None</option>
                        {STORY_POINT_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                      </Select>
                    </FieldRow>

                    <FieldRow label="Sprint">
                      <Select
                        size="xs"
                        variant="unstyled"
                        value={idOf(task.sprint) || ''}
                        isDisabled={!canManage || !projectId}
                        onChange={(e) => updateFields({ sprint: e.target.value || null })}
                        fontSize="13px"
                      >
                        <option value="">Backlog</option>
                        {sprints.filter((s) => s.status !== 'completed' || idOf(s._id) === idOf(task.sprint)).map((s) => (
                          <option key={s._id} value={s._id}>{s.name}{s.status === 'active' ? ' (active)' : ''}</option>
                        ))}
                      </Select>
                    </FieldRow>

                    {task.issueType !== 'epic' && (
                      <FieldRow label="Epic">
                        <Select
                          size="xs"
                          variant="unstyled"
                          value={idOf(task.epic) || ''}
                          isDisabled={!canManage}
                          onChange={(e) => updateFields({ epic: e.target.value || null })}
                          fontSize="13px"
                        >
                          <option value="">None</option>
                          {epicOptions.map((ep) => (
                            <option key={ep._id} value={ep._id}>{getIssueKey(ep) ? `${getIssueKey(ep)} ` : ''}{getTaskTitle(ep)}</option>
                          ))}
                        </Select>
                      </FieldRow>
                    )}
                  </>
                )}

                <FieldRow label="Labels">
                  <Wrap spacing={1} py={1}>
                    {(task.labels || []).map((label) => (
                      <WrapItem key={label}>
                        <Tag size="sm" borderRadius="full" colorScheme="gray">
                          <TagLabel>{label}</TagLabel>
                          {canEdit && (
                            <TagCloseButton onClick={() => updateFields({ labels: (task.labels || []).filter((l) => l !== label) })} />
                          )}
                        </Tag>
                      </WrapItem>
                    ))}
                    {canEdit && (
                      <WrapItem>
                        <Input
                          size="xs"
                          w="90px"
                          variant="flushed"
                          placeholder="+ label"
                          value={labelDraft}
                          onChange={(e) => setLabelDraft(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && addLabel()}
                          onBlur={() => labelDraft.trim() && addLabel()}
                        />
                      </WrapItem>
                    )}
                    {!canEdit && (task.labels || []).length === 0 && <Text fontSize="13px" color={muted}>None</Text>}
                  </Wrap>
                </FieldRow>

                <FieldRow label="Start date">
                  <Input
                    size="xs"
                    type="date"
                    variant="unstyled"
                    value={toDateInput(task.startDate)}
                    isDisabled={!canEdit}
                    onChange={(e) => saveDate('startDate', e.target.value)}
                    fontSize="13px"
                  />
                </FieldRow>

                <FieldRow label="Due date">
                  <Input
                    size="xs"
                    type="date"
                    variant="unstyled"
                    value={toDateInput(task.endDate)}
                    isDisabled={!canEdit}
                    onChange={(e) => saveDate('endDate', e.target.value)}
                    fontSize="13px"
                    color={overdue ? 'red.500' : undefined}
                    fontWeight={overdue ? '700' : undefined}
                  />
                  {task.dueDefaulted && task.endDate && (
                    <Text fontSize="10px" color="gray.500" title="Filled in from the request target, the sprint end or the side-task default. Change it if needed.">
                      set automatically
                    </Text>
                  )}
                </FieldRow>
              </Box>

              {/* Time tracking */}
              <Box bg={surface} border="1px solid" borderColor={borderColor} borderRadius="lg" px={4} py={3} mb={4}>
                <Flex justify="space-between" align="center" mb={2}>
                  <HStack spacing={1.5}>
                    <Icon as={FiClock} color={muted} />
                    <Text fontSize="12px" fontWeight="700">Time tracking</Text>
                  </HStack>
                  {canEdit && !logOpen && (
                    <Button size="xs" variant="outline" onClick={() => setLogOpen(true)}>Log work</Button>
                  )}
                </Flex>
                <Progress
                  value={timePct}
                  size="sm"
                  borderRadius="full"
                  colorScheme={estimate > 0 && logged > estimate ? 'orange' : 'blue'}
                  mb={1.5}
                />
                <Flex justify="space-between" fontSize="11px" color={muted} fontWeight="600">
                  <Text>{formatHours(logged)} logged</Text>
                  <Text>{estimate > 0 ? `${formatHours(remaining)} remaining` : 'No estimate'}</Text>
                </Flex>
                <FieldRow label="Estimate (h)">
                  <NumberInput
                    size="xs"
                    min={0}
                    step={0.5}
                    value={task.estimateHours ?? ''}
                    isDisabled={!canEdit}
                    onBlur={(e) => {
                      const v = e.target.value;
                      if (String(v) !== String(task.estimateHours ?? '')) updateFields({ estimateHours: v });
                    }}
                  >
                    <NumberInputField fontSize="13px" placeholder="e.g. 8" />
                  </NumberInput>
                </FieldRow>
                {logOpen && (
                  <Box mt={3} pt={3} borderTop="1px solid" borderColor={borderColor}>
                    <SimpleGrid columns={2} spacing={2} mb={2}>
                      <Input size="sm" type="number" min={0.25} step={0.25} placeholder="Hours" value={logHours} onChange={(e) => setLogHours(e.target.value)} />
                      <Input size="sm" type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} />
                    </SimpleGrid>
                    <Input size="sm" placeholder="What did you work on?" value={logNote} onChange={(e) => setLogNote(e.target.value)} mb={2} />
                    <HStack>
                      <Button size="xs" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} onClick={submitWorkLog} isLoading={saving} isDisabled={!logHours}>Save</Button>
                      <Button size="xs" variant="ghost" onClick={() => setLogOpen(false)}>Cancel</Button>
                    </HStack>
                  </Box>
                )}
              </Box>

              <Divider mb={3} />
              <VStack align="stretch" spacing={1} fontSize="11px" color={muted}>
                <Text>Created {timeAgo(task.createdAt)}{task.createdAt ? ` · ${formatDate(task.createdAt)}` : ''}</Text>
                <Text>Updated {timeAgo(task.updatedAt)}</Text>
                {task.finishedAt && <Text>Work finished {timeAgo(task.finishedAt)} · {formatDate(task.finishedAt)}</Text>}
                {task.resolvedAt && <Text>Resolved {timeAgo(task.resolvedAt)}</Text>}
                {(task.watchers || []).length > 0 && <Text>Watchers: {task.watchers.join(', ')}</Text>}
                <Text>Type: {typeMeta.label}{isQuick ? ' (side task)' : ''}</Text>
              </VStack>
            </Box>
          </Flex>
        </ModalBody>
      </ModalContent>
      <DelegateModal
        isOpen={delegateOpen}
        onClose={() => setDelegateOpen(false)}
        options={delegateOptions}
        defaultTo={defaultDelegate}
        onSubmit={submitDelegate}
        saving={saving}
      />
    </Modal>
  );
}
