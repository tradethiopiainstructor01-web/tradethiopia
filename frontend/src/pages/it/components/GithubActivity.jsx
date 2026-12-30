import React, { useEffect, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  Input,
  InputGroup,
  InputLeftAddon,
  Link,
  SimpleGrid,
  Text,
  Tooltip,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiGitCommit, FiGithub } from 'react-icons/fi';
import { useGithubTeam } from '../utils/useGithubTeam';
import { timeAgo } from '../utils/itIssue';

const DAY_MS = 86400000;
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

// Last 30 days of commits as small bars (UTC days, as GitHub reports them).
function CommitBars({ days = {}, height = 26 }) {
  const empty = useColorModeValue('gray.100', 'whiteAlpha.100');
  const today = Date.now();
  const cells = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(today - (29 - i) * DAY_MS);
    return { key: dayKey(d), label: d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }), n: days[dayKey(d)] || 0 };
  });
  const max = Math.max(1, ...cells.map((c) => c.n));
  return (
    <Flex align="flex-end" gap="2px" h={`${height}px`}>
      {cells.map((c) => (
        <Tooltip key={c.key} label={`${c.label}: ${c.n} commit${c.n === 1 ? '' : 's'}`} hasArrow openDelay={150}>
          <Box flex="1" minW="3px" borderRadius="2px" bg={c.n ? 'green.400' : empty} h={c.n ? `${Math.max(18, (c.n / max) * 100)}%` : '3px'} />
        </Tooltip>
      ))}
    </Flex>
  );
}

// One line for a scorecard: code activity in the last 30 days, or a hint to link GitHub.
export function GithubStrip({ user }) {
  const { connected, statsFor } = useGithubTeam();
  const muted = useColorModeValue('gray.500', 'gray.400');
  if (!connected) return null;
  const s = statsFor(user);
  if (!s) {
    return (
      <HStack spacing={1.5} mt={2} fontSize="10px" color="orange.400">
        <Icon as={FiGithub} /><Text>GitHub not linked</Text>
      </HStack>
    );
  }
  return (
    <Box mt={2}>
      <HStack justify="space-between" fontSize="10px" color={muted} mb={1}>
        <HStack spacing={1}><Icon as={FiGithub} /><Text>@{s.login}</Text></HStack>
        <Text>
          <Text as="span" fontWeight="800">{s.commits}</Text> commits · {s.activeDays}d active · {s.prsMerged} PR merged
        </Text>
      </HStack>
      <CommitBars days={s.days} height={18} />
    </Box>
  );
}

// Full block for a profile: link/edit the GitHub username, and real code activity.
export default function GithubActivity({ user, canEdit = false, compact = false }) {
  const toast = useToast();
  const { data, connected, statsFor, saveLogin } = useGithubTeam();
  const s = statsFor(user);
  const [draft, setDraft] = useState(s?.login || '');
  const [saving, setSaving] = useState(false);
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');

  useEffect(() => { setDraft(s?.login || ''); }, [s?.login]);

  if (!user?._id) return null;
  const changed = draft.trim().replace(/^@/, '') !== (s?.login || '');

  const save = async () => {
    setSaving(true);
    try {
      const res = await saveLogin(user, draft.trim());
      toast({ status: 'success', title: res ? `Linked to @${res.login}` : 'GitHub account removed', duration: 2000 });
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    } finally {
      setSaving(false);
    }
  };

  const editor = canEdit ? (
    <HStack spacing={2}>
      <InputGroup size="xs">
        <InputLeftAddon borderRadius="6px 0 0 6px"><Icon as={FiGithub} /></InputLeftAddon>
        <Input
          borderRadius="0 6px 6px 0"
          placeholder="GitHub username"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && changed) save(); }}
        />
      </InputGroup>
      {changed && <Button size="xs" colorScheme="green" isLoading={saving} onClick={save} flexShrink={0}>Save</Button>}
    </HStack>
  ) : (
    <HStack spacing={1.5} fontSize="12px" color={s ? undefined : 'orange.400'}>
      <Icon as={FiGithub} />
      {s ? <Link href={`https://github.com/${s.login}`} isExternal fontWeight="600">@{s.login}</Link> : <Text>GitHub not linked</Text>}
    </HStack>
  );

  if (compact) return editor;

  return (
    <Box border="1px solid" borderColor={border} borderRadius="xl" p={3}>
      <Flex justify="space-between" align="center" mb={2} gap={2} flexWrap="wrap">
        <HStack spacing={2}>
          {s?.avatarUrl ? <Avatar size="xs" src={s.avatarUrl} name={s.login} /> : <Icon as={FiGithub} />}
          <Text fontWeight="800" fontSize="sm">Code activity</Text>
          <Badge fontSize="9px" colorScheme="gray">last {data?.days || 30} days</Badge>
        </HStack>
        <Box minW={{ base: '100%', sm: '220px' }}>{editor}</Box>
      </Flex>

      {!connected && <Text fontSize="12px" color={muted}>GitHub isn&apos;t connected yet. The IT Manager connects it from a project&apos;s Code tab.</Text>}
      {connected && !s && (
        <Text fontSize="12px" color={muted}>
          Link the GitHub username to count commits and pull requests from every linked repository{canEdit ? '' : ' (the IT Manager or Team Leader can do it)'}.
        </Text>
      )}
      {connected && s && !(s.projects || []).length && (
        <Text fontSize="12px" color={muted}>
          Not on any project with a linked repository yet. Only work in the repositories of their projects is counted.
        </Text>
      )}
      {connected && s && (s.projects || []).length > 0 && (
        <VStack align="stretch" spacing={2}>
          <SimpleGrid columns={4} spacing={2}>
            {[
              ['Commits', s.commits],
              ['Active days', s.activeDays],
              ['PRs opened', s.prsOpened],
              ['PRs merged', s.prsMerged],
            ].map(([label, value]) => (
              <Box key={label}>
                <Text fontSize="lg" fontWeight="800" lineHeight="1.1">{value}</Text>
                <Text fontSize="10px" color={muted}>{label}</Text>
              </Box>
            ))}
          </SimpleGrid>
          <CommitBars days={s.days} />
          <HStack justify="space-between" fontSize="11px" color={muted} flexWrap="wrap">
            <HStack spacing={1}><Icon as={FiGitCommit} /><Text>{s.lastCommitAt ? `Last commit ${timeAgo(s.lastCommitAt)}` : 'No commits in 30 days'}</Text></HStack>
          </HStack>
          <VStack align="stretch" spacing={0.5} pt={1}>
            {s.projects.map((p) => (
              <HStack key={p.project} fontSize="12px" justify="space-between">
                <Text noOfLines={1}>{p.project} <Text as="span" color={muted}>· {p.repo.split('/').pop()}</Text></Text>
                <Text color={muted} flexShrink={0}>{p.commits} commits{p.prsMerged ? ` · ${p.prsMerged} PR merged` : ''}</Text>
              </HStack>
            ))}
          </VStack>
          <Text fontSize="10px" color={muted}>Counted only in the repositories of their projects{data?.owner ? ` on the ${data.owner} GitHub account` : ''}.</Text>
        </VStack>
      )}
    </Box>
  );
}
