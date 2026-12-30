import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Avatar,
  AvatarGroup,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  IconButton,
  SimpleGrid,
  Text,
  Tooltip,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import {
  FiCheckCircle,
  FiChevronLeft,
  FiChevronRight,
  FiEdit2,
  FiFlag,
  FiPlay,
  FiPlus,
  FiStar,
  FiTrello,
  FiTrendingDown,
} from 'react-icons/fi';
import { keyframes } from '@emotion/react';
import { Area, AreaChart, Line, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import TaskDetailModal from './TaskDetailModal';
import IssueTypeIcon from './IssueTypeIcon';
import { StartSprintModal, CompleteSprintModal } from './SprintActionModals';
import {
  KANBAN_COLUMNS,
  formatDate,
  getColumnForTask,
  getTaskTitle,
  initialsFor,
  isCompletedTask,
} from '../utils/itProject';
import {
  buildBurndown,
  getIssueKey,
  getSprintTiming,
  idOf,
  sortSprints,
  sumPoints,
} from '../utils/itIssue';

const STATUS_COLORS = { todo: '#94a3b8', in_progress: '#2563eb', review: '#7c3aed', done: '#10b981' };
const SPRINT_THEME = {
  active: { grad: 'linear(135deg, #1e3a8a 0%, #2563eb 55%, #38bdf8 100%)', ring: '#60a5fa', label: 'Active' },
  planned: { grad: 'linear(135deg, #334155 0%, #64748b 100%)', ring: '#cbd5e1', label: 'Planned' },
  completed: { grad: 'linear(135deg, #14532d 0%, #2d6a4f 60%, #34d399 100%)', ring: '#6ee7b7', label: 'Completed' },
};
const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'starred', label: '★ Starred' },
  { key: 'active', label: 'Active' },
  { key: 'planned', label: 'Planned' },
  { key: 'completed', label: 'Completed' },
];

const pulse = keyframes`
  0% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0.55); }
  70% { box-shadow: 0 0 0 12px rgba(37, 99, 235, 0); }
  100% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0); }
`;
const rise = keyframes`
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
`;

function ProgressRing({ pct, size = 74, stroke = 7, color = '#fff', track = 'rgba(255,255,255,0.22)', children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <Box position="relative" boxSize={`${size}px`} flexShrink={0}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * Math.min(100, pct)) / 100}
          style={{ transition: 'stroke-dashoffset 0.8s ease' }}
        />
      </svg>
      <Flex position="absolute" inset={0} align="center" justify="center" direction="column">{children}</Flex>
    </Box>
  );
}

// Status split as one segmented bar with 2px gaps.
function StatusBar({ counts, total, h = '8px' }) {
  if (!total) return <Box h={h} borderRadius="full" bg="whiteAlpha.300" />;
  return (
    <Flex h={h} gap="2px" borderRadius="full" overflow="hidden">
      {KANBAN_COLUMNS.map((col) => counts[col.key] > 0 && (
        <Tooltip key={col.key} label={`${col.label}: ${counts[col.key]}`} hasArrow>
          <Box flex={counts[col.key]} bg={STATUS_COLORS[col.key]} />
        </Tooltip>
      ))}
    </Flex>
  );
}

const statsFor = (sprint, workItems) => {
  const items = workItems.filter((t) => idOf(t.sprint) === idOf(sprint._id));
  const done = items.filter(isCompletedTask);
  const counts = { todo: 0, in_progress: 0, review: 0, done: 0 };
  items.forEach((t) => { counts[getColumnForTask(t)] += 1; });
  const doneCount = sprint.status === 'completed' ? (sprint.completedCount ?? done.length) : done.length;
  const total = sprint.status === 'completed' ? Math.max(sprint.committedCount || 0, items.length, doneCount) : items.length;
  const points = sumPoints(items);
  const donePoints = sumPoints(done);
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  const team = [...new Set(items.flatMap((t) => t.assignedTo || []))];
  return { items, counts, doneCount, total, points, donePoints, pct, team };
};

