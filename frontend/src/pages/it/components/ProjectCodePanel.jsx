import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  InputGroup,
  InputLeftElement,
  Link,
  Select,
  SimpleGrid,
  Spinner,
  Switch,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  Tooltip,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import {
  FiExternalLink,
  FiGitBranch,
  FiGitCommit,
  FiGitPullRequest,
  FiGithub,
  FiLink,
  FiLock,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiTrash2,
  FiUserPlus,
  FiX,
} from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import { displayNameForUser, isActiveTeamMember } from '../utils/itProject';
import { timeAgo } from '../utils/itIssue';
import AutomationCard from './AutomationCard';
import UnlinkedWork from './UnlinkedWork';
import DailyCodeActivity from './DailyCodeActivity';

const API = () => import.meta.env.VITE_API_URL;
const BRAND = '#2d6a4f';
const PR_COLOR = { open: 'green', merged: 'purple', closed: 'red' };

export const useItApi = () => {
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  return useCallback(async (method, path, body) => {
    const { data } = await axios({
      method,
      url: `${API()}/api/it-projects${path}`,
      data: body,
      headers: { Authorization: `Bearer ${token}` },
    });
    return data;
  }, [token]);
};

const errMsg = (e) => e?.response?.data?.message || e.message || 'Request failed';

function MiniStat({ label, value, icon }) {
  const bg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Box bg={bg} borderRadius="lg" px={3} py={2}>
      <HStack spacing={1.5} color={muted}>
        <Icon as={icon} boxSize="12px" />
        <Text fontSize="11px" fontWeight="600">{label}</Text>
      </HStack>
      <Text fontSize="lg" fontWeight="800">{value}</Text>
    </Box>
  );
}

// Keys like TEP-12 become clickable chips that open the issue.
export function IssueKeyChips({ keys = [] }) {
  const ws = useITWorkspace();
  const byKey = useMemo(() => new Map((ws.tasks || []).filter((t) => t.issueKey).map((t) => [t.issueKey, t])), [ws.tasks]);
  if (!keys.length) return null;
  return (
    <HStack spacing={1} flexWrap="wrap">
      {keys.map((k) => {
        const task = byKey.get(k);
        return (
          <Badge
            key={k}
            fontSize="10px"
            colorScheme={task ? 'blue' : 'gray'}
            variant="subtle"
            cursor={task ? 'pointer' : 'default'}
            onClick={task ? () => ws.openIssue(task._id) : undefined}
            title={task ? task.title : 'Not found in this workspace'}
          >
            {k}
          </Badge>
        );
      })}
    </HStack>
  );
}

