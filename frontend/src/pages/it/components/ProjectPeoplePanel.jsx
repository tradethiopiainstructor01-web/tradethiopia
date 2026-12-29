import React, { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Collapse,
  Flex,
  HStack,
  Icon,
  SimpleGrid,
  Text,
  Tooltip,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiCheckCircle, FiChevronDown, FiChevronRight, FiClock, FiGithub, FiUsers, FiXCircle } from 'react-icons/fi';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import { KANBAN_COLUMNS, getColumnForTask, getTaskTitle, isCompletedTask } from '../utils/itProject';
import { buildProjectWorkload, timeAgo } from '../utils/itIssue';
import { isAssigneeOf } from '../utils/itRbac';
import { itRoleLabel } from '../utils/itSpecialties';
import { useGithubTeam } from '../utils/useGithubTeam';
import { useItApi } from './ProjectCodePanel';

const idOf = (v) => String(v?._id || v || '');
const norm = (v) => String(v || '').trim().toLowerCase();
const isOverdue = (t) => !isCompletedTask(t) && t.endDate && new Date(t.endDate) < new Date();
const COLUMN_COLOR = { todo: 'gray', in_progress: 'blue', review: 'purple', done: 'green' };

const ACCESS = {
  access: { label: 'Has access', color: 'green', icon: FiCheckCircle },
  pending: { label: 'Invite pending', color: 'orange', icon: FiClock },
  none: { label: 'No access', color: 'red', icon: FiXCircle },
  no_github: { label: 'No GitHub username', color: 'gray', icon: FiGithub },
  unknown: { label: 'Unknown', color: 'gray', icon: FiGithub },
};

function Stat({ label, value, sub }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Box bg={bg} border="1px solid" borderColor={border} borderRadius="10px" px={4} py={3}>
      <Text fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" letterSpacing="0.04em">{label}</Text>
      <Text fontSize="22px" fontWeight="800" lineHeight="1.2">{value}</Text>
      {sub && <Text fontSize="11px" color={muted}>{sub}</Text>}
    </Box>
  );
}

/**
 * Everyone on a project in one place: what they are doing now, what waits for review,
 * what is late, when they were last active and whether they can reach the code.
 * Leads only.
 */
