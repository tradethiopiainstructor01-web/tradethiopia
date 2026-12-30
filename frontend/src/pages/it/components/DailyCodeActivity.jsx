import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  HStack,
  Icon,
  Link,
  SimpleGrid,
  Text,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiCheckCircle, FiChevronDown, FiChevronUp, FiGitBranch, FiMinusCircle } from 'react-icons/fi';
import { displayNameForUser, isActiveTeamMember } from '../utils/itProject';
import { timeAgo } from '../utils/itIssue';
import { IssueKeyChips } from './ProjectCodePanel';

const DAY_MS = 86400000;
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const clock = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const dayLabel = (d, i) => {
  if (i === 0) return 'Today';
  if (i === 1) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric' });
};

// One person's work on the chosen day: commits (all branches) and pull requests.
function WorkedRow({ person, muted, rowHover }) {
  const [open, setOpen] = useState(false);
  const { commits, opened, merged } = person;
  const branches = [...new Set(commits.flatMap((c) => c.branches || []))];
  const times = commits.map((c) => new Date(c.date).getTime());
  return (
    <Box px={2} py={2} borderRadius="md" _hover={{ bg: rowHover }}>
      <HStack spacing={2} align="flex-start">
        <Avatar size="xs" name={person.name || person.login} src={person.avatarUrl || undefined} mt={0.5} />
        <Box flex="1" minW={0}>
          <HStack spacing={2} flexWrap="wrap">
            <Text fontSize="13px" fontWeight="700">{person.name || person.login}</Text>
            {!person.name && <Badge fontSize="9px" colorScheme="orange">not linked</Badge>}
            <Text fontSize="11px" color={muted}>
              {commits.length} commit{commits.length === 1 ? '' : 's'}
              {opened.length ? ` · ${opened.length} PR opened` : ''}
              {merged.length ? ` · ${merged.length} PR merged` : ''}
              {times.length ? ` · ${clock(Math.min(...times))}${times.length > 1 ? `–${clock(Math.max(...times))}` : ''}` : ''}
            </Text>
          </HStack>
          {branches.length > 0 && (
            <HStack spacing={1} mt={0.5} flexWrap="wrap">
              <Icon as={FiGitBranch} boxSize="10px" color={muted} />
              <Text fontSize="11px" color={muted} noOfLines={1}>{branches.slice(0, 4).join(', ')}{branches.length > 4 ? ` +${branches.length - 4}` : ''}</Text>
            </HStack>
          )}
          {/* First lines of their latest commits: what they did */}
          <VStack align="stretch" spacing={0.5} mt={1}>
            {(open ? commits : commits.slice(0, 3)).map((c) => (
              <HStack key={c.sha} spacing={2} fontSize="12px" align="flex-start">
                <Link href={c.url} isExternal fontFamily="mono" fontSize="11px" color={muted} flexShrink={0}>{c.sha.slice(0, 7)}</Link>
                <Text flex="1" noOfLines={open ? 3 : 1}>{c.message.split('\n')[0]}</Text>
                <IssueKeyChips keys={c.keys} />
              </HStack>
            ))}
            {[...opened, ...merged].filter((p, i, a) => a.findIndex((x) => x.number === p.number) === i).map((p) => (
              <HStack key={`pr${p.number}`} spacing={2} fontSize="12px">
                <Badge fontSize="9px" colorScheme={p.state === 'merged' ? 'purple' : 'green'} flexShrink={0}>PR #{p.number}</Badge>
                <Link href={p.url} isExternal flex="1" noOfLines={1}>{p.title}</Link>
              </HStack>
            ))}
          </VStack>
          {commits.length > 3 && (
            <Button size="xs" variant="link" mt={1} rightIcon={open ? <FiChevronUp /> : <FiChevronDown />} onClick={() => setOpen((v) => !v)}>
              {open ? 'Show less' : `All ${commits.length} commits`}
            </Button>
          )}
        </Box>
      </HStack>
    </Box>
  );
}

