import React, { useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  Select,
  SimpleGrid,
  Table,
  TableContainer,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tooltip as ChakraTooltip,
  Tr,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiDownload, FiInfo } from 'react-icons/fi';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import * as XLSX from 'xlsx';
import { useUserStore } from '../../../store/user';
import { itRoleLabel } from '../utils/itSpecialties';
import IssueTypeIcon from './IssueTypeIcon';
import {
  KANBAN_COLUMNS,
  PRIORITY_META,
  formatDate,
  getColumnForTask,
  getTaskTitle,
  isCompletedTask,
  isOverdue,
} from '../utils/itProject';
import {
  ISSUE_TYPE_LIST,
  buildBurndown,
  buildCreatedVsResolved,
  buildVelocity,
  buildProjectWorkload,
  formatHours,
  getIssueKey,
  getLoggedHours,
  getResolvedTime,
  idOf,
  sumPoints,
} from '../utils/itIssue';

// Validated 2-slot palette (light: #2563eb/#16a34a; dark: #3b82f6/#16a34a).
const useSeriesColors = () => ({
  a: useColorModeValue('#2563eb', '#3b82f6'),
  b: '#16a34a',
  ref: useColorModeValue('#a0aec0', '#718096'),
  grid: useColorModeValue('#edf2f7', 'rgba(255,255,255,0.06)'),
  axis: useColorModeValue('#718096', '#a0aec0'),
});

function Card({ title, hint, right, children }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Box bg={bg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
      <Flex justify="space-between" align="center" mb={3} gap={2}>
        <HStack spacing={1.5}>
          <Text fontSize="14px" fontWeight="700">{title}</Text>
          {hint && (
            <ChakraTooltip label={hint} hasArrow>
              <span><Icon as={FiInfo} color={muted} boxSize={3.5} /></span>
            </ChakraTooltip>
          )}
        </HStack>
        {right}
      </Flex>
      {children}
    </Box>
  );
}

function StatTile({ label, value, sub, tone }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Box bg={bg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
      <Text fontSize="12px" color={muted} fontWeight="600">{label}</Text>
      <Text fontSize="2xl" fontWeight="800" color={tone}>{value}</Text>
      {sub && <Text fontSize="11px" color={muted}>{sub}</Text>}
    </Box>
  );
}

const tooltipStyle = (bg, border) => ({
  contentStyle: { background: bg, border: `1px solid ${border}`, borderRadius: 8, fontSize: 12 },
  labelStyle: { fontWeight: 700 },
});

