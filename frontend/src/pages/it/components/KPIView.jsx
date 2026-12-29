import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerOverlay,
  Flex,
  FormControl,
  FormLabel,
  HStack,
  Heading,
  Icon,
  NumberDecrementStepper,
  NumberIncrementStepper,
  NumberInput,
  NumberInputField,
  NumberInputStepper,
  Popover,
  PopoverArrow,
  PopoverBody,
  PopoverContent,
  PopoverTrigger,
  Textarea,
  Progress,
  SimpleGrid,
  Stack,
  Table,
  TableContainer,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  FiAward,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiDownload,
  FiSliders,
  FiTarget,
  FiTrendingUp,
  FiX,
} from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import {
  formatDate,
  getTaskTitle,
  initialsFor,
  isCompletedTask,
  isActiveTeamMember,
  isOverdue,
  isSideTask,
} from '../utils/itProject';
import {
  displayName,
  evaluateTeamMember,
  isInTimeframe,
} from '../utils/itTeamMetrics';
import TeamMemberDetailDrawer from './TeamMemberDetailDrawer';

// Sending work back needs a note so the officer knows what to change.
function ReviseButton({ isLoading, onSend }) {
  const [note, setNote] = useState('');
  return (
    <Popover placement="bottom-end" isLazy>
      {({ onClose }) => (
        <>
          <PopoverTrigger>
            <Button size="xs" variant="outline" colorScheme="orange" leftIcon={<FiX />} isLoading={isLoading} borderRadius="lg">
              Revise
            </Button>
          </PopoverTrigger>
          <PopoverContent w="260px">
            <PopoverArrow />
            <PopoverBody>
              <VStack align="stretch" spacing={2}>
                <Textarea size="sm" rows={3} autoFocus placeholder="What needs to change?" value={note} onChange={(e) => setNote(e.target.value)} />
                <Button
                  size="xs"
                  colorScheme="orange"
                  isDisabled={!note.trim()}
                  onClick={() => { onSend(note.trim()); setNote(''); onClose(); }}
                >
                  Send back for revision
                </Button>
              </VStack>
            </PopoverBody>
          </PopoverContent>
        </>
      )}
    </Popover>
  );
}

const KPI_PERIODS = [
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
  { key: 'year', label: 'Yearly' },
];

const DEFAULT_TARGETS = {
  completionRate: 80,
  onTimeSla: 85,
  avgCycleDays: 3,
  qualityRate: 90,
  pointsPerMember: 12,
};

const STORAGE_KEY = 'it-dept-kpi-targets-v1';

const loadTargets = (period) => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TARGETS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_TARGETS, ...(parsed[period] || {}) };
  } catch {
    return DEFAULT_TARGETS;
  }
};

const saveTargets = (period, targets) => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[period] = targets;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
};

function KpiCard({ title, actualLabel, targetLabel, pct, isMet, icon, color, helper }) {
  const cardBg = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const headingColor = useColorModeValue('gray.900', 'white');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');

  return (
    <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={3.5} boxShadow="xs">
      <Flex justify="space-between" align="flex-start" mb={2}>
        <HStack spacing={2}>
          <Flex
            boxSize="30px"
            borderRadius="lg"
            bg={`${color}.50`}
            color={`${color}.600`}
            _dark={{ bg: `${color}.900`, color: `${color}.300` }}
            align="center"
            justify="center"
          >
            <Icon as={icon} boxSize={3.5} />
          </Flex>
          <Text fontSize="11px" fontWeight="700" color={mutedColor}>{title}</Text>
        </HStack>
        <Badge colorScheme={isMet ? 'green' : 'orange'} variant="subtle" borderRadius="full" fontSize="9px" px={2}>
          {isMet ? 'On Target' : 'Below Target'}
        </Badge>
      </Flex>

      <HStack align="baseline" justify="space-between" mb={1.5}>
        <Text fontSize="xl" fontWeight="800" color={headingColor}>{actualLabel}</Text>
        <Text fontSize="11px" color={mutedColor} fontWeight="600">Target: {targetLabel}</Text>
      </HStack>

      <Progress
        value={Math.max(0, Math.min(100, pct))}
        size="xs"
        borderRadius="full"
        colorScheme={isMet ? 'green' : 'orange'}
        mb={1.5}
      />
      {helper && <Text fontSize="10px" color={mutedColor}>{helper}</Text>}
    </Box>
  );
}