function SprintCard({ sprint, stats, selected, onSelect, canManage, onToggleStar, onStart, onComplete, onOpenBoard, startDisabled, index }) {
  const theme = SPRINT_THEME[sprint.status] || SPRINT_THEME.planned;
  const timing = getSprintTiming(sprint);
  return (
    <Box
      minW={{ base: '270px', md: '300px' }}
      maxW={{ base: '270px', md: '300px' }}
      borderRadius="2xl"
      bgGradient={theme.grad}
      color="white"
      p={4}
      cursor="pointer"
      onClick={() => onSelect(sprint._id)}
      position="relative"
      overflow="hidden"
      scrollSnapAlign="start"
      boxShadow={selected ? '0 0 0 3px #fbbf24, 0 12px 28px rgba(0,0,0,0.25)' : 'md'}
      transform={selected ? 'translateY(-4px)' : undefined}
      transition="transform 0.2s ease, box-shadow 0.2s ease"
      _hover={{ transform: 'translateY(-4px)', boxShadow: selected ? undefined : 'xl' }}
      animation={`${rise} 0.35s ease ${index * 0.05}s both`}
    >
      {/* decorative orbs */}
      <Box position="absolute" top="-40px" right="-40px" boxSize="130px" borderRadius="full" bg="whiteAlpha.100" />
      <Box position="absolute" bottom="-50px" left="-30px" boxSize="110px" borderRadius="full" bg="whiteAlpha.100" />

      <Flex justify="space-between" align="flex-start" position="relative" mb={3}>
        <Box minW={0} pr={2}>
          <HStack spacing={1.5} mb={1}>
            <Badge bg="whiteAlpha.300" color="white" fontSize="9px" borderRadius="full" px={2}>{theme.label}</Badge>
            <Badge bg="whiteAlpha.200" color="white" fontSize="9px" borderRadius="full" px={2}>{timing.label}</Badge>
          </HStack>
          <Text fontSize="16px" fontWeight="800" noOfLines={2} lineHeight="1.25">{sprint.name}</Text>
          <Text fontSize="11px" opacity={0.8} mt={0.5}>{formatDate(sprint.startDate) || '—'} → {formatDate(sprint.endDate) || '—'}</Text>
        </Box>
        <Tooltip label={sprint.starred ? 'Starred: team focus' : (canManage ? 'Star this sprint' : 'Not starred')}>
          <IconButton
            aria-label="Star sprint"
            size="sm"
            variant="ghost"
            color="white"
            _hover={{ bg: 'whiteAlpha.200' }}
            icon={<Icon as={FiStar} fill={sprint.starred ? '#fbbf24' : 'none'} color={sprint.starred ? '#fbbf24' : 'white'} boxSize={4} />}
            onClick={(e) => { e.stopPropagation(); if (canManage) onToggleStar(sprint); }}
            cursor={canManage ? 'pointer' : 'default'}
          />
        </Tooltip>
      </Flex>

      <HStack spacing={4} position="relative" mb={3}>
        <ProgressRing pct={stats.pct} color={theme.ring}>
          <Text fontSize="17px" fontWeight="800" lineHeight={1}>{stats.pct}%</Text>
          <Text fontSize="9px" opacity={0.8}>done</Text>
        </ProgressRing>
        <VStack align="stretch" spacing={1} flex={1} fontSize="12px">
          <Flex justify="space-between"><Text opacity={0.8}>Issues</Text><Text fontWeight="700">{stats.doneCount}/{stats.total}</Text></Flex>
          <Flex justify="space-between"><Text opacity={0.8}>Points</Text><Text fontWeight="700">{stats.donePoints}/{stats.points}</Text></Flex>
          {timing.elapsedPct !== null && sprint.status === 'active' && (
            <Flex justify="space-between"><Text opacity={0.8}>Time used</Text><Text fontWeight="700">{timing.elapsedPct}%</Text></Flex>
          )}
        </VStack>
      </HStack>

      <Box position="relative" mb={3}>
        <StatusBar counts={stats.counts} total={stats.items.length} />
      </Box>

      {sprint.goal && (
        <HStack spacing={1.5} align="flex-start" mb={3} position="relative">
          <Icon as={FiFlag} mt={0.5} boxSize={3} flexShrink={0} />
          <Text fontSize="11px" noOfLines={2} opacity={0.9}>{sprint.goal}</Text>
        </HStack>
      )}

      <Flex justify="space-between" align="center" position="relative">
        {stats.team.length ? (
          <AvatarGroup size="xs" max={4}>
            {stats.team.map((n) => <Avatar key={n} name={n} getInitials={() => initialsFor(n)} borderColor="transparent" />)}
          </AvatarGroup>
        ) : <Text fontSize="11px" opacity={0.7}>No one assigned</Text>}
        <HStack spacing={1}>
          {canManage && sprint.status === 'planned' && (
            <Button size="xs" bg="whiteAlpha.300" color="white" _hover={{ bg: 'whiteAlpha.400' }} leftIcon={<FiPlay />} isDisabled={startDisabled} onClick={(e) => { e.stopPropagation(); onStart(sprint); }}>
              Start
            </Button>
          )}
          {canManage && sprint.status === 'active' && (
            <Button size="xs" bg="whiteAlpha.300" color="white" _hover={{ bg: 'whiteAlpha.400' }} leftIcon={<FiCheckCircle />} onClick={(e) => { e.stopPropagation(); onComplete(sprint); }}>
              Complete
            </Button>
          )}
          <Tooltip label="Open on board">
            <IconButton aria-label="Open on board" size="xs" bg="whiteAlpha.300" color="white" _hover={{ bg: 'whiteAlpha.400' }} icon={<FiTrello />} onClick={(e) => { e.stopPropagation(); onOpenBoard(sprint._id); }} />
          </Tooltip>
        </HStack>
      </Flex>
    </Box>
  );
}