export default function ProjectReportsPanel({ project, sprints = [], tasks = [] }) {
  const colors = useSeriesColors();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const warnBg = useColorModeValue('orange.50', 'whiteAlpha.100');
  const tipBg = useColorModeValue('#ffffff', '#1a202c');
  const tipBorder = useColorModeValue('#e2e8f0', '#4a5568');
  const tip = tooltipStyle(tipBg, tipBorder);

  const projectTasks = useMemo(() => (
    tasks.filter((t) => t.taskKind !== 'quick' && idOf(t.project) === idOf(project._id) && t.issueType !== 'epic')
  ), [tasks, project._id]);

  const reportableSprints = useMemo(() => (
    sprints.filter((s) => s.status !== 'planned').sort((a, b) => new Date(b.startDate || 0) - new Date(a.startDate || 0))
  ), [sprints]);
  const [sprintId, setSprintId] = useState('');
  const selectedSprint = reportableSprints.find((s) => idOf(s._id) === sprintId)
    || reportableSprints.find((s) => s.status === 'active')
    || reportableSprints[0]
    || null;

  const sprintTasks = useMemo(() => {
    if (!selectedSprint) return [];
    const inSprint = projectTasks.filter((t) => idOf(t.sprint) === idOf(selectedSprint._id));
    if (selectedSprint.status !== 'completed') return inSprint;
    // For completed sprints, include issues finished in the sprint even if
    // they have since moved on.
    const doneIds = new Set((selectedSprint.completedIssueIds || []).map(idOf));
    const extra = projectTasks.filter((t) => doneIds.has(idOf(t._id)) && !inSprint.includes(t));
    return [...inSprint, ...extra];
  }, [projectTasks, selectedSprint]);

  const burndown = useMemo(() => buildBurndown(selectedSprint, sprintTasks), [selectedSprint, sprintTasks]);
  const velocity = useMemo(() => buildVelocity(sprints, projectTasks), [sprints, projectTasks]);
  const createdResolved = useMemo(() => buildCreatedVsResolved(projectTasks, 30), [projectTasks]);
  const { users: allUsers, currentUser } = useUserStore();
  const viewerIsManager = itRoleLabel(currentUser?.role) === 'IT Manager';
  const wl = useMemo(() => {
    const result = buildProjectWorkload(projectTasks, Array.isArray(allUsers) ? allUsers : [], project.members || []);
    // The Team Leader never sees the IT Manager's row.
    if (!viewerIsManager) {
      const notManager = (r) => itRoleLabel(r.role) !== 'IT Manager';
      result.active = result.active.filter(notManager);
      result.gone = result.gone.filter(notManager);
      result.outside = result.outside.filter(notManager);
    }
    return result;
  }, [projectTasks, allUsers, project.members, viewerIsManager]);
  const workload = useMemo(() => [...wl.active, ...(wl.unassigned ? [wl.unassigned] : []), ...wl.outside, ...wl.gone], [wl]);

  const stats = useMemo(() => {
    const done = projectTasks.filter(isCompletedTask);
    const cycleTimes = done
      .map((t) => {
        const resolved = getResolvedTime(t);
        const created = t.createdAt ? new Date(t.createdAt).getTime() : null;
        return resolved && created ? (resolved - created) / (24 * 60 * 60 * 1000) : null;
      })
      .filter((v) => v !== null && v >= 0);
    const avgCycle = cycleTimes.length ? cycleTimes.reduce((a, b) => a + b, 0) / cycleTimes.length : null;
    const avgVelocity = velocity.length ? Math.round(velocity.reduce((s, v) => s + v.completed, 0) / velocity.length) : null;
    return {
      total: projectTasks.length,
      done: done.length,
      pct: projectTasks.length ? Math.round((done.length / projectTasks.length) * 100) : 0,
      openBugs: projectTasks.filter((t) => t.issueType === 'bug' && !isCompletedTask(t)).length,
      overdue: projectTasks.filter(isOverdue).length,
      unestimated: projectTasks.filter((t) => !isCompletedTask(t) && (t.storyPoints === null || t.storyPoints === undefined)).length,
      avgCycle,
      avgVelocity,
      hours: projectTasks.reduce((s, t) => s + getLoggedHours(t), 0),
    };
  }, [projectTasks, velocity]);

  const byType = useMemo(() => ISSUE_TYPE_LIST.filter((t) => t.value !== 'epic').map((type) => {
    const list = projectTasks.filter((t) => (t.issueType || 'task') === type.value);
    return { type, total: list.length, open: list.filter((t) => !isCompletedTask(t)).length };
  }), [projectTasks]);

  const exportExcel = () => {
    const sprintName = new Map(sprints.map((s) => [idOf(s._id), s.name]));
    const rows = projectTasks.map((t) => ({
      Key: getIssueKey(t),
      Type: t.issueType || 'task',
      Summary: getTaskTitle(t),
      Status: KANBAN_COLUMNS.find((c) => c.key === getColumnForTask(t))?.label,
      Priority: (PRIORITY_META[t.priority] || PRIORITY_META.normal).label,
      'Story points': t.storyPoints ?? '',
      Sprint: t.sprint ? sprintName.get(idOf(t.sprint)) || '' : 'Backlog',
      Assignees: (t.assignedTo || []).join(', '),
      Labels: (t.labels || []).join(', '),
      'Start date': t.startDate ? formatDate(t.startDate) : '',
      'Due date': t.endDate ? formatDate(t.endDate) : '',
      'Estimate (h)': t.estimateHours ?? '',
      'Logged (h)': getLoggedHours(t),
      Overdue: isOverdue(t) ? 'Yes' : '',
      Created: t.createdAt ? new Date(t.createdAt).toLocaleDateString() : '',
      Resolved: t.resolvedAt ? new Date(t.resolvedAt).toLocaleDateString() : '',
    }));
    const velocityRows = velocity.map((v) => ({ Sprint: v.name, Committed: v.committed, Completed: v.completed }));
    const STATUS = { active: 'Active', outside: 'Outside IT', inactive: 'Inactive / resigned', unknown: 'No account', unassigned: '' };
    const workloadRows = workload.map((w) => ({
      Person: w.name,
      Status: STATUS[w.status] || '',
      'On project team': w.status === 'active' ? (w.onTeam ? 'Yes' : 'No') : '',
      'Open issues': w.open,
      'In progress': w.inProgress,
      Overdue: w.overdue,
      'Open points': w.openPoints,
      Done: w.done,
      'Logged hours': w.hours,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Issues');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(velocityRows.length ? velocityRows : [{ Sprint: 'No completed sprints' }]), 'Velocity');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(workloadRows), 'Workload');
    XLSX.writeFile(wb, `${project.key || project.name}-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const axisProps = { tick: { fontSize: 11, fill: colors.axis }, axisLine: false, tickLine: false };

  return (
    <Box>
      <Flex justify="space-between" align="center" mb={4} gap={2} flexWrap="wrap">
        <Text fontSize="sm" color={muted}>Live figures from this project&apos;s issues, sprints and work logs.</Text>
        <Button size="sm" leftIcon={<FiDownload />} variant="outline" onClick={exportExcel} borderRadius="lg">
          Export to Excel
        </Button>
      </Flex>

      <SimpleGrid columns={{ base: 2, md: 3, xl: 6 }} spacing={3} mb={4}>
        <StatTile label="Completion" value={`${stats.pct}%`} sub={`${stats.done} of ${stats.total} issues done`} />
        <StatTile label="Avg velocity" value={stats.avgVelocity ?? '—'} sub={stats.avgVelocity !== null ? 'per sprint (last 8)' : 'complete a sprint first'} />
        <StatTile label="Avg cycle time" value={stats.avgCycle !== null ? `${stats.avgCycle.toFixed(1)}d` : '—'} sub="created → done" />
        <StatTile label="Open bugs" value={stats.openBugs} tone={stats.openBugs ? 'red.500' : undefined} sub="bug issues not done" />
        <StatTile label="Overdue" value={stats.overdue} tone={stats.overdue ? 'orange.500' : undefined} sub="past due date" />
        <StatTile label="Time logged" value={formatHours(stats.hours)} sub={`${stats.unestimated} open issue(s) unestimated`} />
      </SimpleGrid>

      <SimpleGrid columns={{ base: 1, xl: 2 }} spacing={4} mb={4}>
        <Card
          title="Sprint burndown"
          hint="Remaining work each day versus the ideal straight line. Uses story points when the sprint has estimates, otherwise issue count."
          right={reportableSprints.length > 0 && (
            <Select size="xs" w="180px" value={selectedSprint ? idOf(selectedSprint._id) : ''} onChange={(e) => setSprintId(e.target.value)}>
              {reportableSprints.map((s) => <option key={s._id} value={s._id}>{s.name}{s.status === 'active' ? ' (active)' : ''}</option>)}
            </Select>
          )}
        >
          {!selectedSprint || burndown.data.length === 0 ? (
            <Text fontSize="sm" color={muted} py={10} textAlign="center">Start a sprint with start and end dates to see its burndown.</Text>
          ) : (
            <>
              <Text fontSize="11px" color={muted} mb={1}>{burndown.total} {burndown.unit} committed</Text>
              <Box h="240px">
                <ResponsiveContainer>
                  <LineChart data={burndown.data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke={colors.grid} vertical={false} />
                    <XAxis dataKey="day" {...axisProps} interval="preserveStartEnd" minTickGap={20} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <Tooltip {...tip} />
                    <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
                    <Line type="linear" dataKey="ideal" name="Ideal" stroke={colors.ref} strokeDasharray="5 4" strokeWidth={2} dot={false} />
                    <Line type="stepAfter" dataKey="remaining" name={`Remaining ${burndown.unit}`} stroke={colors.a} strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </Box>
            </>
          )}
        </Card>

        <Card title="Velocity" hint="Committed (at sprint start) versus completed work for the last completed sprints.">
          {velocity.length === 0 ? (
            <Text fontSize="sm" color={muted} py={10} textAlign="center">Complete a sprint to start tracking velocity.</Text>
          ) : (
            <Box h="258px">
              <ResponsiveContainer>
                <BarChart data={velocity} margin={{ top: 8, right: 12, left: -16, bottom: 0 }} barGap={2}>
                  <CartesianGrid stroke={colors.grid} vertical={false} />
                  <XAxis dataKey="name" {...axisProps} />
                  <YAxis {...axisProps} allowDecimals={false} />
                  <Tooltip {...tip} cursor={{ fill: colors.grid }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="committed" name="Committed" fill={colors.a} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="completed" name="Completed" fill={colors.b} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </Box>
          )}
        </Card>

        <Card title="Created vs resolved (30 days)" hint="If created stays above resolved, the backlog is growing faster than the team closes it.">
          <Box h="240px">
            <ResponsiveContainer>
              <LineChart data={createdResolved} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={colors.grid} vertical={false} />
                <XAxis dataKey="day" {...axisProps} interval="preserveStartEnd" minTickGap={24} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip {...tip} />
                <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="created" name="Created" stroke={colors.a} strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="resolved" name="Resolved" stroke={colors.b} strokeWidth={2} strokeDasharray="6 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </Box>
        </Card>

        <Card title="Issues by type">
          <VStackTypes byType={byType} muted={muted} />
        </Card>
      </SimpleGrid>

      <Card title="Team workload" hint="Open and finished issues per person in this project. People who are inactive or resigned are listed separately so their open work can be reassigned.">
        {wl.reassignCount > 0 && (
          <HStack bg={warnBg} borderRadius="md" px={3} py={2} mb={3} fontSize="13px" spacing={2}>
            <Icon as={FiAlertTriangle} color="orange.400" />
            <Text>
              <Text as="span" fontWeight="700">{wl.reassignCount} open issue{wl.reassignCount === 1 ? ' is' : 's are'}</Text> still assigned to people who are no longer active. Reassign them from the List view.
            </Text>
          </HStack>
        )}
        {wl.outsideCount > 0 && (
          <HStack bg={warnBg} borderRadius="md" px={3} py={2} mb={3} fontSize="13px" spacing={2}>
            <Icon as={FiInfo} color="orange.400" />
            <Text>
              <Text as="span" fontWeight="700">{wl.outsideCount} open issue{wl.outsideCount === 1 ? ' is' : 's are'}</Text> assigned to people outside the IT team. Keep them if that is intended (e.g. a sign-off), otherwise reassign.
            </Text>
          </HStack>
        )}
        <TableContainer>
          <Table size="sm">
            <Thead>
              <Tr>
                <Th>Person</Th>
                <Th isNumeric>Open issues</Th>
                <Th isNumeric>In progress</Th>
                <Th isNumeric>Overdue</Th>
                <Th isNumeric>Open points</Th>
                <Th isNumeric>Done</Th>
                <Th isNumeric>Logged</Th>
                <Th w="24%">Load</Th>
              </Tr>
            </Thead>
            <Tbody>
              {workload.length === 0 && (
                <Tr><Td colSpan={8} textAlign="center" color={muted}>No issues in this project yet.</Td></Tr>
              )}
              {workload.map((w, i) => {
                const max = Math.max(...workload.map((x) => x.open), 1);
                const gone = w.status === 'inactive' || w.status === 'unknown';
                const firstGone = gone && (i === 0 || !['inactive', 'unknown'].includes(workload[i - 1].status));
                const firstOutside = w.status === 'outside' && (i === 0 || workload[i - 1].status !== 'outside');
                return (
                  <React.Fragment key={w.key}>
                    {firstOutside && (
                      <Tr><Td colSpan={8} pt={4} fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" letterSpacing="0.06em">Outside the IT team</Td></Tr>
                    )}
                    {firstGone && (
                      <Tr><Td colSpan={8} pt={4} fontSize="11px" fontWeight="700" color={muted} textTransform="uppercase" letterSpacing="0.06em">No longer active</Td></Tr>
                    )}
                    <Tr opacity={gone ? 0.75 : 1}>
                      <Td>
                        <HStack spacing={2}>
                          <Text fontWeight="600" fontStyle={w.status === 'unassigned' ? 'italic' : 'normal'}>{w.name}</Text>
                          {w.status === 'inactive' && <Badge colorScheme="gray" fontSize="9px">inactive</Badge>}
                          {w.status === 'outside' && <Badge colorScheme="purple" variant="subtle" fontSize="9px">{w.role || 'other department'}</Badge>}
                          {w.status === 'unknown' && <Badge colorScheme="gray" fontSize="9px">no account</Badge>}
                          {w.status === 'active' && wl.hasTeam && !w.onTeam && (
                            <ChakraTooltip label="Has issues here but is not on the project team (Manage team)"><Badge colorScheme="orange" variant="subtle" fontSize="9px">not on team</Badge></ChakraTooltip>
                          )}
                        </HStack>
                      </Td>
                      <Td isNumeric color={gone && w.open ? 'orange.400' : undefined} fontWeight={gone && w.open ? '700' : undefined}>{w.open}</Td>
                      <Td isNumeric>{w.inProgress}</Td>
                      <Td isNumeric color={w.overdue ? 'red.400' : undefined}>{w.overdue}</Td>
                      <Td isNumeric>{w.openPoints}</Td>
                      <Td isNumeric>{w.done}</Td>
                      <Td isNumeric>{formatHours(w.hours)}</Td>
                      <Td>
                        <Box h="8px" bg={colors.grid} borderRadius="full">
                          <Box h="100%" w={`${(w.open / max) * 100}%`} bg={gone ? 'orange.300' : colors.a} borderRadius="full" />
                        </Box>
                      </Td>
                    </Tr>
                  </React.Fragment>
                );
              })}
            </Tbody>
          </Table>
        </TableContainer>
      </Card>

      {sprintTasks.length > 0 && selectedSprint && (
        <Box mt={4}>
          <Card title={`Sprint report: ${selectedSprint.name}`} right={<Badge colorScheme={selectedSprint.status === 'active' ? 'blue' : 'green'}>{selectedSprint.status}</Badge>}>
            <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3} mb={3}>
              <StatTile label="Committed" value={selectedSprint.committedCount || sprintTasks.length} sub={`${selectedSprint.committedPoints || sumPoints(sprintTasks)} pts`} />
              <StatTile label="Completed" value={sprintTasks.filter(isCompletedTask).length} sub={`${sumPoints(sprintTasks.filter(isCompletedTask))} pts`} tone="green.500" />
              <StatTile label="Not completed" value={sprintTasks.filter((t) => !isCompletedTask(t)).length} tone="orange.500" />
              <StatTile label="Goal" value={selectedSprint.goal ? '✓' : '—'} sub={selectedSprint.goal || 'No goal set'} />
            </SimpleGrid>
          </Card>
        </Box>
      )}
    </Box>
  );
}

function VStackTypes({ byType, muted }) {
  const max = Math.max(...byType.map((t) => t.total), 1);
  const track = useColorModeValue('#edf2f7', 'rgba(255,255,255,0.06)');
  return (
    <Box>
      {byType.map(({ type, total, open }) => (
        <Flex key={type.value} align="center" gap={3} mb={3}>
          <HStack w="130px" spacing={2}>
            <IssueTypeIcon type={type.value} size={16} withTooltip={false} />
            <Text fontSize="13px" fontWeight="600">{type.label}</Text>
          </HStack>
          <Box flex={1} h="10px" bg={track} borderRadius="full">
            <Box h="100%" w={`${(total / max) * 100}%`} bg={type.color} borderRadius="full" />
          </Box>
          <Text fontSize="12px" w="110px" textAlign="right" color={muted}>
            <b>{total}</b> total · {open} open
          </Text>
        </Flex>
      ))}
    </Box>
  );
}
