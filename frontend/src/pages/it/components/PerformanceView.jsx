import React, { Fragment, useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  ButtonGroup,
  Collapse,
  Flex,
  Heading,
  HStack,
  Icon,
  SimpleGrid,
  Table,
  TableContainer,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tooltip,
  Tr,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import {
  FiAward,
  FiChevronDown,
  FiChevronRight,
  FiClock,
  FiHelpCircle,
  FiStar,
  FiTarget,
  FiZap,
} from 'react-icons/fi';
import { useITWorkspace } from '../ITWorkspaceContext';
import { displayNameForUser, isActiveTeamMember } from '../utils/itProject';
import { getUserAliases } from '../utils/itTeamMetrics';
import { getIssueKey } from '../utils/itIssue';
import { PERIODS } from '../utils/itCategories';
import {
  KUDOS_KINDS,
  MIN_SAMPLE,
  buildPerformance,
  describeFinished,
  formatDuration,
} from '../utils/itPerformance';

const BRAND = '#2d6a4f';
const HIGHLIGHT_ICON = { fast: FiZap, ontime: FiTarget, quality: FiStar, creative: FiAward };
const fmtPct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v)}%`);

function Card({ children, ...rest }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  return <Box bg={bg} border="1px solid" borderColor={border} borderRadius="2xl" p={4} boxShadow="xs" {...rest}>{children}</Box>;
}

function Stat({ label, value, sub }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Card py={3}>
      <Text fontSize="11px" color={muted} fontWeight="600">{label}</Text>
      <Text fontSize="2xl" fontWeight="800" lineHeight="1.2">{value}</Text>
      {sub && <Text fontSize="11px" color={muted}>{sub}</Text>}
    </Card>
  );
}

const speedLabel = (s) => {
  if (s === null || s === undefined) return '—';
  const v = Math.round(s * 10) / 10;
  if (v >= 1.1) return `${v}× faster`;
  if (v <= 0.9) return `${v}× (slower)`;
  return 'team pace';
};

const COLUMNS = [
  { key: 'finished', label: 'Finished', numeric: true },
  { key: 'medianCycle', label: 'Time to finish', numeric: true, asc: true, tip: 'Median time from starting work to done' },
  { key: 'speedIndex', label: 'Speed', numeric: true, tip: 'Compared with the team’s usual time for the same kind of item' },
  { key: 'onTimePct', label: 'On time', numeric: true, tip: 'Submitted by the due date (items with a due date only). Waiting for approval does not count against anyone.' },
  { key: 'quality', label: 'Quality', numeric: true, tip: 'Average manager review, 1–5' },
  { key: 'creative', label: 'Creative', numeric: true, tip: 'Creative flags in reviews + 💡 kudos' },
  { key: 'kudos', label: 'Kudos', numeric: true },
  { key: 'reworkPct', label: 'Rework', numeric: true, asc: true, tip: 'Finished items that were reopened or sent back from review' },
  { key: 'score', label: 'Score', numeric: true, tip: 'Weighted from the measures that have data' },
];

export default function PerformanceView({ permissions = {}, hideTitle = false }) {
  const ws = useITWorkspace();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const subtle = useColorModeValue('gray.50', 'whiteAlpha.50');
  const [periodId, setPeriodId] = useState('month');
  const [sort, setSort] = useState({ key: 'score', asc: false });
  const [expanded, setExpanded] = useState(null);
  const [showHow, setShowHow] = useState(false);

  const isLead = Boolean(permissions.canViewAllTasks || permissions.canApproveTasks || permissions.canManageUsers);
  const me = displayNameForUser(ws.currentUser || {});
  const members = useMemo(() => (ws.users || []).filter(isActiveTeamMember), [ws.users]);

  const perf = useMemo(() => buildPerformance({
    tasks: ws.tasks || [],
    members,
    periodId,
    aliasesOf: (u) => getUserAliases(u),
    nameOf: displayNameForUser,
  }), [ws.tasks, members, periodId]);

  const rows = useMemo(() => {
    const list = isLead ? perf.rows : perf.rows.filter((r) => r.name === me);
    return [...list].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      return sort.asc ? av - bv : bv - av;
    });
  }, [perf.rows, isLead, me, sort]);

  const awaitingReview = useMemo(() => (isLead
    ? perf.rows.flatMap((r) => r.doneTasks).filter((t, i, arr) => !t.qualityReview?.rating && arr.findIndex((x) => x._id === t._id) === i)
    : []), [perf.rows, isLead]);

  // Officers see only their own numbers: no team totals, no team highlights.
  const myRow = isLead ? null : perf.rows.find((r) => r.name === me);
  const period = PERIODS.find((p) => p.id === periodId);
  const toggleSort = (col) => setSort((s) => (s.key === col.key ? { ...s, asc: !s.asc } : { key: col.key, asc: Boolean(col.asc) }));

  return (
    <VStack align="stretch" spacing={4}>
      <Flex justify={hideTitle ? 'flex-end' : 'space-between'} align="center" flexWrap="wrap" gap={2}>
        {!hideTitle && (
          <Box>
            <Heading size="md">{isLead ? 'Team performance' : 'My performance'}</Heading>
            <Text fontSize="13px" color={muted}>{isLead ? 'Who finishes fast, who finishes on time, and whose work stands out, from real task times.' : 'How fast and on time you finish, and how your work is reviewed, from real task times.'}</Text>
          </Box>
        )}
        <HStack spacing={2} flexWrap="wrap">
          <ButtonGroup size="sm" isAttached variant="outline">
            {PERIODS.map((p) => (
              <Button key={p.id} fontSize="12px" onClick={() => setPeriodId(p.id)}
                bg={periodId === p.id ? BRAND : undefined} color={periodId === p.id ? 'white' : undefined}
                _hover={{ bg: periodId === p.id ? '#3a7d5c' : rowHover }}>{p.label}</Button>
            ))}
          </ButtonGroup>
          <Button size="sm" variant="ghost" leftIcon={<FiHelpCircle />} onClick={() => setShowHow((v) => !v)}>How it&apos;s measured</Button>
        </HStack>
      </Flex>

      <Collapse in={showHow} animateOpacity>
        <Card bg={subtle} fontSize="13px">
          <VStack align="stretch" spacing={1}>
            <Text><b>Time to finish</b>: from the moment work starts (moved to In progress) until it&apos;s done. Older items without a start use their creation date.</Text>
            <Text><b>Speed</b>: each item is compared with the team&apos;s usual time for the same kind of item (bug vs bugs, story vs stories), so nobody is punished for taking harder work.</Text>
            <Text><b>On time</b>: finished by the end of the due date. Items without a due date don&apos;t count.</Text>
            <Text><b>Quality and creativity</b>: the IT Manager or team lead rates finished work 1–5 and can mark a creative solution; teammates give kudos (⚡ 💡 ✅ 🤝 👥).</Text>
            <Text><b>Rework</b>: finished items that were reopened or sent back from review.</Text>
            <Text><b>Score</b>: on time 30%, quality 25%, speed 20%, output 15%, no rework 10%, using only the measures that have data. Highlights need at least {MIN_SAMPLE} finished items.</Text>
          </VStack>
        </Card>
      </Collapse>

      {isLead ? (
      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
        <Stat label={`Finished (${period?.label.toLowerCase()})`} value={perf.totals.finished} />
        <Stat label="Team time to finish" value={formatDuration(perf.teamMedianCycle)} sub="median per item" />
        <Stat label="Finished on time" value={fmtPct(perf.totals.onTimePct)} sub="of items with a due date" />
        <Stat label="Reviewed for quality" value={`${perf.totals.reviewed} / ${perf.totals.finished}`} sub={isLead && awaitingReview.length ? `${awaitingReview.length} waiting for your review` : undefined} />
      </SimpleGrid>

      ) : (
      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
        <Stat label={`You finished (${period?.label.toLowerCase()})`} value={myRow?.finished ?? 0} />
        <Stat label="Your time to finish" value={formatDuration(myRow?.medianCycle ?? null)} sub="median per item" />
        <Stat label="Finished on time" value={fmtPct(myRow?.onTimePct ?? null)} sub="of items with a due date" />
        <Stat label="Reviewed for quality" value={`${myRow?.reviewedCount ?? 0} / ${myRow?.finished ?? 0}`} />
      </SimpleGrid>
      )}

      {isLead && (
      <SimpleGrid columns={{ base: 1, sm: 2, xl: 4 }} spacing={3}>
        {perf.highlights.map((h) => (
          <Card key={h.id}>
            <HStack spacing={2} mb={2} color={muted}>
              <Icon as={HIGHLIGHT_ICON[h.id]} />
              <Text fontSize="12px" fontWeight="700" textTransform="uppercase" letterSpacing="0.05em">{h.title}</Text>
            </HStack>
            {h.winner ? (
              <>
                <HStack spacing={3}>
                  <Avatar size="sm" name={h.winner.name} src={h.winner.user.photoUrl || undefined} />
                  <Box minW={0}>
                    <Text fontWeight="800" noOfLines={1}>{[h.winner.name, ...(h.winner.tiedWith || [])].join(' & ')}</Text>
                    <Text fontSize="13px" fontWeight="700" color={BRAND} _dark={{ color: 'green.300' }}>{h.value(h.winner)}</Text>
                  </Box>
                </HStack>
                <Text fontSize="12px" color={muted} mt={2}>{h.why(h.winner)}</Text>
              </>
            ) : (
              <Text fontSize="12px" color={muted}>Not enough finished work yet{h.id === 'quality' ? ' with reviews' : ''}.</Text>
            )}
          </Card>
        ))}
      </SimpleGrid>
      )}

      <Card p={0} overflow="hidden">
        <Flex px={4} pt={4} pb={2} justify="space-between" align="baseline">
          <Text fontWeight="800" fontSize="sm">{isLead ? 'Everyone' : 'Your numbers'}</Text>
          <Text fontSize="11px" color={muted}>Click a column to sort, a person to see their work</Text>
        </Flex>
        <TableContainer>
          <Table size="sm">
            <Thead>
              <Tr>
                <Th>Member</Th>
                {COLUMNS.map((c) => (
                  <Th key={c.key} isNumeric cursor="pointer" onClick={() => toggleSort(c)} whiteSpace="nowrap">
                    <Tooltip label={c.tip} isDisabled={!c.tip}>
                      <span>{c.label}{sort.key === c.key ? (sort.asc ? ' ↑' : ' ↓') : ''}</span>
                    </Tooltip>
                  </Th>
                ))}
              </Tr>
            </Thead>
            <Tbody>
              {rows.map((r) => (
                <Fragment key={r.name}>
                  <Tr _hover={{ bg: rowHover }} cursor="pointer" onClick={() => setExpanded(expanded === r.name ? null : r.name)}>
                    <Td>
                      <HStack spacing={2}>
                        <Icon as={expanded === r.name ? FiChevronDown : FiChevronRight} color={muted} />
                        <Avatar size="xs" name={r.name} src={r.user.photoUrl || undefined} />
                        <Box>
                          <Text fontWeight="600" fontSize="13px">{r.name}</Text>
                          <Text fontSize="10px" color={muted}>{r.openNow} open{r.overdueNow ? ` · ${r.overdueNow} overdue` : ''}</Text>
                        </Box>
                      </HStack>
                    </Td>
                    <Td isNumeric fontWeight="700">{r.finished}</Td>
                    <Td isNumeric>{formatDuration(r.medianCycle)}</Td>
                    <Td isNumeric>{speedLabel(r.speedIndex)}</Td>
                    <Td isNumeric>
                      <Tooltip label={r.dueCount ? `${r.onTimeCount} of ${r.dueCount}${r.lateCount ? `, late items avg ${Math.round(r.avgDaysLate * 10) / 10} days` : ''}` : 'No due-dated items finished'}>
                        <span>{fmtPct(r.onTimePct)}</span>
                      </Tooltip>
                    </Td>
                    <Td isNumeric>{r.quality === null ? '—' : `${Math.round(r.quality * 10) / 10} ★`}</Td>
                    <Td isNumeric>{r.creative || '—'}</Td>
                    <Td isNumeric>
                      <Tooltip label={KUDOS_KINDS.filter((k) => r.kudosBy[k.id]).map((k) => `${k.emoji} ${k.label} ${r.kudosBy[k.id]}`).join(' · ') || 'No kudos yet'}>
                        <span>{r.kudos || '—'}</span>
                      </Tooltip>
                    </Td>
                    <Td isNumeric>{fmtPct(r.reworkPct)}</Td>
                    <Td isNumeric>
                      <Tooltip label={r.scoreParts.map((p) => `${p.label} ${Math.round(p.v)}`).join(' · ') || 'No data yet'}>
                        <Badge fontSize="12px" px={2} borderRadius="md" colorScheme={r.score === null ? 'gray' : r.score >= 75 ? 'green' : r.score >= 50 ? 'blue' : 'orange'}>
                          {r.score ?? '—'}
                        </Badge>
                      </Tooltip>
                    </Td>
                  </Tr>
                  {expanded === r.name && (
                    <Tr>
                      <Td colSpan={COLUMNS.length + 1} bg={subtle} py={3}>
                        {r.doneTasks.length ? (
                          <VStack align="stretch" spacing={0.5} maxH="280px" overflowY="auto">
                            {r.doneTasks.map((t) => {
                              const d = describeFinished(t);
                              return (
                                <HStack key={t._id} fontSize="12px" px={2} py={1} borderRadius="md" _hover={{ bg: rowHover }} cursor="pointer" onClick={() => ws.openIssue?.(t._id)}>
                                  {getIssueKey(t) && <Text color={muted} w="70px" flexShrink={0}>{getIssueKey(t)}</Text>}
                                  <Text flex="1" noOfLines={1}>{d.title}</Text>
                                  <HStack spacing={1} w="70px" color={muted}><Icon as={FiClock} /><Text>{formatDuration(d.cycle)}</Text></HStack>
                                  <Box w="80px">
                                    {d.onTime === true && <Badge colorScheme="green" fontSize="9px">on time</Badge>}
                                    {d.onTime === false && <Badge colorScheme="red" fontSize="9px">{d.late}d late</Badge>}
                                  </Box>
                                  <Text w="44px" textAlign="right">{d.rating ? `${d.rating} ★` : ''}</Text>
                                  <Box w="20px">{d.creative ? '💡' : ''}</Box>
                                  <Box w="64px">{d.rework > 0 && <Badge colorScheme="orange" fontSize="9px">rework</Badge>}</Box>
                                </HStack>
                              );
                            })}
                          </VStack>
                        ) : <Text fontSize="12px" color={muted}>Nothing finished in this period.</Text>}
                      </Td>
                    </Tr>
                  )}
                </Fragment>
              ))}
              {!rows.length && <Tr><Td colSpan={COLUMNS.length + 1} color={muted}>No active team members.</Td></Tr>}
            </Tbody>
          </Table>
        </TableContainer>
      </Card>

      {isLead && awaitingReview.length > 0 && (
        <Card>
          <Text fontWeight="800" fontSize="sm">Waiting for your review ({awaitingReview.length})</Text>
          <Text fontSize="12px" color={muted} mb={2}>Rate finished work so quality and creativity count. Open an item and use “Review this work”.</Text>
          <VStack align="stretch" spacing={0.5} maxH="240px" overflowY="auto">
            {awaitingReview.slice(0, 40).map((t) => (
              <HStack key={t._id} fontSize="13px" px={2} py={1} borderRadius="md" _hover={{ bg: rowHover }} cursor="pointer" onClick={() => ws.openIssue?.(t._id)}>
                {getIssueKey(t) && <Text fontSize="11px" color={muted} w="70px">{getIssueKey(t)}</Text>}
                <Text flex="1" noOfLines={1}>{describeFinished(t).title}</Text>
                <Text fontSize="11px" color={muted}>{(t.assignedTo || []).join(', ')}</Text>
              </HStack>
            ))}
          </VStack>
        </Card>
      )}
    </VStack>
  );
}
