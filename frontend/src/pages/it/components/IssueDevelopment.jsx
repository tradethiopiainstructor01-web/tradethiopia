import React, { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Code,
  HStack,
  Icon,
  IconButton,
  Link,
  Spinner,
  Text,
  Tooltip,
  VStack,
  useClipboard,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiCheck, FiCopy, FiGitBranch, FiGitCommit, FiGitPullRequest } from 'react-icons/fi';
import { useItApi } from './ProjectCodePanel';
import { timeAgo } from '../utils/itIssue';

const PR_COLOR = { open: 'green', merged: 'purple', closed: 'red' };

const slug = (text = '') => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');

// Commits, pull requests and branches whose message / title / name mention the issue key.
export default function IssueDevelopment({ project, issueKey, title, issueType }) {
  const api = useItApi();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const muted = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const branchName = `${issueType === 'bug' ? 'fix' : 'feature'}/${issueKey}-${slug(title)}`;
  const { hasCopied, onCopy } = useClipboard(branchName);
  const hasRepo = Boolean(project?.repo?.fullName);

  useEffect(() => {
    if (!hasRepo || !issueKey) return undefined;
    let alive = true;
    setFailed(false);
    api('get', `/${project._id}/repo/overview`)
      .then((r) => { if (alive) setData(r.data); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [api, hasRepo, project?._id, issueKey]);

  const related = useMemo(() => {
    if (!data) return null;
    return {
      commits: data.commits.filter((c) => c.keys.includes(issueKey)),
      pulls: data.pulls.filter((p) => p.keys.includes(issueKey)),
      branches: data.branches.filter((b) => b.keys.includes(issueKey)),
    };
  }, [data, issueKey]);

  if (!hasRepo || !issueKey) return null;

  return (
    <Box>
      <HStack mb={2} justify="space-between">
        <Text fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" letterSpacing="0.06em">Development</Text>
        {related && (
          <HStack spacing={2} fontSize="11px" color={muted}>
            <HStack spacing={0.5}><Icon as={FiGitBranch} /><Text>{related.branches.length}</Text></HStack>
            <HStack spacing={0.5}><Icon as={FiGitCommit} /><Text>{related.commits.length}</Text></HStack>
            <HStack spacing={0.5}><Icon as={FiGitPullRequest} /><Text>{related.pulls.length}</Text></HStack>
          </HStack>
        )}
      </HStack>

      <HStack spacing={1} mb={2}>
        <Text fontSize="12px" color={muted}>Branch:</Text>
        <Code fontSize="11px" noOfLines={1} maxW="80%">{branchName}</Code>
        <Tooltip label={hasCopied ? 'Copied' : 'Copy branch name'}>
          <IconButton size="xs" variant="ghost" icon={hasCopied ? <FiCheck /> : <FiCopy />} aria-label="Copy branch name" onClick={onCopy} />
        </Tooltip>
      </HStack>

      {!related && !failed && <Spinner size="xs" />}
      {failed && <Text fontSize="12px" color={muted}>Couldn&apos;t reach GitHub right now.</Text>}
      {related && (
        <VStack align="stretch" spacing={0}>
          {related.pulls.map((p) => (
            <HStack key={`pr${p.number}`} px={2} py={1} borderRadius="md" _hover={{ bg: rowHover }} fontSize="12px">
              <Icon as={FiGitPullRequest} color={`${PR_COLOR[p.state] || 'gray'}.400`} />
              <Link href={p.url} isExternal flex="1" noOfLines={1}>#{p.number} {p.title}</Link>
              <Badge fontSize="9px" colorScheme={PR_COLOR[p.state] || 'gray'}>{p.state}</Badge>
            </HStack>
          ))}
          {related.commits.slice(0, 8).map((c) => (
            <HStack key={c.sha} px={2} py={1} borderRadius="md" _hover={{ bg: rowHover }} fontSize="12px">
              <Icon as={FiGitCommit} color={muted} />
              <Link href={c.url} isExternal flex="1" noOfLines={1}>{c.message.split('\n')[0]}</Link>
              <Text color={muted} fontSize="11px" flexShrink={0}>{c.member || c.login} · {timeAgo(c.date)}</Text>
            </HStack>
          ))}
          {related.commits.length > 8 && <Text fontSize="11px" color={muted} px={2}>+{related.commits.length - 8} more commits</Text>}
          {!related.commits.length && !related.pulls.length && (
            <Text fontSize="12px" color={muted}>No commits or pull requests mention {issueKey} yet.</Text>
          )}
        </VStack>
      )}
    </Box>
  );
}