export default function KPIView({
  tasks = [],
  reports = [],
  projects = [],
  users = [],
  permissions,
  fetchTasks,
}) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const token = currentUser?.token;

  const [period, setPeriod] = useState('month');
  const [targets, setTargets] = useState(() => loadTargets('month'));
  const [targetDrawerOpen, setTargetDrawerOpen] = useState(false);
  const [draftTargets, setDraftTargets] = useState(targets);
  const [inspectedUser, setInspectedUser] = useState(null);
  const [busyTaskId, setBusyTaskId] = useState(null);

  const cardBg = useColorModeValue('white', 'gray.800');
  const subtleBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const headingColor = useColorModeValue('gray.900', 'white');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');
  const drawerHeaderBg = useColorModeValue('#1a2e22', '#142319');
  const gridStroke = useColorModeValue('#e2e8f0', '#334155');
  const tooltipBg = useColorModeValue('#ffffff', '#1e293b');

  const canManage = Boolean(permissions?.canCreateTasks || permissions?.canDeleteTasks);

  const handlePeriodChange = (nextPeriod) => {
    setPeriod(nextPeriod);
    setTargets(loadTargets(nextPeriod));
  };

  const openTargetsDrawer = () => {
    setDraftTargets(targets);
    setTargetDrawerOpen(true);
  };

  const handleSaveTargets = () => {
    setTargets(draftTargets);
    saveTargets(period, draftTargets);
    setTargetDrawerOpen(false);
    toast({ title: 'Department KPI targets updated', status: 'success', duration: 2000 });
  };

  const teamUsers = useMemo(() => {
    const map = new Map();
    (users || []).filter(isActiveTeamMember).forEach((u) => {
      const name = displayName(u);
      if (name && !map.has(name)) map.set(name, u);
    });
    return Array.from(map.values()).sort((a, b) => displayName(a).localeCompare(displayName(b)));
  }, [users]);

  const deptMetrics = useMemo(() => {
    const scopedTasks = tasks.filter((t) => (
      isInTimeframe(t.updatedAt || t.completionDate || t.createdAt, period)
    ));
    const completed = scopedTasks.filter(isCompletedTask);
    const overdue = scopedTasks.filter(isOverdue);

    const completionRate = scopedTasks.length > 0
      ? Math.round((completed.length / scopedTasks.length) * 100)
      : 0;

    const completedWithDue = completed.filter((t) => t.endDate);
    const onTimeDone = completedWithDue.filter((t) => {
      const doneAt = new Date(t.updatedAt || t.completionDate || t.createdAt).getTime();
      const dueAt = new Date(t.endDate).getTime();
      return !Number.isNaN(doneAt) && !Number.isNaN(dueAt) && doneAt <= dueAt;
    });
    const onTimeSla = completedWithDue.length > 0
      ? Math.round((onTimeDone.length / completedWithDue.length) * 100)
      : (overdue.length === 0 ? 100 : Math.max(0, 100 - overdue.length * 15));

    const cycleSamples = completed
      .map((t) => {
        const s = new Date(t.startDate || t.createdAt).getTime();
        const e = new Date(t.updatedAt || t.completionDate || Date.now()).getTime();
        if (Number.isNaN(s) || Number.isNaN(e) || e < s) return null;
        return (e - s) / (1000 * 60 * 60 * 24);
      })
      .filter((v) => v !== null);
    const avgCycleDays = cycleSamples.length > 0
      ? Number((cycleSamples.reduce((a, b) => a + b, 0) / cycleSamples.length).toFixed(1))
      : 0;

    const reviewed = scopedTasks.filter((t) => ['submitted', 'approved', 'rejected', 'completed'].includes(t.workflowStatus));
    const rejected = scopedTasks.filter((t) => t.workflowStatus === 'rejected');
    const qualityRate = reviewed.length > 0
      ? Math.round(((reviewed.length - rejected.length) / reviewed.length) * 100)
      : 100;

    const scopedReports = reports.filter((r) => isInTimeframe(r.createdAt || r.date, period));
    const reportPoints = scopedReports.reduce((s, r) => s + (Number(r.points) || 0), 0);
    const taskPoints = completed.reduce((s, t) => s + (Number(t.featureCount) || 1), 0);
    const totalPoints = taskPoints + reportPoints;
    const memberCount = Math.max(1, teamUsers.length);
    const avgPointsPerMember = Number((totalPoints / memberCount).toFixed(1));

    const projectWork = scopedTasks.filter((t) => !isSideTask(t) && t.projectType !== 'external').length;
    const externalWork = scopedTasks.filter((t) => t.projectType === 'external').length;
    const sideWork = scopedTasks.filter(isSideTask).length;

    return {
      totalTasks: scopedTasks.length,
      completedCount: completed.length,
      overdueCount: overdue.length,
      completionRate,
      onTimeSla,
      avgCycleDays,
      qualityRate,
      totalPoints,
      avgPointsPerMember,
      workCategories: [
        { name: 'Project Tasks', count: projectWork, fill: '#2d6a4f' },
        { name: 'Support / Ext', count: externalWork, fill: '#2563eb' },
        { name: 'Side Tasks', count: sideWork, fill: '#d97706' },
        { name: 'Reports', count: scopedReports.length, fill: '#7c3aed' },
      ],
    };
  }, [tasks, reports, period, teamUsers.length]);

  const memberScorecards = useMemo(() => (
    teamUsers
      .map((u) => evaluateTeamMember(u, tasks, reports, period))
      .sort((a, b) => b.score - a.score)
  ), [teamUsers, tasks, reports, period]);

  const pendingReviewTasks = useMemo(() => (
    tasks.filter((t) => t.workflowStatus === 'submitted' || t.approvalStatus === 'pending_approval')
  ), [tasks]);

  const handleReviewAction = async (task, workflowStatus, note = '') => {
    setBusyTaskId(task._id);
    try {
      await axios.post(
        `${import.meta.env.VITE_API_URL}/api/it/${task._id}/workflow`,
        { workflowStatus, note },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      toast({
        title: workflowStatus === 'completed' ? 'Work approved & completed' : 'Revision requested',
        status: workflowStatus === 'completed' ? 'success' : 'info',
        duration: 2000,
      });
      await fetchTasks?.();
    } catch (err) {
      toast({ title: 'Action failed', description: err?.response?.data?.message, status: 'error' });
    } finally {
      setBusyTaskId(null);
    }
  };

  const exportDepartmentKpiCsv = () => {
    const rows = [
      ['IT Department KPI Report', KPI_PERIODS.find((p) => p.key === period)?.label || period],
      ['Completion Rate', `${deptMetrics.completionRate}%`, `Target ${targets.completionRate}%`],
      ['On-Time SLA', `${deptMetrics.onTimeSla}%`, `Target ${targets.onTimeSla}%`],
      ['Avg Cycle Time', `${deptMetrics.avgCycleDays} days`, `Target <= ${targets.avgCycleDays} days`],
      ['Quality Rate', `${deptMetrics.qualityRate}%`, `Target ${targets.qualityRate}%`],
      ['Total Output Points', deptMetrics.totalPoints, `Avg ${deptMetrics.avgPointsPerMember}/member`],
      [],
      ['Member', 'Role', 'Grade', 'Score', 'Completed', 'Total', 'On-Time SLA', 'Points', 'Target Attainment'],
      ...memberScorecards.map((m) => {
        const attainment = targets.pointsPerMember > 0
          ? Math.round((m.totalPoints / targets.pointsPerMember) * 100)
          : 0;
        return [
          `"${m.name}"`,
          `"${m.role}"`,
          m.gradeInfo.grade,
          m.score,
          m.completed.length,
          m.total,
          m.onTimeRate === null ? 'N/A' : `${m.onTimeRate}%`,
          m.totalPoints,
          `${attainment}%`,
        ];
      }),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `it_department_kpis_${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cyclePct = deptMetrics.avgCycleDays === 0
    ? 100
    : Math.min(100, Math.round((targets.avgCycleDays / deptMetrics.avgCycleDays) * 100));

  return (
    <Box>
      {/* Period & Target Controls */}
      <Flex bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={3} mb={4} gap={3} flexWrap="wrap" justify="space-between" align="center" boxShadow="xs">
        <HStack spacing={1} flexWrap="wrap">
          {KPI_PERIODS.map((p) => {
            const active = period === p.key;
            return (
              <Button
                key={p.key}
                size="xs"
                borderRadius="full"
                variant={active ? 'solid' : 'ghost'}
                bg={active ? '#2d6a4f' : undefined}
                color={active ? 'white' : mutedColor}
                _hover={active ? { bg: '#3a7d5c' } : undefined}
                onClick={() => handlePeriodChange(p.key)}
                fontWeight="700"
              >
                {p.label}
              </Button>
            );
          })}
        </HStack>

        <HStack spacing={2} flexWrap="wrap">
          {canManage && (
            <Button size="xs" variant="outline" leftIcon={<FiSliders />} borderRadius="lg" onClick={openTargetsDrawer}>
              Edit Targets
            </Button>
          )}
          <Button size="xs" variant="outline" leftIcon={<FiDownload />} borderRadius="lg" onClick={exportDepartmentKpiCsv}>
            Export KPI CSV
          </Button>
        </HStack>
      </Flex>

      {/* 5 Real Department KPI Cards */}
      <SimpleGrid columns={{ base: 1, sm: 2, lg: 3, xl: 5 }} spacing={3} mb={4}>
        <KpiCard
          title="Delivery Rate"
          actualLabel={`${deptMetrics.completionRate}%`}
          targetLabel={`${targets.completionRate}%`}
          pct={targets.completionRate > 0 ? (deptMetrics.completionRate / targets.completionRate) * 100 : 0}
          isMet={deptMetrics.completionRate >= targets.completionRate}
          icon={FiTarget}
          color="green"
          helper={`${deptMetrics.completedCount} of ${deptMetrics.totalTasks} tasks done`}
        />
        <KpiCard
          title="On-Time SLA"
          actualLabel={`${deptMetrics.onTimeSla}%`}
          targetLabel={`${targets.onTimeSla}%`}
          pct={targets.onTimeSla > 0 ? (deptMetrics.onTimeSla / targets.onTimeSla) * 100 : 0}
          isMet={deptMetrics.onTimeSla >= targets.onTimeSla}
          icon={FiCheckCircle}
          color="teal"
          helper={`${deptMetrics.overdueCount} currently overdue`}
        />
        <KpiCard
          title="Avg Cycle Time"
          actualLabel={`${deptMetrics.avgCycleDays}d`}
          targetLabel={`≤ ${targets.avgCycleDays}d`}
          pct={cyclePct}
          isMet={deptMetrics.avgCycleDays <= targets.avgCycleDays}
          icon={FiClock}
          color="blue"
          helper="Start to completion average"
        />
        <KpiCard
          title="Quality Rate"
          actualLabel={`${deptMetrics.qualityRate}%`}
          targetLabel={`${targets.qualityRate}%`}
          pct={targets.qualityRate > 0 ? (deptMetrics.qualityRate / targets.qualityRate) * 100 : 0}
          isMet={deptMetrics.qualityRate >= targets.qualityRate}
          icon={FiAward}
          color="purple"
          helper="First-pass approval without rework"
        />
        <KpiCard
          title="Output / Member"
          actualLabel={`${deptMetrics.avgPointsPerMember} pts`}
          targetLabel={`${targets.pointsPerMember} pts`}
          pct={targets.pointsPerMember > 0 ? (deptMetrics.avgPointsPerMember / targets.pointsPerMember) * 100 : 0}
          isMet={deptMetrics.avgPointsPerMember >= targets.pointsPerMember}
          icon={FiTrendingUp}
          color="orange"
          helper={`${deptMetrics.totalPoints} total dept points`}
        />
      </SimpleGrid>

      {/* Work Category Distribution + Pending Approvals */}
      <SimpleGrid columns={{ base: 1, lg: 3 }} spacing={3.5} mb={4}>
        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={4} boxShadow="xs">
          <Heading size="xs" textTransform="uppercase" letterSpacing="0.04em" color={headingColor} mb={3}>
            Real Work Mix
          </Heading>
          <Box h="180px" w="100%">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptMetrics.workCategories} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <RechartsTooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderRadius: '8px',
                    border: 'none',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                    fontSize: '11px',
                  }}
                />
                <Bar dataKey="count" radius={[5, 5, 0, 0]} barSize={28}>
                  {deptMetrics.workCategories.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Box>
        </Box>

        <Box gridColumn={{ lg: 'span 2' }} bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={4} boxShadow="xs">
          <Flex justify="space-between" align="center" mb={3}>
            <Heading size="xs" textTransform="uppercase" letterSpacing="0.04em" color={headingColor}>
              Submitted Work Awaiting Review ({pendingReviewTasks.length})
            </Heading>
            <Badge colorScheme={pendingReviewTasks.length > 0 ? 'orange' : 'green'} borderRadius="full" fontSize="10px">
              {pendingReviewTasks.length > 0 ? 'Action needed' : 'All caught up'}
            </Badge>
          </Flex>

          {pendingReviewTasks.length === 0 ? (
            <Flex py={10} justify="center" align="center" bg={subtleBg} borderRadius="lg">
              <Text fontSize="xs" color={mutedColor}>No tasks or tickets are waiting for manager approval.</Text>
            </Flex>
          ) : (
            <VStack align="stretch" spacing={2} maxH="190px" overflowY="auto">
              {pendingReviewTasks.map((task) => (
                <HStack key={task._id} justify="space-between" p={2.5} borderRadius="lg" border="1px solid" borderColor={borderColor} gap={2}>
                  <Box minW={0}>
                    <Text fontSize="xs" fontWeight="700" noOfLines={1}>{getTaskTitle(task)}</Text>
                    <Text fontSize="10px" color={mutedColor}>
                      {(task.assignedTo || []).join(', ') || task.taskLeader || 'Unassigned'}
                      {task.endDate ? ` • Due ${formatDate(task.endDate)}` : ''}
                    </Text>
                  </Box>
                  {canManage && (
                    <HStack spacing={1.5} flexShrink={0}>
                      <Button
                        size="xs"
                        bg="#2d6a4f"
                        color="white"
                        _hover={{ bg: '#3a7d5c' }}
                        leftIcon={<FiCheck />}
                        isLoading={busyTaskId === task._id}
                        onClick={() => handleReviewAction(task, 'completed')}
                        borderRadius="lg"
                      >
                        Approve
                      </Button>
                      <ReviseButton
                        isLoading={busyTaskId === task._id}
                        onSend={(note) => handleReviewAction(task, 'rejected', note)}
                      />
                    </HStack>
                  )}
                </HStack>
              ))}
            </VStack>
          )}
        </Box>
      </SimpleGrid>

      {/* Team KPI Attainment Leaderboard */}
      <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" overflow="hidden" boxShadow="xs">
        <Flex justify="space-between" align="center" px={4} py={3} borderBottom="1px solid" borderColor={borderColor}>
          <Heading size="xs" textTransform="uppercase" letterSpacing="0.04em" color={headingColor}>
            Individual KPI Attainment ({memberScorecards.length})
          </Heading>
          <Text fontSize="11px" color={mutedColor}>Click any member for full history & evaluation</Text>
        </Flex>
        <TableContainer>
          <Table size="sm">
            <Thead>
              <Tr>
                <Th>Member</Th>
                <Th>Grade</Th>
                <Th isNumeric>Done / Total</Th>
                <Th isNumeric>On-Time SLA</Th>
                <Th isNumeric>Points</Th>
                <Th>Target Attainment</Th>
                <Th isNumeric>Index</Th>
              </Tr>
            </Thead>
            <Tbody>
              {memberScorecards.length === 0 ? (
                <Tr><Td colSpan={7} textAlign="center" py={8} color={mutedColor} fontSize="xs">No IT team members found.</Td></Tr>
              ) : memberScorecards.map((m) => {
                const attainment = targets.pointsPerMember > 0
                  ? Math.min(150, Math.round((m.totalPoints / targets.pointsPerMember) * 100))
                  : 0;
                return (
                  <Tr key={m.name} _hover={{ bg: rowHover }} cursor="pointer" onClick={() => setInspectedUser(m.user)}>
                    <Td>
                      <HStack spacing={2}>
                        <Avatar size="xs" name={m.name} getInitials={() => initialsFor(m.name)} bg="#2d6a4f" color="white" />
                        <Box>
                          <Text fontWeight="700" fontSize="13px">{m.name}</Text>
                          <Text fontSize="10px" color={mutedColor}>{m.role}</Text>
                        </Box>
                      </HStack>
                    </Td>
                    <Td>
                      <Badge colorScheme={m.gradeInfo.color} borderRadius="full" fontSize="10px" px={2}>
                        {m.gradeInfo.grade}
                      </Badge>
                    </Td>
                    <Td isNumeric fontSize="xs" fontWeight="700">{m.completed.length}/{m.total}</Td>
                    <Td isNumeric fontSize="xs" fontWeight="600">
                      {m.onTimeRate === null ? '—' : `${m.onTimeRate}%`}
                    </Td>
                    <Td isNumeric fontSize="xs" fontWeight="700">{m.totalPoints} pts</Td>
                    <Td minW="140px">
                      <HStack spacing={2}>
                        <Progress
                          value={Math.min(100, attainment)}
                          size="xs"
                          borderRadius="full"
                          colorScheme={attainment >= 100 ? 'green' : attainment >= 60 ? 'teal' : 'orange'}
                          flex={1}
                        />
                        <Text fontSize="xs" fontWeight="700" minW="36px" textAlign="right">{attainment}%</Text>
                      </HStack>
                    </Td>
                    <Td isNumeric fontWeight="800" fontSize="xs">{m.score}</Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </TableContainer>
      </Box>

      {/* Edit Department Targets Drawer */}
      <Drawer isOpen={targetDrawerOpen} onClose={() => setTargetDrawerOpen(false)} placement="right" size={{ base: 'full', sm: 'sm' }}>
        <DrawerOverlay bg="blackAlpha.500" backdropFilter="blur(2px)" />
        <DrawerContent>
          <DrawerHeader bg={drawerHeaderBg} color="white" py={3.5} px={5}>
            <DrawerCloseButton color="whiteAlpha.800" top={3} right={3} size="sm" />
            <Text fontSize="sm" fontWeight="700">Department KPI Targets ({KPI_PERIODS.find((p) => p.key === period)?.label})</Text>
            <Text fontSize="11px" color="whiteAlpha.700">Set measurable benchmarks for your IT team</Text>
          </DrawerHeader>
          <DrawerBody p={4}>
            <Stack spacing={3.5}>
              {[
                { key: 'completionRate', label: 'Target Delivery Rate (%)', min: 10, max: 100 },
                { key: 'onTimeSla', label: 'Target On-Time SLA (%)', min: 10, max: 100 },
                { key: 'avgCycleDays', label: 'Max Avg Cycle Time (days)', min: 1, max: 60 },
                { key: 'qualityRate', label: 'Target Quality / Approval Rate (%)', min: 10, max: 100 },
                { key: 'pointsPerMember', label: 'Target Output Points / Member', min: 1, max: 200 },
              ].map((field) => (
                <FormControl key={field.key}>
                  <FormLabel fontSize="xs" fontWeight="600" mb={1}>{field.label}</FormLabel>
                  <NumberInput
                    size="sm"
                    min={field.min}
                    max={field.max}
                    value={draftTargets[field.key]}
                    onChange={(_, val) => setDraftTargets((prev) => ({ ...prev, [field.key]: Number.isNaN(val) ? field.min : val }))}
                  >
                    <NumberInputField borderRadius="lg" />
                    <NumberInputStepper>
                      <NumberIncrementStepper />
                      <NumberDecrementStepper />
                    </NumberInputStepper>
                  </NumberInput>
                </FormControl>
              ))}
            </Stack>
          </DrawerBody>
          <DrawerFooter borderTop="1px solid" borderColor={borderColor} px={5} py={3}>
            <Button size="sm" variant="ghost" mr={2} onClick={() => setTargetDrawerOpen(false)}>Cancel</Button>
            <Button size="sm" bg="#2d6a4f" color="white" _hover={{ bg: '#3a7d5c' }} onClick={handleSaveTargets} borderRadius="lg">
              Save targets
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {inspectedUser && (
        <TeamMemberDetailDrawer
          user={inspectedUser}
          tasks={tasks}
          reports={reports}
          projects={projects}
          initialTimeframe={period}
          onClose={() => setInspectedUser(null)}
        />
      )}
    </Box>
  );
}