export default function SprintsView({
  project,
  sprints = [],
  tasks = [],
  users = [],
  fetchTasks,
  permissions,
  onSprintsChanged,
  onToggleStar,
  onOpenBoard,
  onCreateSprint,
  onEditSprint,
}) {
  const surface = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const track = useColorModeValue('#e2e8f0', '#4a5568');
  const chipHover = useColorModeValue('gray.50', 'whiteAlpha.100');
  const blue = useColorModeValue('#2563eb', '#3b82f6');
  const refLine = useColorModeValue('#a0aec0', '#718096');

  const canManage = Boolean(permissions?.canCreateTasks || permissions?.canDeleteTasks);
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [activeTask, setActiveTask] = useState(null);
  const [startTarget, setStartTarget] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);
  const railRef = useRef(null);

  const workItems = useMemo(() => (
    tasks.filter((t) => t.taskKind !== 'quick' && t.issueType !== 'epic' && idOf(t.project) === idOf(project._id))
  ), [tasks, project._id]);

  const ordered = useMemo(() => sortSprints(sprints), [sprints]);
  const visible = ordered.filter((s) => {
    if (filter === 'all') return true;
    if (filter === 'starred') return s.starred;
    return s.status === filter;
  });
  const statsById = useMemo(() => new Map(sprints.map((s) => [s._id, statsFor(s, workItems)])), [sprints, workItems]);

  useEffect(() => {
    if (selectedId && sprints.some((s) => s._id === selectedId)) return;
    const pick = ordered.find((s) => s.status === 'active') || ordered[0];
    setSelectedId(pick?._id || null);
  }, [ordered, sprints, selectedId]);

  const selected = sprints.find((s) => s._id === selectedId) || null;
  const selStats = selected ? statsById.get(selected._id) : null;
  const hasActive = sprints.some((s) => s.status === 'active');

  // ── Journey track geometry ──
  const dated = [...sprints].filter((s) => s.startDate && s.endDate)
    .sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
  const trackStart = dated.length ? Math.min(...dated.map((s) => new Date(s.startDate).getTime()), Date.now()) : null;
  const trackEnd = dated.length ? Math.max(...dated.map((s) => new Date(s.endDate).getTime()), Date.now()) : null;
  const pos = (t) => (trackStart === trackEnd ? 50 : ((t - trackStart) / (trackEnd - trackStart)) * 100);

  // ── Pace check for the selected sprint ──
  const timing = selected ? getSprintTiming(selected) : null;
  let pace = null;
  if (selected?.status === 'active' && timing?.elapsedPct !== null && selStats?.total) {
    const gap = selStats.pct - timing.elapsedPct;
    pace = gap >= -5
      ? { label: 'On pace', tone: 'green', text: `${selStats.pct}% of work done with ${timing.elapsedPct}% of the time used.` }
      : gap >= -20
        ? { label: 'Slightly behind', tone: 'orange', text: `${timing.elapsedPct}% of the time is gone but only ${selStats.pct}% of work is done.` }
        : { label: 'Behind schedule', tone: 'red', text: `${timing.elapsedPct}% of the time is gone but only ${selStats.pct}% of work is done. Consider moving scope out.` };
  }
  const burndown = selected ? buildBurndown(selected, selStats?.items || []) : { data: [] };

  const scrollRail = (dir) => railRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });

  return (
    <Box>
      {/* Filters + actions */}
      <Flex justify="space-between" align="center" mb={4} gap={2} flexWrap="wrap">
        <HStack spacing={1} bg={surface} p={1} borderRadius="full" border="1px solid" borderColor={border}>
          {FILTERS.map((f) => {
            const count = f.key === 'all' ? sprints.length
              : f.key === 'starred' ? sprints.filter((s) => s.starred).length
                : sprints.filter((s) => s.status === f.key).length;
            return (
              <Button
                key={f.key}
                size="xs"
                borderRadius="full"
                variant={filter === f.key ? 'solid' : 'ghost'}
                colorScheme={filter === f.key ? 'green' : 'gray'}
                onClick={() => setFilter(f.key)}
              >
                {f.label} <Text as="span" ml={1} opacity={0.7}>{count}</Text>
              </Button>
            );
          })}
        </HStack>
        {canManage && (
          <Button size="sm" leftIcon={<FiPlus />} bg="#2d6a4f" color="white" _hover={{ bg: '#3a7d5c' }} borderRadius="lg" onClick={onCreateSprint}>
            New sprint
          </Button>
        )}
      </Flex>

      {/* Journey track */}
      {dated.length > 0 && (
        <Box bg={surface} border="1px solid" borderColor={border} borderRadius="2xl" px={6} pt={4} pb={9} mb={4}>
          <Text fontSize="12px" fontWeight="700" color={muted} mb={6}>SPRINT JOURNEY</Text>
          <Box position="relative" h="10px" mx={2}>
            <Box position="absolute" inset={0} top="3px" h="4px" borderRadius="full" bg={track} />
            <Box position="absolute" left={0} top="3px" h="4px" borderRadius="full" bgGradient="linear(to-r, #2d6a4f, #2563eb)" w={`${pos(Date.now())}%`} />
            {dated.map((s) => {
              const left = pos(new Date(s.startDate).getTime());
              const width = pos(new Date(s.endDate).getTime()) - left;
              const isSel = s._id === selectedId;
              const color = s.status === 'active' ? '#2563eb' : s.status === 'completed' ? '#10b981' : '#94a3b8';
              return (
                <Tooltip key={s._id} hasArrow label={`${s.name} · ${formatDate(s.startDate)} → ${formatDate(s.endDate)} · ${statsById.get(s._id)?.pct ?? 0}% done`}>
                  <Box
                    position="absolute"
                    left={`${left}%`}
                    w={`${Math.max(width, 1.5)}%`}
                    top="-6px"
                    h="22px"
                    cursor="pointer"
                    onClick={() => setSelectedId(s._id)}
                    role="group"
                  >
                    <Box h="6px" mt="8px" borderRadius="full" bg={color} opacity={isSel ? 1 : 0.55} _groupHover={{ opacity: 1 }} />
                    <Box
                      position="absolute"
                      left="-7px"
                      top="4px"
                      boxSize="14px"
                      borderRadius="full"
                      bg={color}
                      border="3px solid"
                      borderColor={surface}
                      animation={s.status === 'active' ? `${pulse} 2s infinite` : undefined}
                    />
                    <Text
                      position="absolute"
                      top="24px"
                      left={0}
                      fontSize="10px"
                      fontWeight={isSel ? '800' : '600'}
                      color={isSel ? undefined : muted}
                      whiteSpace="nowrap"
                      maxW="140px"
                      isTruncated
                    >
                      {s.starred ? '★ ' : ''}{s.name}
                    </Text>
                  </Box>
                </Tooltip>
              );
            })}
            <Tooltip label={`Today · ${formatDate(Date.now())}`}>
              <Box position="absolute" left={`${pos(Date.now())}%`} top="-10px" transform="translateX(-50%)">
                <Box w="2px" h="30px" bg="orange.400" mx="auto" />
                <Badge colorScheme="orange" fontSize="8px" position="absolute" top="-16px" left="50%" transform="translateX(-50%)">TODAY</Badge>
              </Box>
            </Tooltip>
          </Box>
        </Box>
      )}

      {/* Card carousel */}
      <Box position="relative" mb={4}>
        {visible.length > 2 && (
          <>
            <IconButton aria-label="Previous sprints" icon={<FiChevronLeft />} size="sm" borderRadius="full" position="absolute" left="-12px" top="50%" transform="translateY(-50%)" zIndex={2} boxShadow="lg" onClick={() => scrollRail(-1)} />
            <IconButton aria-label="Next sprints" icon={<FiChevronRight />} size="sm" borderRadius="full" position="absolute" right="-12px" top="50%" transform="translateY(-50%)" zIndex={2} boxShadow="lg" onClick={() => scrollRail(1)} />
          </>
        )}
        <HStack
          ref={railRef}
          spacing={4}
          overflowX="auto"
          align="stretch"
          py={2}
          px={1}
          sx={{ scrollSnapType: 'x mandatory', scrollbarWidth: 'thin' }}
        >
          {visible.length === 0 && (
            <Box p={6} color={muted} fontSize="sm">
              {filter === 'starred' ? 'No starred sprints yet. Use the ★ on a sprint to bookmark what the team is focused on.' : 'No sprints here yet.'}
            </Box>
          )}
          {visible.map((s, i) => (
            <SprintCard
              key={s._id}
              index={i}
              sprint={s}
              stats={statsById.get(s._id)}
              selected={s._id === selectedId}
              onSelect={setSelectedId}
              canManage={canManage}
              onToggleStar={onToggleStar}
              onStart={setStartTarget}
              onComplete={setCompleteTarget}
              onOpenBoard={onOpenBoard}
              startDisabled={hasActive || !(statsById.get(s._id)?.items.length)}
            />
          ))}
        </HStack>
      </Box>

      {/* Selected sprint detail */}
      {selected && selStats && (
        <Box bg={surface} border="1px solid" borderColor={border} borderRadius="2xl" p={5} animation={`${rise} 0.3s ease both`} key={selected._id}>
          <Flex justify="space-between" align="flex-start" mb={4} gap={3} flexWrap="wrap">
            <Box>
              <HStack spacing={2}>
                {selected.starred && <Icon as={FiStar} fill="#fbbf24" color="#fbbf24" />}
                <Text fontSize="lg" fontWeight="800">{selected.name}</Text>
                <Badge colorScheme={selected.status === 'active' ? 'blue' : selected.status === 'completed' ? 'green' : 'gray'} textTransform="capitalize">{selected.status}</Badge>
              </HStack>
              <Text fontSize="12px" color={muted}>{formatDate(selected.startDate) || '—'} → {formatDate(selected.endDate) || '—'} · {timing?.label}</Text>
            </Box>
            <HStack>
              {canManage && (
                <Button size="xs" variant="outline" leftIcon={<FiEdit2 />} onClick={() => onEditSprint(selected)}>Edit</Button>
              )}
              <Button size="xs" variant="outline" leftIcon={<FiTrello />} onClick={() => onOpenBoard(selected._id)}>Open board</Button>
            </HStack>
          </Flex>

          <SimpleGrid columns={{ base: 1, lg: 3 }} spacing={5}>
            {/* Pace + burndown */}
            <Box>
              {pace ? (
                <Box p={3} borderRadius="xl" bg={`${pace.tone}.50`} _dark={{ bg: 'whiteAlpha.100' }} mb={3}>
                  <HStack spacing={1.5} mb={1}>
                    <Icon as={FiTrendingDown} color={`${pace.tone}.500`} />
                    <Text fontSize="13px" fontWeight="800" color={`${pace.tone}.600`} _dark={{ color: `${pace.tone}.300` }}>{pace.label}</Text>
                  </HStack>
                  <Text fontSize="12px">{pace.text}</Text>
                  <Box mt={2}>
                    <Flex justify="space-between" fontSize="10px" color={muted}><Text>Time</Text><Text>{timing.elapsedPct}%</Text></Flex>
                    <Box h="5px" bg={track} borderRadius="full" mb={1.5}><Box h="100%" w={`${timing.elapsedPct}%`} bg="orange.400" borderRadius="full" /></Box>
                    <Flex justify="space-between" fontSize="10px" color={muted}><Text>Work</Text><Text>{selStats.pct}%</Text></Flex>
                    <Box h="5px" bg={track} borderRadius="full"><Box h="100%" w={`${selStats.pct}%`} bg="green.500" borderRadius="full" /></Box>
                  </Box>
                </Box>
              ) : (
                <Box p={3} borderRadius="xl" bg={chipHover} mb={3}>
                  <Text fontSize="12px" color={muted}>
                    {selected.status === 'planned' ? `${selStats.total} issues · ${selStats.points} points planned. Start the sprint to track pace.` : `Finished ${selStats.doneCount} of ${selStats.total} issues (${selStats.donePoints} points).`}
                  </Text>
                </Box>
              )}
              <Text fontSize="11px" fontWeight="700" color={muted} mb={1}>BURNDOWN ({burndown.unit || 'issues'})</Text>
              {burndown.data.length > 0 ? (
                <Box h="130px">
                  <ResponsiveContainer>
                    <AreaChart data={burndown.data} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
                      <defs>
                        <linearGradient id="sprintBurn" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={blue} stopOpacity={0.35} />
                          <stop offset="100%" stopColor={blue} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="day" hide />
                      <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                      <ChartTooltip contentStyle={{ fontSize: 11, borderRadius: 8 }} />
                      <Line type="linear" dataKey="ideal" name="Ideal" stroke={refLine} strokeDasharray="4 4" dot={false} strokeWidth={1.5} />
                      <Area type="stepAfter" dataKey="remaining" name="Remaining" stroke={blue} strokeWidth={2} fill="url(#sprintBurn)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </Box>
              ) : (
                <Text fontSize="12px" color={muted}>Set sprint dates to see the burndown.</Text>
              )}
            </Box>

            {/* Issues by status */}
            <Box gridColumn={{ lg: 'span 2' }}>
              <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
                {KANBAN_COLUMNS.map((col) => {
                  const list = selStats.items.filter((t) => getColumnForTask(t) === col.key);
                  return (
                    <Box key={col.key} bg={chipHover} borderRadius="xl" p={2.5} borderTop="3px solid" borderTopColor={STATUS_COLORS[col.key]}>
                      <Flex justify="space-between" mb={2}>
                        <Text fontSize="11px" fontWeight="800" textTransform="uppercase" color={muted}>{col.label}</Text>
                        <Text fontSize="11px" fontWeight="800">{list.length}</Text>
                      </Flex>
                      <VStack align="stretch" spacing={1.5} maxH="220px" overflowY="auto">
                        {list.length === 0 && <Text fontSize="11px" color={muted}>—</Text>}
                        {list.map((t) => (
                          <HStack
                            key={t._id}
                            spacing={1.5}
                            bg={surface}
                            p={1.5}
                            borderRadius="md"
                            border="1px solid"
                            borderColor={border}
                            cursor="pointer"
                            _hover={{ boxShadow: 'sm' }}
                            onClick={() => setActiveTask(t)}
                          >
                            <IssueTypeIcon task={t} size={12} withTooltip={false} />
                            <Box minW={0} flex={1}>
                              <Text fontSize="11px" fontWeight="600" noOfLines={1}>{getTaskTitle(t)}</Text>
                              <Text fontSize="9px" color={muted}>{getIssueKey(t)}{t.storyPoints != null ? ` · ${t.storyPoints} pts` : ''}</Text>
                            </Box>
                            {(t.assignedTo || [])[0] && <Avatar size="2xs" name={t.assignedTo[0]} getInitials={() => initialsFor(t.assignedTo[0])} />}
                          </HStack>
                        ))}
                      </VStack>
                    </Box>
                  );
                })}
              </SimpleGrid>
            </Box>
          </SimpleGrid>
        </Box>
      )}

      {activeTask && (
        <TaskDetailModal
          task={activeTask}
          users={users}
          permissions={permissions}
          onClose={() => setActiveTask(null)}
          onChanged={(updated, deletedId) => {
            if (deletedId) setActiveTask(null);
            else if (updated) setActiveTask(updated);
            if (deletedId) fetchTasks?.();
          }}
        />
      )}
      <StartSprintModal
        isOpen={Boolean(startTarget)}
        sprint={startTarget}
        sprintTasks={startTarget ? statsById.get(startTarget._id)?.items || [] : []}
        onClose={() => setStartTarget(null)}
        onDone={() => { onSprintsChanged?.(); fetchTasks?.(); }}
      />
      <CompleteSprintModal
        isOpen={Boolean(completeTarget)}
        sprint={completeTarget}
        sprintTasks={completeTarget ? statsById.get(completeTarget._id)?.items || [] : []}
        otherSprints={sprints}
        onClose={() => setCompleteTarget(null)}
        onDone={() => { onSprintsChanged?.(); fetchTasks?.(); }}
      />
    </Box>
  );
}