// "Who worked today": per-day view of commits on every branch and pull requests,
// plus the team members with no commits that day.
export default function DailyCodeActivity({ overview, users = [], members = [], accessLogins = null }) {
  const [dayIndex, setDayIndex] = useState(0);
  const muted = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const border = useColorModeValue('gray.200', 'gray.700');
  const quietBg = useColorModeValue('orange.50', 'whiteAlpha.50');

  const days = useMemo(() => {
    const today = startOfDay(new Date());
    return Array.from({ length: 7 }, (_, i) => new Date(today.getTime() - i * DAY_MS));
  }, []);

  const view = useMemo(() => {
    const from = days[dayIndex].getTime();
    const to = from + DAY_MS;
    const inDay = (d) => { const t = d ? new Date(d).getTime() : NaN; return t >= from && t < to; };

    // Roster: team members who have access to this repository (as in the Access tab).
    // If GitHub can't list collaborators, fall back to the project team, then to everyone.
    const norm = (v) => String(v || '').trim().toLowerCase();
    const linked = (overview.members || []).filter((m) => m.name);
    const loginToName = new Map(linked.map((m) => [m.login.toLowerCase(), m.name.trim()]));
    const loginOfName = new Map(linked.map((m) => [norm(m.name), m.login.toLowerCase()]));
    const access = accessLogins ? new Set(accessLogins.map((l) => l.toLowerCase())) : null;
    const memberIds = new Set((members || []).map((m) => String(m.user)).filter(Boolean));
    const roster = users
      .filter(isActiveTeamMember)
      .filter((u) => {
        if (access) return access.has(loginOfName.get(norm(displayNameForUser(u))) || '');
        return !memberIds.size || memberIds.has(String(u._id));
      })
      .map((u) => displayNameForUser(u).trim())
      .filter(Boolean);
    const rosterSet = new Set(roster.map((n) => n.toLowerCase()));
    // A linked account whose person is not on the roster (not on this project's team,
    // or not visible to this viewer) is left out: only the team's work counts here.
    const hidden = (login) => {
      const name = loginToName.get((login || '').toLowerCase());
      return Boolean(name) && !rosterSet.has(name.toLowerCase());
    };

    const people = new Map();
    const person = (login, fallbackName, avatarUrl) => {
      const key = (login || fallbackName || 'unknown').toLowerCase();
      if (!people.has(key)) {
        people.set(key, { login: login || fallbackName || '', name: loginToName.get((login || '').toLowerCase()) || '', avatarUrl: '', commits: [], opened: [], merged: [] });
      }
      const p = people.get(key);
      p.avatarUrl = p.avatarUrl || avatarUrl || '';
      return p;
    };

    const source = overview.recentCommits?.length ? overview.recentCommits : overview.commits || [];
    source.filter((c) => inDay(c.date) && !hidden(c.login)).forEach((c) => person(c.login, c.authorName, c.avatarUrl).commits.push(c));
    (overview.pulls || []).filter((p) => !hidden(p.login)).forEach((p) => {
      if (inDay(p.createdAt)) person(p.login, '', p.avatarUrl).opened.push(p);
      if (p.mergedAt && inDay(p.mergedAt)) person(p.login, '', p.avatarUrl).merged.push(p);
    });

    const worked = [...people.values()].sort((a, b) => b.commits.length - a.commits.length || b.merged.length - a.merged.length);
    const workedNames = new Set(worked.map((w) => (w.name || '').toLowerCase()).filter(Boolean));
    const lastBy = new Map((overview.members || []).map((m) => [norm(m.name), m]));

    const quiet = roster
      .filter((n) => !workedNames.has(n.toLowerCase()))
      .map((n) => {
        const m = lastBy.get(n.toLowerCase());
        return { name: n, login: m?.login || '', avatarUrl: m?.avatarUrl || '', lastCommitAt: m?.lastCommitAt || null, linked: Boolean(m?.login) };
      })
      .sort((a, b) => Number(b.linked) - Number(a.linked) || a.name.localeCompare(b.name));

    const onTeamWorked = worked.filter((w) => w.name && rosterSet.has(w.name.toLowerCase())).length;
    return {
      worked,
      quiet,
      commits: worked.reduce((s, w) => s + w.commits.length, 0),
      merged: worked.reduce((s, w) => s + w.merged.length, 0),
      rosterSize: roster.length,
      onTeamWorked,
    };
  }, [overview, users, members, accessLogins, days, dayIndex]);

  const unlinkedCount = view.quiet.filter((q) => !q.linked).length;

  return (
    <VStack align="stretch" spacing={3}>
      <HStack spacing={1} flexWrap="wrap">
        {days.map((d, i) => (
          <Button key={d.toISOString()} size="xs" borderRadius="full" variant={i === dayIndex ? 'solid' : 'outline'} colorScheme={i === dayIndex ? 'green' : 'gray'} onClick={() => setDayIndex(i)}>
            {dayLabel(d, i)}
          </Button>
        ))}
      </HStack>

      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={2}>
        {[
          ['Worked', `${view.onTeamWorked} / ${view.rosterSize}`],
          ['No commits', view.quiet.length],
          ['Commits', view.commits],
          ['PRs merged', view.merged],
        ].map(([label, value]) => (
          <Box key={label} border="1px solid" borderColor={border} borderRadius="lg" px={3} py={2}>
            <Text fontSize="11px" color={muted}>{label}</Text>
            <Text fontSize="lg" fontWeight="800">{value}</Text>
          </Box>
        ))}
      </SimpleGrid>

      <Box>
        <HStack mb={1}><Icon as={FiCheckCircle} color="green.400" /><Text fontWeight="800" fontSize="sm">Committed {dayIndex === 0 ? 'today' : dayLabel(days[dayIndex], dayIndex).toLowerCase()}</Text></HStack>
        <VStack align="stretch" spacing={0}>
          {view.worked.map((p) => <WorkedRow key={p.login || p.name} person={p} muted={muted} rowHover={rowHover} />)}
          {!view.worked.length && <Text fontSize="sm" color={muted} px={2} py={2}>Nobody pushed code to this repository on this day.</Text>}
        </VStack>
      </Box>

      <Box>
        <HStack mb={1}><Icon as={FiMinusCircle} color="orange.400" /><Text fontWeight="800" fontSize="sm">No commits</Text></HStack>
        <VStack align="stretch" spacing={0} bg={quietBg} borderRadius="md" py={1}>
          {view.quiet.map((q) => (
            <HStack key={q.name} px={2} py={1} spacing={2} fontSize="13px">
              <Avatar size="xs" name={q.name} src={q.avatarUrl || undefined} />
              <Text flex="1" noOfLines={1}>{q.name}</Text>
              <Text fontSize="11px" color={muted}>
                {q.linked ? (q.lastCommitAt ? `last commit ${timeAgo(q.lastCommitAt)}` : 'no commits in 90 days') : 'GitHub account not linked'}
              </Text>
            </HStack>
          ))}
          {!view.quiet.length && <Text fontSize="sm" color={muted} px={2}>{view.rosterSize ? 'Everyone with access committed.' : 'Nobody from the team has access to this repository yet. Add people with Manage team or in the Access tab.'}</Text>}
        </VStack>
        {unlinkedCount > 0 && (
          <Text fontSize="11px" color={muted} mt={1}>
            {unlinkedCount} member{unlinkedCount === 1 ? ' has' : 's have'} no GitHub username on their profile, so their commits can&apos;t be counted.
          </Text>
        )}
      </Box>
      <Text fontSize="11px" color={muted}>Counts commits on every branch of this repository (last 7 days), not only merged work.</Text>
    </VStack>
  );
}
