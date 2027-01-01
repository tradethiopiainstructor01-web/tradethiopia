import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerHeader,
  DrawerOverlay,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  Link,
  Progress,
  Select,
  SimpleGrid,
  Spinner,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  Textarea,
  Tooltip,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import {
  FiCalendar,
  FiEdit2,
  FiExternalLink,
  FiFile,
  FiFileText,
  FiFlag,
  FiImage,
  FiLink,
  FiPaperclip,
  FiTrash2,
  FiUploadCloud,
  FiUser,
  FiZap,
} from 'react-icons/fi';
import ProjectTeamModal, { useProjectTeamOptions } from './ProjectTeamPicker';
import { useGithubTeam } from '../utils/useGithubTeam';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import ProjectIcon from './ProjectIcon';
import ProjectCodePanel from './ProjectCodePanel';
import ProjectGuidelinesPanel from './ProjectGuidelinesPanel';
import ProjectEnvPanel from './ProjectEnvPanel';
import {
  formatDate,
  getDaysRemaining,
  getProjectHealth,
  getProjectTaskStats,
  getTaskTitle,
  buildUserLookup,
  isCompletedTask,
} from '../utils/itProject';
import { getIssueKey, idOf, sumPoints } from '../utils/itIssue';

const API = () => import.meta.env.VITE_API_URL;
const STATUS_COLOR = { planning: 'gray', active: 'blue', completed: 'green', archived: 'purple' };
const SPRINT_COLOR = { planned: 'gray', active: 'blue', completed: 'green' };
const DOC_CATEGORIES = [
  { value: 'plan', label: 'Project plan' },
  { value: 'requirements', label: 'Requirements' },
  { value: 'design', label: 'Design' },
  { value: 'technical', label: 'Technical' },
  { value: 'contract', label: 'Contract' },
  { value: 'report', label: 'Report' },
  { value: 'other', label: 'Other' },
];
const CATEGORY_LABEL = Object.fromEntries(DOC_CATEGORIES.map((c) => [c.value, c.label]));
const BRAND = '#2d6a4f';

const formatSize = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const fileIcon = (mime = '') => {
  if (mime.startsWith('image/')) return FiImage;
  if (mime.includes('pdf') || mime.includes('word') || mime.includes('text')) return FiFileText;
  return FiFile;
};

function Stat({ label, value, tone }) {
  const bg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Box bg={bg} borderRadius="lg" p={3}>
      <Text fontSize="11px" color={muted} fontWeight="600">{label}</Text>
      <Text fontSize="lg" fontWeight="800" color={tone}>{value}</Text>
    </Box>
  );
}

