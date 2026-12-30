import React, { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  HStack,
  Icon,
  Input,
  InputGroup,
  InputLeftAddon,
  Link,
  Spinner,
  Text,
  Tooltip,
  VStack,
  useClipboard,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiCheck, FiCopy, FiGitBranch, FiGitCommit, FiGitPullRequest, FiPlay, FiTerminal } from 'react-icons/fi';
import { useItApi } from './ProjectCodePanel';
import { timeAgo } from '../utils/itIssue';

const PR_COLOR = { open: 'green', merged: 'purple', merged_other: 'blue', closed: 'red' };
const PR_LABEL = { open: 'open', merged: 'merged', merged_other: 'merged (not main)', closed: 'closed' };

const slug = (text = '') => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');
// Anything the developer types becomes a valid git branch name.
const cleanSuffix = (text = '') => text.replace(/\s+/g, '-').replace(/[^A-Za-z0-9._/-]/g, '').replace(/^[-/.]+/, '').slice(0, 60);

// "Start work" (branch name with the key built in) + every commit / PR linked to the issue.
export default function IssueDevelopment({ project, issueKey, title, devLinks = [] }) {
  const api = useItApi();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [suffix, setSuffix] = useState(slug(title || ''));
  const muted = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const boxBg = useColorModeValue('green.50', 'whiteAlpha.50');
  const hasRepo = Boolean(project?.repo?.fullName);
  const mainBranch = project?.repo?.defaultBranch || 'main';

  const branchName = `${issueKey}-${cleanSuffix(suffix)}`.replace(/-$/, '');
  const copyName = useClipboard(branchName);
  const copyCmd = useClipboard(`git checkout -b ${branchName}`);

  useEffect(() => { setSuffix(slug(title || '')); }, [title]);

  useEffect(() => {
    if (!hasRepo || !issueKey) return undefined;
    let alive = true;
    setFailed(false);
    api('get', `/${project._id}/repo/overview`)
      .then((r) => { if (alive) setData(r.data); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [api, hasRepo, project?._id, issueKey]);

  // Saved links (every branch, kept even after GitHub forgets) merged with live data.
  const related = useMemo(() => {
    const pulls = new Map();
    const commits = new Map();
    (devLinks || []).forEach((l) => {
      if (l.kind === 'pr') pulls.set(String(l.ref), { number: l.ref, title: l.title, url: l.url, state: l.state, login: l.actor, at: l.at, branch: l.branch });
      else commits.set(l.ref, { sha: l.ref, message: l.title, url: l.url, login: l.actor, date: l.at, branch: l.branch });
    });
    (data?.pulls || []).filter((p) => p.keys.includes(issueKey)).forEach((p) => {
      const saved = pulls.get(String(p.number));
      // GitHub's own state wins, except we keep "merged (not main)" from the saved link.
      pulls.set(String(p.number), { ...saved, number: p.number, title: p.title, url: p.url, state: saved?.state === 'merged_other' ? 'merged_other' : p.state, login: p.member || p.login, at: p.updatedAt, branch: p.branch });
    });
    (data?.commits || []).filter((c) => c.keys.includes(issueKey)).forEach((c) => {
      commits.set(c.sha, { sha: c.sha, message: c.message, url: c.url, login: c.member || c.login, date: c.date });
    });
    const branches = (data?.branches || []).filter((b) => b.keys.includes(issueKey));
    return {
      pulls: [...pulls.values()].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0)),
      commits: [...commits.values()].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)),
      branches,
    };
  }, [devLinks, data, issueKey]);

  if (!issueKey) return null;
  const nothingYet = !related.commits.length && !related.pulls.length && !related.branches.length;

  return (
    <Box>
      <HStack mb={2} justify="space-between">
        <Text fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" letterSpacing="0.06em">Development</Text>
        <HStack spacing={2} fontSize="11px" color={muted}>
          <HStack spacing={0.5}><Icon as={FiGitBranch} /><Text>{related.branches.length}</Text></HStack>
          <HStack spacing={0.5}><Icon as={FiGitCommit} /><Text>{related.commits.length}</Text></HStack>
          <HStack spacing={0.5}><Icon as={FiGitPullRequest} /><Text>{related.pulls.length}</Text></HStack>
        </HStack>
      </HStack>

      {/* Start work: the key is fixed, the rest of the branch name is free. */}
      <Box bg={boxBg} borderRadius="lg" p={2.5} mb={2}>
        <HStack spacing={1.5} mb={1.5}>
          <Icon as={FiPlay} color="green.500" boxSize="12px" />
          <Text fontSize="12px" fontWeight="700">Start work</Text>
          <Text fontSize="11px" color={muted}>name your branch, the key stays at the front</Text>
        </HStack>
        <InputGroup size="sm">
          <InputLeftAddon fontFamily="mono" fontSize="12px" fontWeight="700" px={2}>{issueKey}-</InputLeftAddon>
          <Input fontFamily="mono" fontSize="12px" value={suffix} placeholder="what-you-are-doing" onChange={(e) => setSuffix(cleanSuffix(e.target.value))} />
        </InputGroup>
        <HStack spacing={2} mt={1.5} flexWrap="wrap">
          <Button size="xs" variant="outline" leftIcon={copyName.hasCopied ? <FiCheck /> : <FiCopy />} onClick={copyName.onCopy}>
            {copyName.hasCopied ? 'Copied' : 'Copy branch name'}
          </Button>
          <Tooltip label={`git checkout -b ${branchName}`}>
            <Button size="xs" colorScheme="green" leftIcon={copyCmd.hasCopied ? <FiCheck /> : <FiTerminal />} onClick={copyCmd.onCopy}>
              {copyCmd.hasCopied ? 'Copied' : 'Copy git command'}
            </Button>
          </Tooltip>
        </HStack>
        <Text fontSize="10px" color={muted} mt={1.5}>
          {hasRepo
            ? `Use this branch and the status changes by itself: push it → In progress, open a pull request → In review, merge into ${mainBranch} → Done.`
            : 'Link a GitHub repository to this project so the task moves by itself.'}
        </Text>
      </Box>

      {hasRepo && !data && !failed && !(devLinks || []).length && <Spinner size="xs" />}
      {failed && <Text fontSize="12px" color={muted}>Couldn&apos;t reach GitHub right now.</Text>}
      <VStack align="stretch" spacing={0}>
        {related.pulls.map((p) => (
          <HStack key={`pr${p.number}`} px={2} py={1} borderRadius="md" _hover={{ bg: rowHover }} fontSize="12px">
            <Icon as={FiGitPullRequest} color={`${PR_COLOR[p.state] || 'gray'}.400`} />
            <Link href={p.url} isExternal flex="1" noOfLines={1}>#{p.number} {p.title}</Link>
            {p.login && <Text color={muted} fontSize="11px" flexShrink={0}>{p.login}</Text>}
            <Badge fontSize="9px" colorScheme={PR_COLOR[p.state] || 'gray'}>{PR_LABEL[p.state] || p.state}</Badge>
          </HStack>
        ))}
        {related.branches.map((b) => (
          <HStack key={`b${b.name}`} px={2} py={1} fontSize="12px">
            <Icon as={FiGitBranch} color={muted} />
            <Text flex="1" fontFamily="mono" fontSize="11px" noOfLines={1}>{b.name}</Text>
          </HStack>
        ))}
        {related.commits.slice(0, 10).map((c) => (
          <HStack key={c.sha} px={2} py={1} borderRadius="md" _hover={{ bg: rowHover }} fontSize="12px">
            <Icon as={FiGitCommit} color={muted} />
            <Link href={c.url} isExternal flex="1" noOfLines={1}>{String(c.message || '').split('\n')[0]}</Link>
            <Text color={muted} fontSize="11px" flexShrink={0}>{c.login}{c.date ? ` · ${timeAgo(c.date)}` : ''}</Text>
          </HStack>
        ))}
        {related.commits.length > 10 && <Text fontSize="11px" color={muted} px={2}>+{related.commits.length - 10} more commits</Text>}
        {hasRepo && nothingYet && (data || failed) && (
          <Text fontSize="12px" color={muted} px={2}>Nothing on GitHub mentions {issueKey} yet.</Text>
        )}
      </VStack>
    </Box>
  );
}