export default function ProjectPeoplePanel({ project, tasks = [], canManageTeam = false, onManageTeam }) {
  const ws = useITWorkspace();
  const api = useItApi();
  const { currentUser, users = [] } = useUserStore();
  const { statsFor } = useGithubTeam();
  const viewerIsManager = itRoleLabel(currentUser?.role) === 'IT Manager';
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const hover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const warnBg = useColorModeValue('orange.50', 'rgba(251,146,60,0.08)');
  const [open, setOpen] = useState(null);
  const [overview, setOverview] = useState(null);
  const [ghError, setGhError] = useState('');
  const repo = project?.repo?.fullName || '';

  useEffect(() => {
    if (!repo || !project?._id) { setOverview(null); return undefined; }
    let alive = true;
    api('get', `/${project._id}/repo/overview`)
      .then((r) => { if (alive) { setOverview(r?.data || null); setGhError(''); } })
      .catch((e) => { if (alive) setGhError(e?.response?.data?.message || 'GitHub information is not available right now.'); });
    return () => { alive = false; };
  }, [api, project?._id, repo, (project?.members || []).length]); // eslint-disable-line react-hooks/exhaustive-deps

  const projectTasks = useMemo(() => tasks.filter((t) => t.taskKind !== 'quick' && t.issueType !== 'epic' && idOf(t.project) === idOf(project?._id)), [tasks, project?._id]);
  const wl = useMemo(() => buildProjectWorkload(projectTasks, users, project?.members || []), [projectTasks, users, project?.members]);
  const userById = useMemo(() => new Map(users.map((u) => [String(u._id), u])), [users]);
  const hidden = (role) => !viewerIsManager && itRoleLabel(role) === 'IT Manager';

  const accessLogins = useMemo(() => new Set((overview?.collaborators || []).map((c) => norm(c.login))), [overview]);
  const pendingLogins = useMemo(() => new Set((overview?.invitations || []).map((i) => norm(i.login))), [overview]);
  const lastCommitByLogin = useMemo(() => new Map((overview?.members || []).filter((m) => m.login).map((m) => [norm(m.login), m.lastCommitAt])), [overview]);

  const people = useMemo(() => {
    const rows = [...wl.active, ...wl.outside, ...wl.gone].filter((r) => !hidden(r.role));
    return rows.map((r) => {
      const user = r.userId ? userById.get(String(r.userId)) : null;
      const mine = projectTasks.filter((t) => (user ? isAssigneeOf(t, user) : (t.assignedTo || []).some((a) => norm(a) === norm(r.name))));
      const now = mine.filter((t) => getColumnForTask(t) === 'in_progress');
      const review = mine.filter((t) => getColumnForTask(t) === 'review');
      const overdue = mine.filter(isOverdue);
      const login = user ? statsFor(user)?.login || '' : '';
      let access = 'unknown';
      if (repo) {
        if (!login) access = 'no_github';
        else if (overview?.collaborators === null || !overview) access = 'unknown';
        else if (accessLogins.has(norm(login))) access = 'access';
        else if (pendingLogins.has(norm(login))) access = 'pending';
        else access = 'none';
      }
      const times = mine.map((t) => new Date(t.updatedAt || t.createdAt || 0).getTime());
      const commitAt = login ? lastCommitByLogin.get(norm(login)) : null;
      if (commitAt) times.push(new Date(commitAt).getTime());
      const last = times.length ? Math.max(...times) : 0;
      const openTasks = mine.filter((t) => !isCompletedTask(t))
        .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || (new Date(a.endDate || 8.64e15) - new Date(b.endDate || 8.64e15)));
      return { ...r, user, login, access, now, review, overdue, openTasks, last };
    }).sort((a, b) => Number(b.onTeam) - Number(a.onTeam) || b.overdue.length - a.overdue.length || b.open - a.open || a.name.localeCompare(b.name));
  }, [wl, userById, projectTasks, statsFor, repo, overview, accessLogins, pendingLogins, lastCommitByLogin]); // eslint-disable-line react-hooks/exhaustive-deps

  const warnings = useMemo(() => {
    const list = [];
    people.filter((p) => ['inactive', 'unknown'].includes(p.status) && p.open > 0)
      .forEach((p) => list.push(`${p.name} is no longer active but still has ${p.open} open task${p.open === 1 ? '' : 's'}. Reassign them.`));
    people.filter((p) => p.status === 'active' && !p.onTeam && p.open > 0)
      .forEach((p) => list.push(`${p.name} has ${p.open} open task${p.open === 1 ? '' : 's'} here but is not a project member.`));
    if (wl.unassigned?.open) list.push(`${wl.unassigned.open} open task${wl.unassigned.open === 1 ? ' has' : 's have'} nobody assigned.`);
    if (repo && overview) {
      const known = new Set(people.map((p) => norm(p.login)).filter(Boolean));
      const owner = norm(project?.repo?.owner);
      const nameByLogin = new Map((overview.members || []).map((m) => [norm(m.login), m.name]));
      const hiddenNames = new Set(users.filter((u) => hidden(u.role)).map((u) => norm(u.fullName || u.username)));
      [...(overview.collaborators || []).map((c) => ({ login: c.login, pending: false })), ...(overview.invitations || []).map((i) => ({ login: i.login, pending: true }))]
        .filter((c) => c.login && norm(c.login) !== owner && !known.has(norm(c.login)) && !hiddenNames.has(norm(nameByLogin.get(norm(c.login)))))
        .forEach((c) => {
          const who = nameByLogin.get(norm(c.login));
          list.push(`@${c.login}${who ? ` (${who})` : ''} ${c.pending ? 'was invited to' : 'can reach'} the code but is not on this project.`);
        });
      people.filter((p) => p.onTeam && p.access === 'no_github')
        .forEach((p) => list.push(`${p.name} has no GitHub username on their profile, so they cannot be given access to the code.`));
    }
    return list;
  }, [people, wl.unassigned, repo, overview, project?.repo?.owner, users]); // eslint-disable-line react-hooks/exhaustive-deps

  const team = people.filter((p) => p.onTeam);
  const totals = {
    working: team.filter((p) => p.now.length).length,
    review: people.reduce((s, p) => s + p.review.length, 0),
    overdue: people.reduce((s, p) => s + p.overdue.length, 0),
    pending: people.filter((p) => p.access === 'pending').length,
  };

  return (
    <VStack align="stretch" spacing={4}>
      <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
        <Box>
          <Text fontWeight="800" fontSize="md">People</Text>
          <Text fontSize="13px" color={muted}>Who is on this project, what they are doing now and whether they can reach the code.</Text>
        </Box>
        {canManageTeam && onManageTeam && <Button size="sm" leftIcon={<FiUsers />} variant="outline" onClick={onManageTeam}>Manage team</Button>}
      </Flex>

      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
        <Stat label="On the project" value={team.length} sub={`${totals.working} working on something now`} />
        <Stat label="Waiting for review" value={totals.review} sub="submitted, needs a lead" />
        <Stat label="Overdue" value={totals.overdue} sub="open tasks past their due date" />
        <Stat label="GitHub invites pending" value={repo ? totals.pending : '—'} sub={repo ? 'they must accept on GitHub' : 'no repository linked'} />
      </SimpleGrid>

      {warnings.length > 0 && (
        <Box bg={warnBg} border="1px solid" borderColor="orange.200" _dark={{ borderColor: 'orange.700' }} borderRadius="10px" px={4} py={3}>
          <HStack spacing={2} mb={1.5}><Icon as={FiAlertTriangle} color="orange.500" /><Text fontSize="13px" fontWeight="700">Needs attention</Text></HStack>
          <VStack align="stretch" spacing={1}>
            {warnings.map((w) => <Text key={w} fontSize="13px">{w}</Text>)}
          </VStack>
        </Box>
      )}
      {ghError && <Text fontSize="12px" color={muted}>GitHub: {ghError}</Text>}

      <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="10px" overflow="hidden">
        <Flex px={4} py={2} fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" letterSpacing="0.04em" borderBottom="1px solid" borderColor={border} gap={3} display={{ base: 'none', md: 'flex' }}>
          <Box flex="2.2">Person</Box>
          <Box flex="2.6">Working on now</Box>
          <Box flex="0.8" textAlign="center">Review</Box>
          <Box flex="0.8" textAlign="center">Overdue</Box>
          <Box flex="0.9" textAlign="center">Open / done</Box>
          <Box flex="1">Last active</Box>
          {repo && <Box flex="1.3">Code access</Box>}
        </Flex>
        {people.map((p) => {
          const a = ACCESS[p.access];
          const expanded = open === p.key;
          return (
            <Box key={p.key} borderBottom="1px solid" borderColor={border} _last={{ borderBottom: 0 }}>
              <Flex align="center" gap={3} px={4} py={2.5} cursor="pointer" _hover={{ bg: hover }} onClick={() => setOpen(expanded ? null : p.key)} wrap={{ base: 'wrap', md: 'nowrap' }}>
                <HStack flex="2.2" minW={0} spacing={2.5}>
                  <Icon as={expanded ? FiChevronDown : FiChevronRight} color={muted} />
                  <Avatar size="sm" name={p.name} src={p.user?.photoUrl || undefined} />
                  <Box minW={0}>
                    <Text fontSize="13px" fontWeight="700" noOfLines={1}>{p.name}</Text>
                    <HStack spacing={1}>
                      <Text fontSize="11px" color={muted} noOfLines={1}>{itRoleLabel(p.role) || 'Unknown role'}</Text>
                      {!p.onTeam && p.status === 'active' && <Badge fontSize="9px" colorScheme="orange">not a member</Badge>}
                      {['inactive', 'unknown'].includes(p.status) && <Badge fontSize="9px" colorScheme="red">inactive</Badge>}
                    </HStack>
                  </Box>
                </HStack>
                <Box flex="2.6" minW={0}>
                  {p.now.length ? (
                    <Text fontSize="13px" noOfLines={1} title={p.now.map(getTaskTitle).join(', ')}>
                      {p.now[0].issueKey ? <Text as="span" color={muted} fontWeight="600">{p.now[0].issueKey} </Text> : null}
                      {getTaskTitle(p.now[0])}{p.now.length > 1 ? <Text as="span" color={muted}> +{p.now.length - 1} more</Text> : null}
                    </Text>
                  ) : (
                    <Text fontSize="13px" color={muted}>{p.open ? 'Nothing started' : 'No open work'}</Text>
                  )}
                </Box>
                <Box flex="0.8" textAlign="center"><Text fontSize="13px" fontWeight={p.review.length ? 700 : 400} color={p.review.length ? 'purple.500' : muted}>{p.review.length}</Text></Box>
                <Box flex="0.8" textAlign="center"><Text fontSize="13px" fontWeight={p.overdue.length ? 700 : 400} color={p.overdue.length ? 'red.500' : muted}>{p.overdue.length}</Text></Box>
                <Box flex="0.9" textAlign="center"><Text fontSize="13px">{p.open} <Text as="span" color={muted}>/ {p.done}</Text></Text></Box>
                <Box flex="1"><Text fontSize="12px" color={muted}>{p.last ? timeAgo(p.last) : 'never'}</Text></Box>
                {repo && (
                  <Box flex="1.3">
                    <Tooltip label={p.login ? `@${p.login}` : 'Add their GitHub username on their profile'} openDelay={300}>
                      <Badge colorScheme={a.color} fontSize="10px" display="inline-flex" alignItems="center" gap={1} px={2} py={0.5}>
                        <Icon as={a.icon} />{a.label}
                      </Badge>
                    </Tooltip>
                  </Box>
                )}
              </Flex>
              <Collapse in={expanded} animateOpacity>
                <Box px={4} pb={3} pl={{ base: 4, md: 14 }}>
                  {p.openTasks.length ? p.openTasks.map((t) => {
                    const col = getColumnForTask(t);
                    return (
                      <HStack key={t._id} spacing={3} py={1.5} px={2} borderRadius="md" cursor="pointer" _hover={{ bg: hover }} onClick={() => ws.openIssue?.(t._id)}>
                        <Badge fontSize="9px" minW="74px" textAlign="center" colorScheme={COLUMN_COLOR[col] || 'gray'}>{KANBAN_COLUMNS.find((c) => c.key === col)?.label}</Badge>
                        <Text fontSize="13px" flex="1" noOfLines={1}>
                          {t.issueKey ? <Text as="span" color={muted} fontWeight="600">{t.issueKey} </Text> : null}{getTaskTitle(t)}
                        </Text>
                        {t.endDate && <Text fontSize="11px" color={isOverdue(t) ? 'red.500' : muted} fontWeight={isOverdue(t) ? 700 : 400}>due {new Date(t.endDate).toLocaleDateString()}</Text>}
                      </HStack>
                    );
                  }) : <Text fontSize="12px" color={muted} py={1}>No open tasks in this project.</Text>}
                  {p.done > 0 && <Text fontSize="11px" color={muted} mt={1}>{p.done} finished in this project.</Text>}
                </Box>
              </Collapse>
            </Box>
          );
        })}
        {!people.length && <Text fontSize="13px" color={muted} px={4} py={6} textAlign="center">Nobody is on this project yet. Use Manage team to add people.</Text>}
      </Box>
    </VStack>
  );
}
