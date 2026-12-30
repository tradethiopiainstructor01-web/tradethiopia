import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  CircularProgress,
  CircularProgressLabel,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerHeader,
  DrawerOverlay,
  Flex,
  HStack,
  Icon,
  Input,
  InputGroup,
  InputLeftElement,
  Progress,
  SimpleGrid,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  FiAward,
  FiCalendar,
  FiDownload,
  FiMail,
  FiSearch,
  FiShield,
} from 'react-icons/fi';
import {
  KANBAN_COLUMNS,
  PRIORITY_META,
  formatDate,
  getColumnForTask,
  getTaskTitle,
  initialsFor,
  isCompletedTask,
  isOverdue,
} from '../utils/itProject';
import {
  TIMEFRAMES,
  buildMemberTrendSeries,
  evaluateTeamMember,
} from '../utils/itTeamMetrics';
import GithubActivity from './GithubActivity';
import AwardsPanel from './AwardsPanel';
import { useUserStore } from '../../../store/user';
import { itRoleLabel } from '../utils/itSpecialties';

export default function TeamMemberDetailDrawer({
  user,
  tasks = [],
  reports = [],
  projects = [],
  initialTimeframe = 'month',
  onClose,
}) {
  const [timeframe, setTimeframe] = useState(initialTimeframe);
  const { currentUser } = useUserStore();
  const viewerRole = itRoleLabel(currentUser?.role);
  // Manager or Team Leader can link anyone's GitHub username; others only their own.
  const canEditGithub = Boolean(user) && (
    viewerRole === 'IT Manager'
    || (viewerRole === 'IT Team Leader' && itRoleLabel(user.role) !== 'IT Manager')
    || String(currentUser?._id || '') === String(user._id || '')
  );
  const [taskFilter, setTaskFilter] = useState('all');
  const [taskSearch, setTaskSearch] = useState('');

  const headerBg = useColorModeValue('#1a2e22', '#142319');
  const cardBg = useColorModeValue('white', 'gray.800');
  const subtleBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const headingColor = useColorModeValue('gray.900', 'white');
  const gridStroke = useColorModeValue('#e2e8f0', '#334155');
  const tooltipBg = useColorModeValue('#ffffff', '#1e293b');

  const projectNameById = useMemo(() => {
    const map = new Map();
    projects.forEach((p) => map.set(String(p._id), p.name));
    return map;
  }, [projects]);

  const metrics = useMemo(
    () => (user ? evaluateTeamMember(user, tasks, reports, timeframe) : null),
    [user, tasks, reports, timeframe],
  );

  const trendSeries = useMemo(
    () => (metrics ? buildMemberTrendSeries(metrics.allOwnedTasks, timeframe) : []),
    [metrics, timeframe],
  );

  const filteredTasks = useMemo(() => {
    if (!metrics) return [];
    const q = taskSearch.trim().toLowerCase();
    return metrics.scopedTasks
      .filter((t) => {
        if (taskFilter === 'active' && isCompletedTask(t)) return false;
        if (taskFilter === 'completed' && !isCompletedTask(t)) return false;
        if (taskFilter === 'overdue' && !isOverdue(t)) return false;
        if (q && !getTaskTitle(t).toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
  }, [metrics, taskFilter, taskSearch]);

  if (!user || !metrics) return null;

  const exportCsv = () => {
    const rows = [
      ['Member', metrics.name],
      ['Role', metrics.role],
      ['Timeframe', TIMEFRAMES.find((t) => t.key === timeframe)?.label || timeframe],
      ['Performance Score', `${metrics.score}/100 (${metrics.gradeInfo.grade} - ${metrics.gradeInfo.label})`],
      ['Completion Rate', `${metrics.completionRate}%`],
      ['On-Time SLA', metrics.onTimeRate === null ? 'N/A' : `${metrics.onTimeRate}%`],
      ['Total Points', metrics.totalPoints],
      [],
      ['Task', 'Project', 'Priority', 'Status', 'Due Date'],
      ...metrics.scopedTasks.map((t) => {
        const pid = t.project?._id || t.project;
        const pName = pid ? (projectNameById.get(String(pid)) || '') : 'General';
        const col = KANBAN_COLUMNS.find((c) => c.key === getColumnForTask(t))?.label || '';
        return [
          `"${getTaskTitle(t).replace(/"/g, '""')}"`,
          `"${pName.replace(/"/g, '""')}"`,
          t.priority || 'normal',
          col,
          t.endDate ? new Date(t.endDate).toISOString().slice(0, 10) : '',
        ];
      }),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${metrics.name.replace(/\s+/g, '_').toLowerCase()}_${timeframe}_evaluation.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pillars = [
    { label: 'Completion Rate', weight: '35%', value: metrics.completionRate, detail: `${metrics.completed.length}/${metrics.total} tasks`, color: 'green' },
    { label: 'On-Time SLA', weight: '30%', value: metrics.effectiveSla ?? 0, detail: metrics.onTimeRate === null ? 'No due-dated work finished yet (not scored)' : `${metrics.onTimeRate}% on time`, color: 'teal' },
    { label: 'Output & Points', weight: '20%', value: metrics.outputScore, detail: `${metrics.totalPoints} pts earned`, color: 'blue' },
    { label: 'Priority Execution', weight: '15%', value: metrics.priorityRate, detail: 'High/Urgent delivery', color: 'purple' },
  ];

  return (
    <Drawer isOpen={Boolean(user)} onClose={onClose} placement="right" size={{ base: 'full', md: 'lg' }}>
      <DrawerOverlay bg="blackAlpha.500" backdropFilter="blur(2px)" />
      <DrawerContent>
        <DrawerHeader bg={headerBg} color="white" py={3.5} px={5}>
          <DrawerCloseButton color="whiteAlpha.800" top={3} right={3} size="sm" />
          <Flex justify="space-between" align="center" pr={8} gap={3}>
            <HStack spacing={3} minW={0}>
              <Avatar size="sm" name={metrics.name} getInitials={() => initialsFor(metrics.name)} bg="#2d6a4f" color="white" />
              <Box minW={0}>
                <HStack spacing={2}>
                  <Text fontSize="sm" fontWeight="700" noOfLines={1}>{metrics.name}</Text>
                  <Badge colorScheme={metrics.gradeInfo.color} borderRadius="full" fontSize="10px" px={2}>
                    {metrics.gradeInfo.grade} • {metrics.gradeInfo.label}
                  </Badge>
                </HStack>
                <Text fontSize="11px" color="whiteAlpha.700" noOfLines={1}>
                  {metrics.role} • {metrics.department}
                </Text>
              </Box>
            </HStack>

            <CircularProgress value={metrics.score} color={`${metrics.gradeInfo.color}.400`} trackColor="whiteAlpha.200" size="42px" thickness="9px" flexShrink={0}>
              <CircularProgressLabel fontSize="11px" fontWeight="800" color="white">{metrics.score}</CircularProgressLabel>
            </CircularProgress>
          </Flex>
        </DrawerHeader>

        <DrawerBody p={{ base: 3.5, md: 5 }}>
          <Box mb={4}><GithubActivity user={user} canEdit={canEditGithub} /></Box>
          <Box mb={4}><AwardsPanel user={user} /></Box>
          {/* Timeframe Filter Bar */}
          <Flex justify="space-between" align="center" flexWrap="wrap" gap={2} mb={4} pb={3} borderBottom="1px solid" borderColor={borderColor}>
            <HStack spacing={1} flexWrap="wrap">
              {TIMEFRAMES.map((tf) => {
                const active = timeframe === tf.key;
                return (
                  <Button
                    key={tf.key}
                    size="xs"
                    borderRadius="full"
                    variant={active ? 'solid' : 'ghost'}
                    bg={active ? '#2d6a4f' : undefined}
                    color={active ? 'white' : mutedColor}
                    _hover={active ? { bg: '#3a7d5c' } : undefined}
                    onClick={() => setTimeframe(tf.key)}
                    fontWeight="700"
                  >
                    {tf.label}
                  </Button>
                );
              })}
            </HStack>

            <Button size="xs" variant="outline" leftIcon={<FiDownload />} borderRadius="lg" onClick={exportCsv}>
              Export CSV
            </Button>
          </Flex>

          <Tabs variant="soft-rounded" colorScheme="green" size="sm">
            <TabList mb={4} flexWrap="wrap" gap={1}>
              <Tab fontWeight="700" fontSize="xs">Performance & Trends</Tab>
              <Tab fontWeight="700" fontSize="xs">
                Tasks ({metrics.scopedTasks.length})
              </Tab>
              <Tab fontWeight="700" fontSize="xs">
                Reports & Tickets ({metrics.scopedReports.length + metrics.ticketRecords.length})
              </Tab>
              <Tab fontWeight="700" fontSize="xs">Profile</Tab>
            </TabList>

            <TabPanels>
              {/* Tab 1: Performance & Trends */}
              <TabPanel p={0}>
                <SimpleGrid columns={{ base: 2, sm: 4 }} spacing={2.5} mb={4}>
                  <Box p={3} bg={subtleBg} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                    <Text fontSize="10px" color={mutedColor} fontWeight="600">Completed</Text>
                    <Text fontSize="lg" fontWeight="800" color={headingColor}>{metrics.completed.length}</Text>
                    <Text fontSize="10px" color={mutedColor}>of {metrics.total} tasks</Text>
                  </Box>
                  <Box p={3} bg={subtleBg} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                    <Text fontSize="10px" color={mutedColor} fontWeight="600">On-Time SLA</Text>
                    <Text fontSize="lg" fontWeight="800" color={headingColor}>
                      {metrics.onTimeRate === null ? '—' : `${metrics.onTimeRate}%`}
                    </Text>
                    <Text fontSize="10px" color={mutedColor}>deadline adherence</Text>
                  </Box>
                  <Box p={3} bg={subtleBg} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                    <Text fontSize="10px" color={mutedColor} fontWeight="600">Active / Overdue</Text>
                    <HStack spacing={1.5} align="baseline">
                      <Text fontSize="lg" fontWeight="800" color="blue.500">{metrics.active.length}</Text>
                      <Text fontSize="xs" color={metrics.overdue.length > 0 ? 'red.500' : mutedColor} fontWeight="700">
                        / {metrics.overdue.length} late
                      </Text>
                    </HStack>
                    <Text fontSize="10px" color={mutedColor}>current workload</Text>
                  </Box>
                  <Box p={3} bg={subtleBg} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                    <Text fontSize="10px" color={mutedColor} fontWeight="600">Points Earned</Text>
                    <Text fontSize="lg" fontWeight="800" color="#2d6a4f" _dark={{ color: 'green.300' }}>{metrics.totalPoints}</Text>
                    <Text fontSize="10px" color={mutedColor}>tasks + reports + tickets</Text>
                  </Box>
                </SimpleGrid>

                {/* Weighted 4-Pillar Breakdown */}
                <Box p={3.5} bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" mb={4}>
                  <Flex justify="space-between" align="center" mb={2.5}>
                    <Text fontSize="11px" fontWeight="700" textTransform="uppercase" letterSpacing="0.05em" color={mutedColor}>
                      Measurable Evaluation Breakdown
                    </Text>
                    <Badge colorScheme={metrics.gradeInfo.color} borderRadius="full" fontSize="10px">
                      Index: {metrics.score}/100
                    </Badge>
                  </Flex>
                  <VStack align="stretch" spacing={2.5}>
                    {pillars.map((p) => (
                      <Box key={p.label}>
                        <Flex justify="space-between" fontSize="11px" mb={1}>
                          <HStack spacing={1.5}>
                            <Text fontWeight="700" color={headingColor}>{p.label}</Text>
                            <Badge variant="subtle" fontSize="9px" borderRadius="full">{p.weight}</Badge>
                          </HStack>
                          <HStack spacing={2}>
                            <Text color={mutedColor} fontSize="10px">{p.detail}</Text>
                            <Text fontWeight="800" color={headingColor}>{p.value}%</Text>
                          </HStack>
                        </Flex>
                        <Progress value={p.value} size="xs" borderRadius="full" colorScheme={p.color} />
                      </Box>
                    ))}
                  </VStack>
                </Box>

                {/* Delivery Trend Chart */}
                <Box p={3.5} bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" mb={4}>
                  <Text fontSize="11px" fontWeight="700" textTransform="uppercase" letterSpacing="0.05em" color={mutedColor} mb={3}>
                    {timeframe === 'day' || timeframe === 'week' ? '7-Day Delivery Trend' : '6-Month Delivery Trend'}
                  </Text>
                  <Box h="165px" w="100%">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={trendSeries} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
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
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="assigned" name="Assigned" fill="#94a3b8" radius={[4, 4, 0, 0]} barSize={14} />
                        <Bar dataKey="completed" name="Completed" fill="#2d6a4f" radius={[4, 4, 0, 0]} barSize={14} />
                      </BarChart>
                    </ResponsiveContainer>
                  </Box>
                </Box>

                {/* Work Mix */}
                <SimpleGrid columns={3} spacing={2.5}>
                  <Box p={3} bg={subtleBg} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                    <Text fontSize="10px" color={mutedColor} fontWeight="600">Project Tasks</Text>
                    <Text fontSize="md" fontWeight="800">{metrics.projectTasksCount}</Text>
                  </Box>
                  <Box p={3} bg={subtleBg} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                    <Text fontSize="10px" color={mutedColor} fontWeight="600">Side Tasks</Text>
                    <Text fontSize="md" fontWeight="800">{metrics.sideTasksCount}</Text>
                  </Box>
                  <Box p={3} bg={subtleBg} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                    <Text fontSize="10px" color={mutedColor} fontWeight="600">Ticket Points</Text>
                    <Text fontSize="md" fontWeight="800">{metrics.ticketPoints}</Text>
                  </Box>
                </SimpleGrid>
              </TabPanel>

              {/* Tab 2: Tasks & History */}
              <TabPanel p={0}>
                <Flex gap={2} mb={3} flexWrap="wrap" justify="space-between" align="center">
                  <InputGroup size="xs" maxW="210px">
                    <InputLeftElement pointerEvents="none">
                      <Icon as={FiSearch} color="gray.400" />
                    </InputLeftElement>
                    <Input
                      value={taskSearch}
                      onChange={(e) => setTaskSearch(e.target.value)}
                      placeholder="Search member tasks..."
                      borderRadius="lg"
                    />
                  </InputGroup>
                  <HStack spacing={1}>
                    {['all', 'active', 'overdue', 'completed'].map((f) => (
                      <Button
                        key={f}
                        size="xs"
                        borderRadius="full"
                        variant={taskFilter === f ? 'solid' : 'ghost'}
                        colorScheme={taskFilter === f ? (f === 'overdue' ? 'red' : 'green') : 'gray'}
                        onClick={() => setTaskFilter(f)}
                        textTransform="capitalize"
                      >
                        {f}
                      </Button>
                    ))}
                  </HStack>
                </Flex>

                {filteredTasks.length === 0 ? (
                  <Text fontSize="xs" color={mutedColor} py={6} textAlign="center">
                    No tasks found in this timeframe.
                  </Text>
                ) : (
                  <VStack align="stretch" spacing={2}>
                    {filteredTasks.map((task) => {
                      const colKey = getColumnForTask(task);
                      const colMeta = KANBAN_COLUMNS.find((c) => c.key === colKey);
                      const priority = PRIORITY_META[task.priority] || PRIORITY_META.normal;
                      const overdue = isOverdue(task);
                      const pid = task.project?._id || task.project;
                      const projectName = pid ? projectNameById.get(String(pid)) : null;

                      return (
                        <Box key={task._id} p={3} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                          <Flex justify="space-between" align="flex-start" gap={2} mb={1.5}>
                            <Box minW={0}>
                              <Text fontSize="xs" fontWeight="700" noOfLines={2}>{getTaskTitle(task)}</Text>
                              {projectName && (
                                <Text fontSize="10px" color={mutedColor}>{projectName}</Text>
                              )}
                            </Box>
                            <Badge colorScheme={colMeta?.color || 'gray'} fontSize="10px" borderRadius="full" flexShrink={0}>
                              {colMeta?.label || colKey}
                            </Badge>
                          </Flex>
                          <HStack spacing={2} fontSize="10px" flexWrap="wrap">
                            <Badge colorScheme={priority.color} variant="subtle" borderRadius="full" fontSize="9px">
                              {priority.label}
                            </Badge>
                            {task.endDate && (
                              <Text color={overdue ? 'red.500' : mutedColor} fontWeight="600">
                                {overdue ? `Overdue (${formatDate(task.endDate)})` : `Due ${formatDate(task.endDate)}`}
                              </Text>
                            )}
                            {task.updatedAt && (
                              <Text color={mutedColor}>Updated {formatDate(task.updatedAt)}</Text>
                            )}
                          </HStack>
                        </Box>
                      );
                    })}
                  </VStack>
                )}
              </TabPanel>

              {/* Tab 3: Reports & Tickets */}
              <TabPanel p={0}>
                <VStack align="stretch" spacing={4}>
                  <Box>
                    <Text fontSize="11px" fontWeight="700" textTransform="uppercase" letterSpacing="0.05em" color={mutedColor} mb={2}>
                      Submitted IT Reports ({metrics.scopedReports.length})
                    </Text>
                    {metrics.scopedReports.length === 0 ? (
                      <Text fontSize="xs" color={mutedColor}>No reports logged in this timeframe.</Text>
                    ) : (
                      <VStack align="stretch" spacing={1.5}>
                        {metrics.scopedReports.map((r) => (
                          <HStack key={r._id} justify="space-between" p={2.5} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                            <Box minW={0}>
                              <Text fontSize="xs" fontWeight="700" noOfLines={1}>{r.taskName || r.actionType}</Text>
                              <Text fontSize="10px" color={mutedColor}>{formatDate(r.createdAt || r.date)}</Text>
                            </Box>
                            <Badge colorScheme="green" borderRadius="full" fontSize="10px">
                              +{r.points || 0} pts
                            </Badge>
                          </HStack>
                        ))}
                      </VStack>
                    )}
                  </Box>

                  <Box>
                    <Text fontSize="11px" fontWeight="700" textTransform="uppercase" letterSpacing="0.05em" color={mutedColor} mb={2}>
                      Ticket Work Records ({metrics.ticketRecords.length})
                    </Text>
                    {metrics.ticketRecords.length === 0 ? (
                      <Text fontSize="xs" color={mutedColor}>No ticket records in this timeframe.</Text>
                    ) : (
                      <VStack align="stretch" spacing={1.5}>
                        {metrics.ticketRecords.map((rec, idx) => (
                          <HStack key={rec._id || idx} justify="space-between" p={2.5} borderRadius="lg" border="1px solid" borderColor={borderColor}>
                            <Box minW={0}>
                              <HStack spacing={1.5}>
                                <Badge fontSize="9px" borderRadius="full">{rec.workType || 'Ticket'}</Badge>
                                <Text fontSize="xs" fontWeight="700" noOfLines={1}>{rec.taskTitle}</Text>
                              </HStack>
                              {rec.summary && <Text fontSize="11px" color={mutedColor} noOfLines={1}>{rec.summary}</Text>}
                            </Box>
                            <HStack spacing={1.5} flexShrink={0}>
                              <Badge colorScheme={rec.approvalStatus === 'approved' ? 'green' : 'orange'} fontSize="9px" borderRadius="full">
                                {rec.approvalStatus || 'pending'}
                              </Badge>
                              <Badge colorScheme="blue" fontSize="10px" borderRadius="full">
                                {rec.points || 0} pts
                              </Badge>
                            </HStack>
                          </HStack>
                        ))}
                      </VStack>
                    )}
                  </Box>
                </VStack>
              </TabPanel>

              {/* Tab 4: Profile */}
              <TabPanel p={0}>
                <Box p={4} bg={subtleBg} borderRadius="xl" border="1px solid" borderColor={borderColor}>
                  <VStack align="stretch" spacing={3}>
                    <HStack justify="space-between" fontSize="xs">
                      <HStack color={mutedColor}><Icon as={FiMail} /><Text>Email</Text></HStack>
                      <Text fontWeight="600">{metrics.email || '—'}</Text>
                    </HStack>
                    <HStack justify="space-between" fontSize="xs">
                      <HStack color={mutedColor}><Icon as={FiShield} /><Text>Role / Title</Text></HStack>
                      <Text fontWeight="600">{metrics.role}</Text>
                    </HStack>
                    <HStack justify="space-between" fontSize="xs">
                      <HStack color={mutedColor}><Icon as={FiAward} /><Text>Account Status</Text></HStack>
                      <Badge colorScheme={metrics.status === 'active' ? 'green' : 'yellow'} borderRadius="full" fontSize="10px">
                        {metrics.status}
                      </Badge>
                    </HStack>
                    <HStack justify="space-between" fontSize="xs">
                      <HStack color={mutedColor}><Icon as={FiCalendar} /><Text>Joined</Text></HStack>
                      <Text fontWeight="600">{metrics.joinedAt ? formatDate(metrics.joinedAt) : '—'}</Text>
                    </HStack>
                  </VStack>
                </Box>
              </TabPanel>
            </TabPanels>
          </Tabs>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}