// Team Leader asks to delete; the IT Manager deletes or keeps the project.
function DeleteRequestBox({ project, canManage, canRequest, token, currentUserId, onDelete, onChanged }) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingBg = useColorModeValue('red.50', 'rgba(254,178,178,0.08)');
  const request = project?.deleteRequest?.at ? project.deleteRequest : null;
  const url = `${import.meta.env.VITE_API_URL}/api/it-projects/${project?._id}/delete-request`;
  const headers = { Authorization: `Bearer ${token}` };

  const call = async (fn, done) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: done, status: 'success', duration: 2500 });
      setAsking(false);
      setReason('');
      onChanged?.();
    } catch (err) {
      toast({ title: 'Something went wrong', description: err?.response?.data?.message || err.message, status: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (request) {
    const mine = String(request.byId) === String(currentUserId);
    return (
      <Box mt={3} p={3} borderRadius="10px" bg={pendingBg} border="1px solid" borderColor="red.200">
        <Text fontSize="12px" fontWeight="700">🗑️ Delete requested by {request.byName}</Text>
        {request.reason && <Text fontSize="12px" mt={0.5}>&ldquo;{request.reason}&rdquo;</Text>}
        <HStack mt={2} spacing={2}>
          {canManage && <Button size="xs" colorScheme="red" onClick={onDelete}>Approve &amp; delete</Button>}
          {canManage && <Button size="xs" variant="outline" isLoading={busy} onClick={() => call(() => axios.delete(url, { headers }), 'Project kept. Request declined.')}>Keep project</Button>}
          {!canManage && mine && <Button size="xs" variant="outline" isLoading={busy} onClick={() => call(() => axios.delete(url, { headers }), 'Request withdrawn')}>Withdraw request</Button>}
          {!canManage && !mine && <Text fontSize="11px">Waiting for the IT Manager.</Text>}
        </HStack>
      </Box>
    );
  }
  if (!canRequest || canManage) return null;
  if (!asking) {
    return (
      <HStack mt={3}>
        <Button size="xs" leftIcon={<FiTrash2 />} variant="ghost" colorScheme="red" onClick={() => setAsking(true)}>Request delete</Button>
      </HStack>
    );
  }
  return (
    <Box mt={3}>
      <Textarea size="sm" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why should this project be deleted? The IT Manager decides." />
      <HStack mt={2} spacing={2}>
        <Button size="xs" colorScheme="red" isLoading={busy} isDisabled={!reason.trim()} onClick={() => call(() => axios.post(url, { reason }, { headers }), 'Sent to the IT Manager')}>Send request</Button>
        <Button size="xs" variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
      </HStack>
    </Box>
  );
}

export default function ProjectDetailsDrawer({
  isOpen,
  onClose,
  project,
  sprints = [],
  tasks = [],
  canManage,
  canRequestDelete = false,
  canManageTeam = false,
  onTeamSaved,
  onRequestChanged,
  onEdit,
  onDelete,
}) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const muted = useColorModeValue('gray.500', 'gray.400');
  const border = useColorModeValue('gray.200', 'gray.700');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const dropBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const selectBg = useColorModeValue('white', 'gray.800');

  const [docsRaw, setDocs] = useState({ documents: [], links: [] });
  // Never trust the response shape: a missing list must not crash the whole project page.
  const docs = {
    documents: Array.isArray(docsRaw?.documents) ? docsRaw.documents : [],
    links: Array.isArray(docsRaw?.links) ? docsRaw.links : [],
  };
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [category, setCategory] = useState('plan');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [docFilter, setDocFilter] = useState('all');
  const fileRef = useRef(null);

  const headers = { Authorization: `Bearer ${token}` };

  const loadDocs = useCallback(async () => {
    if (!project?._id || !token) return;
    setLoadingDocs(true);
    try {
      const { data } = await axios.get(`${API()}/api/it-projects/${project._id}/documents`, { headers: { Authorization: `Bearer ${token}` } });
      setDocs(data?.data || { documents: [], links: [] });
    } catch (err) {
      console.error('Failed to load project documents', err);
    } finally {
      setLoadingDocs(false);
    }
  }, [project?._id, token]);

  useEffect(() => { if (isOpen) loadDocs(); }, [isOpen, loadDocs]);

  const projectTasks = useMemo(() => (
    tasks.filter((t) => t.taskKind !== 'quick' && idOf(t.project) === idOf(project?._id))
  ), [tasks, project?._id]);
  const workItems = projectTasks.filter((t) => t.issueType !== 'epic');
  const epics = projectTasks.filter((t) => t.issueType === 'epic');

  const [teamOpen, setTeamOpen] = useState(false);
  const teamOptions = useProjectTeamOptions();
  const { statsFor } = useGithubTeam();
  if (!project) return null;

  const stats = getProjectTaskStats(project, tasks);
  const health = getProjectHealth(project, stats);
  const daysLeft = getDaysRemaining(project.endDate);
  // One team: the project members. Issue assignees are matched to them by any of their
  // names; names that match no active member (left the company, typo) are listed apart.
  const lookup = buildUserLookup(teamOptions);
  const openByUser = new Map();
  const strangers = new Map();
  workItems.forEach((t) => {
    const names = [...new Set([...(t.assignedTo || []), t.taskLeader].filter(Boolean))];
    const seen = new Set();
    names.forEach((n) => {
      const hit = lookup.get(String(n).trim().toLowerCase());
      if (hit) {
        const uid = String(hit.user._id);
        if (seen.has(uid)) return;
        seen.add(uid);
        if (!isCompletedTask(t)) openByUser.set(uid, (openByUser.get(uid) || 0) + 1);
      } else if (!isCompletedTask(t)) {
        strangers.set(n, (strangers.get(n) || 0) + 1);
      }
    });
  });
  // Project members this viewer may see (the Team Leader never sees the IT Manager).
  const members = (project?.members || [])
    .map((m) => teamOptions.find((u) => String(u._id) === String(m.user)))
    .filter(Boolean)
    .sort((a, b) => (String(b._id) === String(project?.leadUser)) - (String(a._id) === String(project?.leadUser)));
  const leadIsMember = members.some((u) => String(u._id) === String(project?.leadUser));
  const totalPoints = sumPoints(workItems);
  const donePoints = sumPoints(workItems.filter(isCompletedTask));
  const orderedSprints = [...sprints].sort((a, b) => new Date(a.startDate || a.createdAt || 0) - new Date(b.startDate || b.createdAt || 0));

  const upload = async (file) => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    form.append('category', category);
    setUploading(true);
    try {
      const { data } = await axios.post(`${API()}/api/it-projects/${project._id}/documents`, form, { headers });
      setDocs(data?.data || docs);
      toast({ title: `${file.name} uploaded`, status: 'success', duration: 2000 });
    } catch (err) {
      toast({ title: 'Upload failed', description: err?.response?.data?.message || err.message, status: 'error' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeDoc = async (doc) => {
    if (!window.confirm(`Remove "${doc.name}"?`)) return;
    try {
      const { data } = await axios.delete(`${API()}/api/it-projects/${project._id}/documents/${doc._id}`, { headers });
      setDocs(data?.data || docs);
    } catch (err) {
      toast({ title: 'Could not remove document', description: err?.response?.data?.message, status: 'error' });
    }
  };

  const addLink = async () => {
    if (!linkTitle.trim() || !linkUrl.trim()) return;
    try {
      const { data } = await axios.post(`${API()}/api/it-projects/${project._id}/links`, { title: linkTitle, url: linkUrl }, { headers });
      setDocs(data?.data || docs);
      setLinkTitle('');
      setLinkUrl('');
    } catch (err) {
      toast({ title: 'Could not add link', description: err?.response?.data?.message, status: 'error' });
    }
  };

  const removeLink = async (link) => {
    try {
      const { data } = await axios.delete(`${API()}/api/it-projects/${project._id}/links/${link._id}`, { headers });
      setDocs(data?.data || docs);
    } catch (err) {
      toast({ title: 'Could not remove link', description: err?.response?.data?.message, status: 'error' });
    }
  };

  const visibleDocs = docs.documents.filter((d) => docFilter === 'all' || d.category === docFilter);

  return (
    <Drawer isOpen={isOpen} onClose={onClose} placement="right" size={{ base: 'full', md: 'xl' }}>
      <DrawerOverlay bg="blackAlpha.500" backdropFilter="blur(2px)" />
      <DrawerContent>
        <DrawerCloseButton top={4} />
        <DrawerHeader borderBottom="1px solid" borderColor={border} pb={3}>
          <HStack spacing={3} align="flex-start" pr={8}>
            <ProjectIcon project={project} size={44} />
            <Box minW={0}>
              <Text fontSize="lg" fontWeight="800" noOfLines={1}>{project.name}</Text>
              <HStack spacing={1.5} mt={1} flexWrap="wrap">
                {project.key && <Badge variant="outline" fontSize="10px">{project.key}</Badge>}
                <Badge colorScheme={STATUS_COLOR[project.status] || 'gray'} textTransform="capitalize" fontSize="10px">{project.status}</Badge>
                <Badge colorScheme={health.color} variant="subtle" fontSize="10px">{health.label}</Badge>
              </HStack>
            </Box>
          </HStack>
          {canManage && (
            <HStack mt={3} spacing={2}>
              <Button size="xs" leftIcon={<FiEdit2 />} variant="outline" onClick={onEdit}>Edit project</Button>
              <Button size="xs" leftIcon={<FiTrash2 />} variant="ghost" colorScheme="red" onClick={onDelete}>Delete</Button>
            </HStack>
          )}
          <DeleteRequestBox
            project={project}
            canManage={canManage}
            canRequest={canRequestDelete}
            token={token}
            currentUserId={currentUser?._id}
            onDelete={onDelete}
            onChanged={onRequestChanged}
          />
        </DrawerHeader>

        <DrawerBody px={0} pt={2}>
          <Tabs colorScheme="green" size="sm" isLazy>
            <TabList px={5} overflowX="auto" overflowY="hidden" sx={{ scrollbarWidth: 'none' }}>
              <Tab fontWeight="700">Overview</Tab>
              <Tab fontWeight="700">Plan</Tab>
              <Tab fontWeight="700">
                Documents
                {(docs.documents.length + docs.links.length) > 0 && (
                  <Badge ml={1.5} borderRadius="full" fontSize="9px">{docs.documents.length + docs.links.length}</Badge>
                )}
              </Tab>
              <Tab fontWeight="700" whiteSpace="nowrap">Code</Tab>
              <Tab fontWeight="700" whiteSpace="nowrap">Guidelines</Tab>
              <Tab fontWeight="700" whiteSpace="nowrap">Env &amp; Deps</Tab>
            </TabList>

            <TabPanels>
              {/* ── Overview ── */}
              <TabPanel px={5}>
                <Text fontSize="sm" whiteSpace="pre-wrap" color={project.description ? undefined : muted} mb={4}>
                  {project.description || 'No description yet.'}
                </Text>

                <VStack align="stretch" spacing={2} mb={4} fontSize="13px">
                  <HStack><Icon as={FiCalendar} color={muted} /><Text>{formatDate(project.startDate) || '—'} → {formatDate(project.endDate) || '—'}</Text>
                    {daysLeft !== null && project.status !== 'completed' && (
                      <Badge colorScheme={daysLeft < 0 ? 'red' : daysLeft <= 5 ? 'orange' : 'gray'}>
                        {daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`}
                      </Badge>
                    )}
                  </HStack>
                  {(leadIsMember || !project.leadUser) && <HStack><Icon as={FiUser} color={muted} /><Text>Lead: {project.lead || 'Not set'}</Text></HStack>}
                </VStack>

                <Box mb={4}>
                  <Flex justify="space-between" fontSize="12px" fontWeight="700" mb={1}>
                    <Text>Progress</Text>
                    <Text>{stats.completed}/{stats.total} issues · {stats.completionPct}%</Text>
                  </Flex>
                  <Progress value={stats.completionPct} size="sm" borderRadius="full" colorScheme="green" />
                </Box>

                <SimpleGrid columns={3} spacing={2} mb={4}>
                  <Stat label="Issues" value={workItems.length} />
                  <Stat label="In progress" value={stats.inProgress} tone="blue.500" />
                  <Stat label="Overdue" value={stats.overdue} tone={stats.overdue ? 'red.500' : undefined} />
                  <Stat label="Story points" value={`${donePoints}/${totalPoints}`} />
                  <Stat label="Sprints" value={sprints.length} />
                  <Stat label="Epics" value={epics.length} />
                </SimpleGrid>

                <Flex justify="space-between" align="center" mb={2}>
                  <Text fontSize="12px" fontWeight="700" color={muted}>TEAM ON THIS PROJECT</Text>
                  {canManageTeam && <Button size="xs" variant="outline" onClick={() => setTeamOpen(true)}>Manage team</Button>}
                </Flex>
                {members.length > 0 && (
                  <VStack align="stretch" spacing={1} mb={3}>
                    {members.map((u) => {
                      const gh = statsFor(u);
                      const name = u.fullName || u.username;
                      return (
                        <HStack key={u._id} spacing={2} fontSize="13px">
                          <Avatar size="xs" name={name} src={gh?.avatarUrl || undefined} />
                          <Text flex="1" noOfLines={1}>{name}</Text>
                          {String(u._id) === String(project.leadUser) && <Badge fontSize="9px" colorScheme="green">Lead</Badge>}
                          <Text fontSize="11px" color={muted}>{openByUser.get(String(u._id)) || 0} open</Text>
                          {gh?.login
                            ? <Text fontSize="11px" color={muted}>@{gh.login}</Text>
                            : <Badge fontSize="9px" colorScheme="orange" variant="subtle">no GitHub</Badge>}
                        </HStack>
                      );
                    })}
                    {project?.repo?.fullName && (
                      <Text fontSize="11px" color={muted}>Members with a GitHub username have access to {project.repo.fullName}.</Text>
                    )}
                  </VStack>
                )}
                {members.length === 0 && <Text fontSize="sm" color={muted} mb={2}>Nobody on the team yet.</Text>}
                {strangers.size > 0 && (
                  <Box borderWidth="1px" borderColor="orange.200" bg="orange.50" borderRadius="lg" p={2.5} mt={1}>
                    <Text fontSize="11px" fontWeight="700" color="orange.700" mb={1}>Open issues given to someone not on the team</Text>
                    {[...strangers.entries()].map(([n, count]) => (
                      <Text key={n} fontSize="12px" color="orange.800">{n} · {count} open — this person has left or the name is wrong; reassign these issues.</Text>
                    ))}
                  </Box>
                )}
              </TabPanel>

              {/* ── Plan ── */}
              <TabPanel px={5}>
                <Text fontSize="12px" fontWeight="700" color={muted} mb={2}>SPRINT PLAN</Text>
                <VStack align="stretch" spacing={0} mb={5} position="relative">
                  {orderedSprints.length === 0 && <Text fontSize="sm" color={muted}>No sprints planned yet.</Text>}
                  {orderedSprints.map((s, idx) => {
                    const items = workItems.filter((t) => idOf(t.sprint) === idOf(s._id));
                    const done = s.status === 'completed' ? (s.completedCount || items.filter(isCompletedTask).length) : items.filter(isCompletedTask).length;
                    const total = s.status === 'completed' ? (s.committedCount || items.length) : items.length;
                    const pct = total ? Math.round((done / total) * 100) : 0;
                    return (
                      <Flex key={s._id} gap={3}>
                        <Flex direction="column" align="center">
                          <Box boxSize="12px" borderRadius="full" bg={`${SPRINT_COLOR[s.status]}.400`} mt={1.5} />
                          {idx < orderedSprints.length - 1 && <Box w="2px" flex={1} bg={border} />}
                        </Flex>
                        <Box flex={1} pb={4}>
                          <HStack justify="space-between">
                            <Text fontSize="13px" fontWeight="700">{s.name}</Text>
                            <Badge colorScheme={SPRINT_COLOR[s.status]} fontSize="9px" textTransform="capitalize">{s.status}</Badge>
                          </HStack>
                          <Text fontSize="11px" color={muted}>{formatDate(s.startDate) || '—'} → {formatDate(s.endDate) || '—'} · {done}/{total} done</Text>
                          {s.goal && (
                            <HStack spacing={1} mt={1} fontSize="12px"><Icon as={FiFlag} color="blue.400" boxSize={3} /><Text noOfLines={2}>{s.goal}</Text></HStack>
                          )}
                          <Progress value={pct} size="xs" borderRadius="full" colorScheme={SPRINT_COLOR[s.status] === 'gray' ? 'gray' : SPRINT_COLOR[s.status]} mt={1.5} />
                        </Box>
                      </Flex>
                    );
                  })}
                  {project.endDate && (
                    <Flex gap={3}>
                      <Box boxSize="12px" borderRadius="sm" transform="rotate(45deg)" bg="orange.400" mt={1.5} ml="0" />
                      <Text fontSize="13px" fontWeight="700">Target launch · {formatDate(project.endDate)}</Text>
                    </Flex>
                  )}
                </VStack>

                <Text fontSize="12px" fontWeight="700" color={muted} mb={2}>EPICS</Text>
                <VStack align="stretch" spacing={2}>
                  {epics.length === 0 && <Text fontSize="sm" color={muted}>No epics yet. Create them from the Backlog tab.</Text>}
                  {epics.map((epic) => {
                    const children = workItems.filter((t) => idOf(t.epic) === idOf(epic._id));
                    const done = children.filter(isCompletedTask).length;
                    const pct = children.length ? Math.round((done / children.length) * 100) : 0;
                    return (
                      <Box key={epic._id} p={2.5} border="1px solid" borderColor={border} borderRadius="lg">
                        <HStack justify="space-between" mb={1}>
                          <HStack spacing={1.5} minW={0}>
                            <Icon as={FiZap} color="purple.500" />
                            <Text fontSize="13px" fontWeight="700" noOfLines={1}>{getTaskTitle(epic)}</Text>
                          </HStack>
                          <Text fontSize="11px" color={muted} flexShrink={0}>{getIssueKey(epic)} · {done}/{children.length}</Text>
                        </HStack>
                        <Progress value={pct} size="xs" colorScheme="purple" borderRadius="full" />
                      </Box>
                    );
                  })}
                </VStack>
              </TabPanel>

              {/* ── Documents ── */}
              <TabPanel px={5}>
                <Box
                  border="2px dashed"
                  borderColor={border}
                  borderRadius="xl"
                  p={4}
                  bg={dropBg}
                  mb={4}
                  textAlign="center"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files?.[0]); }}
                >
                  <Icon as={FiUploadCloud} boxSize={6} color={muted} mb={1} />
                  <Text fontSize="13px" fontWeight="600">Drop a file here, or choose one</Text>
                  <Text fontSize="11px" color={muted} mb={3}>PDF, Word, Excel, PowerPoint, images, ZIP · up to 20 MB</Text>
                  <HStack justify="center" spacing={2}>
                    <Select size="sm" w="160px" value={category} onChange={(e) => setCategory(e.target.value)} bg={selectBg}>
                      {DOC_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </Select>
                    <Button size="sm" leftIcon={<FiPaperclip />} bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={uploading} onClick={() => fileRef.current?.click()}>
                      Upload
                    </Button>
                    <input ref={fileRef} type="file" hidden onChange={(e) => upload(e.target.files?.[0])} />
                  </HStack>
                </Box>

                <Flex justify="space-between" align="center" mb={2}>
                  <Text fontSize="12px" fontWeight="700" color={muted}>FILES ({docs.documents.length})</Text>
                  {docs.documents.length > 0 && (
                    <Select size="xs" w="140px" value={docFilter} onChange={(e) => setDocFilter(e.target.value)}>
                      <option value="all">All categories</option>
                      {DOC_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </Select>
                  )}
                </Flex>
                {loadingDocs ? <Flex justify="center" py={4}><Spinner size="sm" /></Flex> : (
                  <VStack align="stretch" spacing={1} mb={5}>
                    {visibleDocs.length === 0 && <Text fontSize="sm" color={muted}>No documents yet. Upload the project plan, requirements or designs.</Text>}
                    {visibleDocs.map((doc) => (
                      <HStack key={doc._id} p={2} borderRadius="md" _hover={{ bg: rowHover }} spacing={3}>
                        <Flex boxSize="34px" borderRadius="md" bg="green.50" _dark={{ bg: 'rgba(45,106,79,0.25)' }} align="center" justify="center" flexShrink={0}>
                          <Icon as={fileIcon(doc.mimeType)} color={BRAND} />
                        </Flex>
                        <Box flex={1} minW={0}>
                          <Link href={doc.url} isExternal fontSize="13px" fontWeight="600" noOfLines={1}>{doc.name}</Link>
                          <Text fontSize="11px" color={muted} noOfLines={1}>
                            {CATEGORY_LABEL[doc.category] || 'Other'} · {formatSize(doc.size)} · {doc.uploadedByName || 'Someone'} · {formatDate(doc.uploadedAt)}
                          </Text>
                        </Box>
                        <Tooltip label="Open">
                          <IconButton as="a" href={doc.url} target="_blank" rel="noreferrer" size="xs" variant="ghost" icon={<FiExternalLink />} aria-label="Open document" />
                        </Tooltip>
                        {(canManage || idOf(doc.uploadedBy) === idOf(currentUser?._id)) && (
                          <IconButton size="xs" variant="ghost" colorScheme="red" icon={<FiTrash2 />} aria-label="Remove document" onClick={() => removeDoc(doc)} />
                        )}
                      </HStack>
                    ))}
                  </VStack>
                )}

                <Text fontSize="12px" fontWeight="700" color={muted} mb={2}>QUICK LINKS</Text>
                <VStack align="stretch" spacing={1} mb={3}>
                  {docs.links.length === 0 && <Text fontSize="sm" color={muted}>Add the repository, staging site, designs or anything else the team opens often.</Text>}
                  {docs.links.map((link) => (
                    <HStack key={link._id} p={2} borderRadius="md" _hover={{ bg: rowHover }}>
                      <Icon as={FiLink} color={muted} />
                      <Link href={link.url} isExternal fontSize="13px" fontWeight="600" flex={1} noOfLines={1}>{link.title}</Link>
                      <Text fontSize="11px" color={muted} noOfLines={1} maxW="180px">{link.url.replace(/^https?:\/\//, '')}</Text>
                      {canManage && (
                        <IconButton size="xs" variant="ghost" icon={<FiTrash2 />} aria-label="Remove link" onClick={() => removeLink(link)} />
                      )}
                    </HStack>
                  ))}
                </VStack>
                <HStack>
                  <Input size="sm" placeholder="Title (e.g. GitHub repo)" value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} />
                  <Input size="sm" placeholder="https://..." value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLink()} />
                  <Button size="sm" onClick={addLink} isDisabled={!linkTitle.trim() || !linkUrl.trim()}>Add</Button>
                </HStack>
              </TabPanel>

              {/* ── Code (GitHub) ── */}
              <TabPanel px={5}>
                <ProjectCodePanel project={project} />
              </TabPanel>

              {/* ── Guidelines (locked) ── */}
              <TabPanel px={5}>
                <ProjectGuidelinesPanel project={project} />
              </TabPanel>

              {/* ── Env vault + dependencies ── */}
              <TabPanel px={5}>
                <ProjectEnvPanel project={project} />
              </TabPanel>
            </TabPanels>
          </Tabs>
        </DrawerBody>
      </DrawerContent>
      {canManageTeam && (
        <ProjectTeamModal isOpen={teamOpen} onClose={() => setTeamOpen(false)} project={project} onSaved={onTeamSaved} />
      )}
    </Drawer>
  );
}