function GithubSetup({ status, onSaved }) {
  const api = useItApi();
  const toast = useToast();
  const [org, setOrg] = useState(status?.org || '');
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');

  const save = async () => {
    setSaving(true);
    try {
      const res = await api('put', '/github/settings', { org, token });
      toast({ status: res.warning ? 'warning' : 'success', title: `Connected to ${res.data.org} as ${res.data.login}`, description: res.warning, duration: 6000 });
      setToken('');
      onSaved();
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box border="1px dashed" borderColor={border} borderRadius="xl" p={4}>
      <HStack mb={2}><Icon as={FiGithub} /><Text fontWeight="800" fontSize="sm">Connect the company GitHub account</Text></HStack>
      <Text fontSize="12px" color={muted} mb={3}>
        Free: uses one token from an org admin. Create a fine-grained token on GitHub (Settings → Developer settings → Personal access tokens)
        with access to the organization and the permissions <b>Administration</b>, <b>Contents</b>, <b>Pull requests</b> and <b>Metadata</b>.
        The token is stored encrypted and is never shown again.
      </Text>
      <VStack align="stretch" spacing={2}>
        <Input size="sm" placeholder="Organization (leave empty to use the token's own account)" value={org} onChange={(e) => setOrg(e.target.value)} />
        <Input size="sm" type="password" placeholder="github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
        <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={saving} isDisabled={!token.trim()} onClick={save}>
          Verify and connect
        </Button>
      </VStack>
    </Box>
  );
}

function RepoPicker({ project, onLinked }) {
  const api = useItApi();
  const toast = useToast();
  const [mode, setMode] = useState('create');
  const [name, setName] = useState(() => (project.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
  const [isPrivate, setIsPrivate] = useState(true);
  const [repos, setRepos] = useState(null);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const border = useColorModeValue('gray.200', 'gray.700');

  useEffect(() => {
    if (mode !== 'link' || repos) return;
    api('get', '/github/repos').then((r) => setRepos(r.data)).catch((e) => { setRepos([]); toast({ status: 'error', title: errMsg(e) }); });
  }, [mode, repos, api, toast]);

  const submit = async () => {
    setBusy(true);
    try {
      const res = mode === 'create'
        ? await api('post', `/${project._id}/repo/create`, { name, private: isPrivate, description: project.description })
        : await api('put', `/${project._id}/repo`, { fullName: picked });
      toast({ status: 'success', title: mode === 'create' ? `Created ${res.data.fullName}` : `Linked ${res.data.fullName}` });
      onLinked(res.data);
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box border="1px solid" borderColor={border} borderRadius="xl" p={4}>
      <Text fontWeight="800" fontSize="sm" mb={3}>Repository for this project</Text>
      <HStack mb={3}>
        <Button size="xs" variant={mode === 'create' ? 'solid' : 'outline'} leftIcon={<FiPlus />} onClick={() => setMode('create')}>Create new</Button>
        <Button size="xs" variant={mode === 'link' ? 'solid' : 'outline'} leftIcon={<FiLink />} onClick={() => setMode('link')}>Link existing</Button>
      </HStack>
      {mode === 'create' ? (
        <VStack align="stretch" spacing={2}>
          <Input size="sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="repository-name" />
          <HStack fontSize="13px"><Switch size="sm" isChecked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} /><Text>Private repository</Text></HStack>
        </VStack>
      ) : (
        repos === null ? <Spinner size="sm" /> : (
          <Select size="sm" placeholder="Choose a repository" value={picked} onChange={(e) => setPicked(e.target.value)}>
            {repos.map((r) => <option key={r.fullName} value={r.fullName}>{r.fullName}{r.private ? ' (private)' : ''}</option>)}
          </Select>
        )
      )}
      <Button mt={3} size="sm" w="full" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={busy}
        isDisabled={mode === 'create' ? !name.trim() : !picked} onClick={submit}>
        {mode === 'create' ? 'Create repository' : 'Link repository'}
      </Button>
    </Box>
  );
}

function TeamAccounts({ canManage }) {
  const api = useItApi();
  const toast = useToast();
  const ws = useITWorkspace();
  const { currentUser } = useUserStore();
  const [identities, setIdentities] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState('');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const myName = displayNameForUser(currentUser || {});

  const load = useCallback(() => {
    api('get', '/github/identities').then((r) => setIdentities(r.data || [])).catch(() => {});
  }, [api]);
  useEffect(load, [load]);

  const members = useMemo(() => (ws.users || []).filter(isActiveTeamMember).map(displayNameForUser).filter(Boolean)
    .sort((a, b) => a.localeCompare(b)), [ws.users]);
  const loginOf = (name) => identities.find((i) => i.name === name);

  const save = async (name) => {
    setSaving(name);
    try {
      await api('put', '/github/identities', { name, login: drafts[name] ?? '' });
      setDrafts((d) => { const n = { ...d }; delete n[name]; return n; });
      load();
      toast({ status: 'success', title: 'GitHub account saved', duration: 2000 });
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    } finally {
      setSaving('');
    }
  };

  return (
    <VStack align="stretch" spacing={1.5}>
      <Text fontSize="12px" color={muted} mb={1}>
        Link each member to their GitHub username so commits and pull requests count toward them.
        {!canManage && ' You can set your own.'}
      </Text>
      {members.map((name) => {
        const identity = loginOf(name);
        const editable = canManage || name === myName;
        const draft = drafts[name];
        return (
          <HStack key={name} spacing={2}>
            <Avatar size="xs" name={name} src={identity?.avatarUrl || undefined} />
            <Text fontSize="13px" flex="1" noOfLines={1}>{name}</Text>
            {editable ? (
              <>
                <Input size="xs" w="150px" placeholder="github-username" value={draft ?? identity?.login ?? ''}
                  onChange={(e) => setDrafts((d) => ({ ...d, [name]: e.target.value }))}
                  onKeyDown={(e) => e.key === 'Enter' && draft !== undefined && save(name)} />
                <Button size="xs" isDisabled={draft === undefined} isLoading={saving === name} onClick={() => save(name)}>Save</Button>
              </>
            ) : (
              <Text fontSize="12px" color={identity ? undefined : muted}>{identity ? `@${identity.login}` : 'not linked'}</Text>
            )}
          </HStack>
        );
      })}
    </VStack>
  );
}

export default function ProjectCodePanel({ project }) {
  const api = useItApi();
  const toast = useToast();
  const ws = useITWorkspace();
  const [status, setStatus] = useState(null);
  const [repo, setRepo] = useState(project.repo?.fullName ? project.repo : null);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [commitFilter, setCommitFilter] = useState('');
  const [collab, setCollab] = useState({ login: '', permission: 'push' });
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');

  const canManage = Boolean(status?.canManage);

  const loadStatus = useCallback(() => {
    api('get', '/github/status').then((r) => setStatus(r.data)).catch((e) => setError(errMsg(e)));
  }, [api]);
  useEffect(loadStatus, [loadStatus]);
  useEffect(() => { setRepo(project.repo?.fullName ? project.repo : null); }, [project._id, project.repo?.fullName]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadOverview = useCallback(async (refresh = false) => {
    if (!repo?.fullName) return;
    setLoading(true);
    setError('');
    try {
      const r = await api('get', `/${project._id}/repo/overview${refresh ? '?refresh=1' : ''}`);
      setOverview(r.data);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [api, project._id, repo?.fullName]);
  useEffect(() => { if (status?.connected) loadOverview(); }, [status?.connected, loadOverview]);

  const onLinked = (linked) => {
    setRepo(linked);
    ws.fetchProjects?.();
  };

  const unlink = async () => {
    if (!window.confirm('Unlink this repository from the project? The repository itself is not deleted.')) return;
    try {
      await api('delete', `/${project._id}/repo`);
      setRepo(null);
      setOverview(null);
      ws.fetchProjects?.();
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const addCollaborator = async () => {
    try {
      const r = await api('post', `/${project._id}/repo/collaborators`, collab);
      toast({ status: 'success', title: r.data.invited ? `Invitation sent to @${r.data.login}` : `@${r.data.login} updated` });
      setCollab({ login: '', permission: 'push' });
      loadOverview(true);
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const removeCollaborator = async (login) => {
    if (!window.confirm(`Remove @${login} from the repository?`)) return;
    try {
      await api('delete', `/${project._id}/repo/collaborators/${encodeURIComponent(login)}`);
      loadOverview(true);
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const cancelInvite = async (id) => {
    try {
      await api('delete', `/${project._id}/repo/invitations/${id}`);
      loadOverview(true);
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const disconnect = async () => {
    if (!window.confirm('Disconnect GitHub for the whole IT workspace? The stored token is deleted.')) return;
    await api('delete', '/github/settings').catch(() => {});
    setOverview(null);
    loadStatus();
  };

  const commits = useMemo(() => {
    const q = commitFilter.trim().toLowerCase();
    const list = overview?.commits || [];
    if (!q) return list;
    return list.filter((c) => `${c.message} ${c.login} ${c.member} ${c.authorName} ${c.keys.join(' ')}`.toLowerCase().includes(q));
  }, [overview, commitFilter]);

  const stats = useMemo(() => {
    if (!overview) return null;
    const week = Date.now() - 7 * 86400000;
    return {
      commits7: overview.commits.filter((c) => new Date(c.date).getTime() >= week).length,
      commits90: overview.commits.length,
      openPrs: overview.pulls.filter((p) => p.state === 'open').length,
      branches: overview.branches.length,
      contributors: overview.members.filter((m) => m.commits90 > 0).length,
    };
  }, [overview]);

  if (!status) return <Flex justify="center" py={6}><Spinner size="sm" /></Flex>;

  if (!status.connected) {
    return canManage ? <GithubSetup status={status} onSaved={loadStatus} /> : (
      <Box textAlign="center" py={8} color={muted}>
        <Icon as={FiGithub} boxSize={8} mb={2} />
        <Text fontSize="sm">GitHub isn&apos;t connected yet. Ask the IT Manager to connect the company organization.</Text>
      </Box>
    );
  }

  if (!repo?.fullName) {
    return (
      <VStack align="stretch" spacing={4}>
        {canManage ? <RepoPicker project={project} onLinked={onLinked} /> : (
          <Text fontSize="sm" color={muted} textAlign="center" py={4}>No repository is linked to this project yet.</Text>
        )}
        <Box><Text fontWeight="800" fontSize="sm" mb={2}>Team GitHub accounts</Text><TeamAccounts canManage={canManage} /></Box>
      </VStack>
    );
  }

  return (
    <VStack align="stretch" spacing={4}>
      <Flex border="1px solid" borderColor={border} borderRadius="xl" p={3} align="center" gap={3}>
        <Icon as={FiGithub} boxSize={6} />
        <Box flex="1" minW={0}>
          <HStack spacing={1.5}>
            <Link href={repo.url || `https://github.com/${repo.fullName}`} isExternal fontWeight="800" fontSize="sm" noOfLines={1}>{repo.fullName}</Link>
            {(overview?.repo?.private ?? repo.private) && <Icon as={FiLock} boxSize="11px" color={muted} />}
          </HStack>
          <Text fontSize="11px" color={muted} noOfLines={1}>
            {overview?.repo?.language ? `${overview.repo.language} · ` : ''}
            default branch {overview?.repo?.defaultBranch || repo.defaultBranch || 'main'}
            {overview?.repo?.pushedAt ? ` · last push ${timeAgo(overview.repo.pushedAt)}` : ''}
          </Text>
        </Box>
        <Tooltip label="Refresh from GitHub"><IconButton size="xs" variant="ghost" icon={<FiRefreshCw />} aria-label="Refresh" isLoading={loading} onClick={() => loadOverview(true)} /></Tooltip>
        <IconButton as="a" href={repo.url || `https://github.com/${repo.fullName}`} target="_blank" rel="noreferrer" size="xs" variant="ghost" icon={<FiExternalLink />} aria-label="Open on GitHub" />
        {canManage && <Tooltip label="Unlink repository"><IconButton size="xs" variant="ghost" colorScheme="red" icon={<FiX />} aria-label="Unlink" onClick={unlink} /></Tooltip>}
      </Flex>

      <AutomationCard project={project} />
      <UnlinkedWork project={project} />

      {error && <Text fontSize="sm" color="red.400">{error}</Text>}
      {!overview && loading && <Flex justify="center" py={4}><Spinner size="sm" /></Flex>}

      {stats && (
        <SimpleGrid columns={{ base: 2, md: 4 }} spacing={2}>
          <MiniStat label="Commits (7 days)" value={stats.commits7} icon={FiGitCommit} />
          <MiniStat label="Commits (90 days)" value={stats.commits90} icon={FiGitCommit} />
          <MiniStat label="Open pull requests" value={stats.openPrs} icon={FiGitPullRequest} />
          <MiniStat label="Branches" value={stats.branches} icon={FiGitBranch} />
        </SimpleGrid>
      )}

      {overview && (
        <Tabs size="sm" variant="soft-rounded" colorScheme="green" isLazy>
          <TabList flexWrap="wrap" gap={1}>
            <Tab fontSize="12px">Who worked today</Tab>
            <Tab fontSize="12px">Team activity</Tab>
            <Tab fontSize="12px">Commits</Tab>
            <Tab fontSize="12px">Pull requests</Tab>
            <Tab fontSize="12px">Access</Tab>
            <Tab fontSize="12px">Accounts</Tab>
          </TabList>
          <TabPanels>
            <TabPanel px={0}>
              <DailyCodeActivity overview={overview} users={ws.users} members={project.members} />
            </TabPanel>
            <TabPanel px={0}>
              <VStack align="stretch" spacing={0}>
                <HStack fontSize="11px" color={muted} fontWeight="700" px={2} pb={1}>
                  <Text flex="1">Member</Text><Text w="56px" textAlign="right">30 days</Text><Text w="56px" textAlign="right">90 days</Text>
                  <Text w="56px" textAlign="right">PRs</Text><Text w="80px" textAlign="right">Last commit</Text>
                </HStack>
                {overview.members.map((m) => (
                  <HStack key={m.login || m.name} px={2} py={1.5} borderRadius="md" _hover={{ bg: rowHover }} fontSize="13px">
                    <HStack flex="1" minW={0}>
                      <Avatar size="xs" name={m.name || m.login} src={m.avatarUrl || undefined} />
                      <Box minW={0}>
                        <Text noOfLines={1} fontWeight="600">{m.name || m.login}</Text>
                        <Text fontSize="10px" color={m.name ? muted : 'orange.400'}>{m.name ? `@${m.login}` : 'not linked to a team member'}</Text>
                      </Box>
                    </HStack>
                    <Text w="56px" textAlign="right" fontWeight="700">{m.commits30}</Text>
                    <Text w="56px" textAlign="right">{m.commits90}</Text>
                    <Tooltip label={`${m.prsOpen} open · ${m.prsMerged} merged`}><Text w="56px" textAlign="right">{m.prsOpen + m.prsMerged}</Text></Tooltip>
                    <Text w="80px" textAlign="right" fontSize="11px" color={muted}>{m.lastCommitAt ? timeAgo(m.lastCommitAt) : '—'}</Text>
                  </HStack>
                ))}
                {!overview.members.length && <Text fontSize="sm" color={muted} py={3}>No activity in the last 90 days.</Text>}
              </VStack>
            </TabPanel>

            <TabPanel px={0}>
              <InputGroup size="sm" mb={2}>
                <InputLeftElement><Icon as={FiSearch} color={muted} /></InputLeftElement>
                <Input placeholder="Filter by message, person or issue key" value={commitFilter} onChange={(e) => setCommitFilter(e.target.value)} />
              </InputGroup>
              <VStack align="stretch" spacing={0} maxH="420px" overflowY="auto">
                {commits.slice(0, 150).map((c) => (
                  <HStack key={c.sha} align="flex-start" px={2} py={1.5} borderRadius="md" _hover={{ bg: rowHover }}>
                    <Avatar size="xs" name={c.member || c.login || c.authorName} src={c.avatarUrl || undefined} mt={0.5} />
                    <Box flex="1" minW={0}>
                      <Text fontSize="13px" noOfLines={2}>{c.message.split('\n')[0]}</Text>
                      <HStack spacing={2} mt={0.5} flexWrap="wrap">
                        <Text fontSize="11px" color={muted}>{c.member || c.login || c.authorName} · {timeAgo(c.date)}</Text>
                        <IssueKeyChips keys={c.keys} />
                      </HStack>
                    </Box>
                    <Link href={c.url} isExternal fontFamily="mono" fontSize="11px" color={muted}>{c.sha.slice(0, 7)}</Link>
                  </HStack>
                ))}
                {!commits.length && <Text fontSize="sm" color={muted} py={3}>No commits found.</Text>}
              </VStack>
              <Text fontSize="11px" color={muted} mt={2}>Tip: put the issue key (e.g. {project.key || 'KEY'}-12) in commit messages or branch names to link them to issues.</Text>
            </TabPanel>

            <TabPanel px={0}>
              <VStack align="stretch" spacing={0} maxH="420px" overflowY="auto">
                {overview.pulls.map((p) => (
                  <HStack key={p.number} align="flex-start" px={2} py={1.5} borderRadius="md" _hover={{ bg: rowHover }}>
                    <Icon as={FiGitPullRequest} mt={1} color={`${PR_COLOR[p.state] || 'gray'}.400`} />
                    <Box flex="1" minW={0}>
                      <Link href={p.url} isExternal fontSize="13px" fontWeight="600" noOfLines={1}>#{p.number} {p.title}</Link>
                      <HStack spacing={2} mt={0.5} flexWrap="wrap">
                        <Badge fontSize="9px" colorScheme={PR_COLOR[p.state] || 'gray'}>{p.draft && p.state === 'open' ? 'draft' : p.state}</Badge>
                        <Text fontSize="11px" color={muted}>{p.member || p.login} · {p.branch} · {timeAgo(p.updatedAt)}</Text>
                        <IssueKeyChips keys={p.keys} />
                      </HStack>
                    </Box>
                  </HStack>
                ))}
                {!overview.pulls.length && <Text fontSize="sm" color={muted} py={3}>No pull requests yet.</Text>}
              </VStack>
            </TabPanel>

            <TabPanel px={0}>
              {overview.collaborators === null ? (
                <Text fontSize="sm" color={muted}>The token can&apos;t list collaborators (needs Administration permission).</Text>
              ) : (
                <VStack align="stretch" spacing={1}>
                  {overview.collaborators.map((u) => (
                    <HStack key={u.login} px={2} py={1} borderRadius="md" _hover={{ bg: rowHover }}>
                      <Avatar size="xs" src={u.avatarUrl} name={u.login} />
                      <Text fontSize="13px" flex="1">@{u.login}</Text>
                      <Badge fontSize="9px">{u.permission}</Badge>
                      {canManage && <IconButton size="xs" variant="ghost" colorScheme="red" icon={<FiTrash2 />} aria-label="Remove collaborator" onClick={() => removeCollaborator(u.login)} />}
                    </HStack>
                  ))}
                  {overview.invitations.map((i) => (
                    <HStack key={i.id} px={2} py={1}>
                      <Avatar size="xs" name={i.login} />
                      <Text fontSize="13px" flex="1">@{i.login} <Text as="span" fontSize="11px" color={muted}>invited {timeAgo(i.createdAt)}</Text></Text>
                      <Badge fontSize="9px" colorScheme="orange">pending</Badge>
                      {canManage && <IconButton size="xs" variant="ghost" icon={<FiX />} aria-label="Cancel invitation" onClick={() => cancelInvite(i.id)} />}
                    </HStack>
                  ))}
                </VStack>
              )}
              {canManage && (
                <HStack mt={3}>
                  <Input size="sm" placeholder="github-username" value={collab.login} onChange={(e) => setCollab((c) => ({ ...c, login: e.target.value }))} />
                  <Select size="sm" w="130px" value={collab.permission} onChange={(e) => setCollab((c) => ({ ...c, permission: e.target.value }))}>
                    <option value="pull">Read</option>
                    <option value="triage">Triage</option>
                    <option value="push">Write</option>
                    <option value="maintain">Maintain</option>
                    <option value="admin">Admin</option>
                  </Select>
                  <Button size="sm" leftIcon={<FiUserPlus />} isDisabled={!collab.login.trim()} onClick={addCollaborator}>Add</Button>
                </HStack>
              )}
            </TabPanel>

            <TabPanel px={0}>
              <TeamAccounts canManage={canManage} />
            </TabPanel>
          </TabPanels>
        </Tabs>
      )}

      {canManage && (
        <Text fontSize="11px" color={muted}>
          Connected to <b>{status.org}</b>{status.login ? ` as @${status.login}` : ''}.{' '}
          <Link color="red.400" onClick={disconnect}>Disconnect</Link>
        </Text>
      )}
    </VStack>
  );
}
