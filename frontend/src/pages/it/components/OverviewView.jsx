import React, { useMemo, useState } from 'react';
import {
  Avatar,
  AvatarGroup,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Heading,
  Icon,
  Progress,
  SimpleGrid,
  Skeleton,
  Stack,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import {
  FiAlertTriangle,
  FiArrowRight,
  FiCheckCircle,
  FiClock,
  FiFolder,
  FiPlus,
  FiUsers,
} from 'react-icons/fi';
import Sparkline from './Sparkline';
import SideTasksList from './SideTasksList';
import {
  KANBAN_COLUMNS,
  buildDailySeries,
  formatDate,
  getColumnForTask,
  getDaysRemaining,
  getProjectHealth,
  getProjectTaskStats,
  getTaskTitle,
  initialsFor,
  isCompletedTask,
  isDueSoon,
  isActiveTeamMember,
  isOverdue,
  isProjectTask,
} from '../utils/itProject';

const SPARK_COLORS = { blue: '#2563eb', orange: '#ea580c', green: '#0d9488', purple: '#7c3aed', red: '#dc2626' };
const DONUT_COLORS = { todo: '#94a3b8', in_progress: '#2563eb', review: '#7c3aed', done: '#10b981' };

function StatCard({ icon, label, value, subtext, badgeText, badgeColor, color, sparklineData, loading }) {
  const cardBg = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const textColor = useColorModeValue('gray.900', 'white');
  const subtextColor = useColorModeValue('gray.500', 'gray.400');

  return (
    <Box
      p={3.5}
      bg={cardBg}
      border="1px solid"
      borderColor={borderColor}
      borderRadius="xl"
      boxShadow="xs"
    >
      {loading ? (
        <Stack spacing={2}>
          <Skeleton h="12px" w="90px" />
          <Skeleton h="24px" w="52px" />
        </Stack>
      ) : (
        <Flex align="center" justify="space-between" gap={2}>
          <HStack spacing={3} align="center" minW={0}>
            <Flex
              w="36px"
              h="36px"
              align="center"
              justify="center"
              borderRadius="lg"
              bg={`${color}.50`}
              color={`${color}.600`}
              _dark={{ bg: `${color}.900`, color: `${color}.300` }}
              flexShrink={0}
            >
              <Icon as={icon} boxSize={4} />
            </Flex>
            <VStack align="start" spacing={0} minW={0}>
              <Text fontSize="11px" fontWeight="600" color={subtextColor} noOfLines={1}>{label}</Text>
              <HStack spacing={1.5} align="baseline">
                <Text fontSize="xl" fontWeight="800" color={textColor} lineHeight="1.15">{value}</Text>
                {badgeText && (
                  <Badge colorScheme={badgeColor || color} fontSize="10px" borderRadius="full" px={1.5} variant="subtle">
                    {badgeText}
                  </Badge>
                )}
              </HStack>
              {subtext && <Text fontSize="10px" color={subtextColor} fontWeight="500" noOfLines={1}>{subtext}</Text>}
            </VStack>
          </HStack>
          <Sparkline data={sparklineData} color={SPARK_COLORS[color] || SPARK_COLORS.blue} />
        </Flex>
      )}
    </Box>
  );
}

export default function OverviewView({
  tasks = [],
  users = [],
  projects = [],
  fetchTasks,
  loading,
  permissions,
  onOpenProject,
  onNavigateTab,
  onNewProject,
}) {
  const cardBg = useColorModeValue('white', 'gray.800');
  const subtleBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const headingColor = useColorModeValue('gray.900', 'white');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');

  const [attentionTab, setAttentionTab] = useState(0);

  const projectTasks = useMemo(() => tasks.filter(isProjectTask), [tasks]);
  const activeProjects = useMemo(() => projects.filter((p) => p.status === 'active'), [projects]);
  const planningProjects = useMemo(() => projects.filter((p) => p.status === 'planning'), [projects]);
  const dueSoonTasks = useMemo(() => projectTasks.filter((t) => isDueSoon(t, 3)), [projectTasks]);
  const overdueTasks = useMemo(() => projectTasks.filter(isOverdue), [projectTasks]);
  const completedTasks = useMemo(() => projectTasks.filter(isCompletedTask), [projectTasks]);

  const completedThisMonth = useMemo(() => completedTasks.filter((task) => {
    const date = new Date(task.updatedAt || task.completionDate || task.createdAt);
    const now = new Date();
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  }), [completedTasks]);

  const overallCompletionPct = projectTasks.length > 0
    ? Math.round((completedTasks.length / projectTasks.length) * 100)
    : 0;

  const teamCount = useMemo(
    () => new Set(users.filter(isActiveTeamMember).map((u) => u._id)).size,
    [users],
  );

  const activeTasksCount = projectTasks.length - completedTasks.length;
  const avgLoad = teamCount > 0 ? (activeTasksCount / teamCount).toFixed(1) : '0';

  const activeSeries = useMemo(
    () => buildDailySeries(activeProjects.map((t) => t.createdAt)),
    [activeProjects],
  );
  const completedSeries = useMemo(
    () => buildDailySeries(completedTasks.map((t) => t.updatedAt)),
    [completedTasks],
  );

  const columnBreakdown = useMemo(() => {
    const counts = Object.fromEntries(KANBAN_COLUMNS.map((col) => [col.key, 0]));
    projectTasks.forEach((task) => { counts[getColumnForTask(task)] += 1; });
    return KANBAN_COLUMNS.map((col) => ({ ...col, count: counts[col.key] }));
  }, [projectTasks]);

  const totalForDonut = columnBreakdown.reduce((sum, col) => sum + col.count, 0);

  const trackedProjects = useMemo(() => {
    return projects
      .filter((p) => p.status !== 'archived')
      .map((project) => {
        const stats = getProjectTaskStats(project, tasks);
        const health = getProjectHealth(project, stats);
        const daysLeft = getDaysRemaining(project.endDate);
        return { project, stats, health, daysLeft };
      })
      .sort((a, b) => {
        const order = { active: 0, planning: 1, completed: 2 };
        return (order[a.project.status] ?? 3) - (order[b.project.status] ?? 3);
      })
      .slice(0, 6);
  }, [projects, tasks]);

  const attentionTasks = useMemo(() => (
    [...overdueTasks, ...dueSoonTasks]
      .filter((t, idx, arr) => arr.findIndex((x) => x._id === t._id) === idx)
      .sort((a, b) => new Date(a.endDate || 0) - new Date(b.endDate || 0))
      .slice(0, 6)
  ), [overdueTasks, dueSoonTasks]);

  const recentTasks = useMemo(() => (
    [...projectTasks]
      .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
      .slice(0, 6)
  ), [projectTasks]);

  const projectNameById = useMemo(() => {
    const map = new Map();
    projects.forEach((p) => map.set(String(p._id), p.name));
    return map;
  }, [projects]);

  return (
    <Box>
      {/* KPI Row */}
      <SimpleGrid columns={{ base: 1, sm: 2, xl: 4 }} spacing={3.5} mb={4}>
        <StatCard
          label="Active Projects"
          value={activeProjects.length}
          subtext={`${planningProjects.length} planning • ${projects.length} total`}
          icon={FiFolder}
          color="blue"
          sparklineData={activeSeries}
          loading={loading}
        />
        <StatCard
          label="Due Soon & Overdue"
          value={dueSoonTasks.length + overdueTasks.length}
          badgeText={overdueTasks.length > 0 ? `${overdueTasks.length} overdue` : undefined}
          badgeColor="red"
          subtext={`${dueSoonTasks.length} due within 72 hours`}
          icon={overdueTasks.length > 0 ? FiAlertTriangle : FiClock}
          color={overdueTasks.length > 0 ? 'red' : 'orange'}
          loading={loading}
        />
        <StatCard
          label="Completed This Month"
          value={completedThisMonth.length}
          badgeText={`${overallCompletionPct}% rate`}
          badgeColor="green"
          subtext={`${completedTasks.length} of ${projectTasks.length} tasks done`}
          icon={FiCheckCircle}
          color="green"
          sparklineData={completedSeries}
          loading={loading}
        />
        <StatCard
          label="IT Team"
          value={teamCount}
          subtext={`~${avgLoad} open tasks per member`}
          icon={FiUsers}
          color="purple"
          loading={loading}
        />
      </SimpleGrid>

      {/* Main Row: Active Projects Tracker + Task Status Mix */}
      <SimpleGrid columns={{ base: 1, lg: 3 }} spacing={3.5} mb={4}>
        <Box
          gridColumn={{ lg: 'span 2' }}
          bg={cardBg}
          border="1px solid"
          borderColor={borderColor}
          borderRadius="xl"
          p={4}
          boxShadow="xs"
        >
          <Flex justify="space-between" align="center" mb={4}>
            <Heading size="xs" color={headingColor} textTransform="uppercase" letterSpacing="0.04em">
              Project Progress
            </Heading>
            <Button size="xs" variant="ghost" colorScheme="green" rightIcon={<FiArrowRight />} onClick={() => onNavigateTab?.('projects')}>
              View all ({projects.length})
            </Button>
          </Flex>

          {trackedProjects.length === 0 ? (
            <Flex direction="column" align="center" justify="center" py={8} bg={subtleBg} borderRadius="lg">
              <Text fontSize="sm" color={mutedColor} mb={3}>No projects yet — create one to start tracking sprints and tasks.</Text>
              {permissions?.canManageProjects && (
                <Button size="sm" bg="#2d6a4f" color="white" _hover={{ bg: '#3a7d5c' }} leftIcon={<FiPlus />} borderRadius="lg" onClick={onNewProject}>
                  Create project
                </Button>
              )}
            </Flex>
          ) : (
            <VStack align="stretch" spacing={2.5}>
              {trackedProjects.map(({ project, stats, health, daysLeft }) => (
                <Box
                  key={project._id}
                  p={3}
                  borderRadius="lg"
                  border="1px solid"
                  borderColor={borderColor}
                  cursor="pointer"
                  transition="all 0.15s ease"
                  _hover={{ bg: subtleBg, borderColor: 'green.400' }}
                  onClick={() => onOpenProject?.(project)}
                >
                  <Flex justify="space-between" align="center" mb={1.5} flexWrap="wrap" gap={2}>
                    <HStack spacing={2} minW={0}>
                      <Text fontWeight="700" fontSize="sm" color={headingColor} noOfLines={1}>
                        {project.name}
                      </Text>
                      <Badge colorScheme={health.color} borderRadius="full" fontSize="10px" px={2} variant="subtle">
                        {health.label}
                      </Badge>
                    </HStack>
                    <HStack spacing={3} fontSize="xs" color={mutedColor} fontWeight="600">
                      <Text>{stats.completed}/{stats.total} tasks</Text>
                      <Text color={headingColor} fontWeight="800">{stats.completionPct}%</Text>
                      {daysLeft !== null && (
                        <Text color={daysLeft < 0 ? 'red.500' : daysLeft <= 5 ? 'orange.500' : mutedColor} fontWeight="700">
                          {daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : daysLeft === 0 ? 'Due today' : `${daysLeft}d left`}
                        </Text>
                      )}
                    </HStack>
                  </Flex>
                  <Progress
                    value={stats.completionPct}
                    size="xs"
                    borderRadius="full"
                    colorScheme={health.color === 'red' ? 'red' : stats.completionPct === 100 ? 'green' : 'blue'}
                  />
                </Box>
              ))}
            </VStack>
          )}
        </Box>

        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={4} boxShadow="xs">
          <Heading size="xs" color={headingColor} textTransform="uppercase" letterSpacing="0.04em" mb={3.5}>
            Task Status Mix
          </Heading>
          {totalForDonut === 0 ? (
            <Text fontSize="xs" color={mutedColor}>No tasks to show yet.</Text>
          ) : (
            <VStack spacing={4} align="stretch">
              <Box position="relative" w="118px" h="118px" mx="auto">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                    <Pie data={columnBreakdown} cx="50%" cy="50%" innerRadius={36} outerRadius={54} paddingAngle={3} dataKey="count">
                      {columnBreakdown.map((entry) => (
                        <Cell key={entry.key} fill={DONUT_COLORS[entry.key]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <Box position="absolute" top="50%" left="50%" transform="translate(-50%, -50%)" textAlign="center" pointerEvents="none">
                  <Text fontSize="md" fontWeight="800" color={headingColor} lineHeight="1">{totalForDonut}</Text>
                  <Text fontSize="9px" color={mutedColor} fontWeight="600" textTransform="uppercase">Total</Text>
                </Box>
              </Box>
              <VStack align="stretch" spacing={2.5}>
                {columnBreakdown.map((col) => {
                  const pct = totalForDonut > 0 ? Math.round((col.count / totalForDonut) * 100) : 0;
                  return (
                    <HStack key={col.key} justify="space-between">
                      <HStack spacing={2} minW={0}>
                        <Box boxSize="8px" borderRadius="full" bg={DONUT_COLORS[col.key]} flexShrink={0} />
                        <Text fontSize="xs" color={mutedColor} fontWeight="600" noOfLines={1}>{col.label}</Text>
                      </HStack>
                      <HStack spacing={2}>
                        <Text fontSize="xs" color={mutedColor}>{pct}%</Text>
                        <Badge borderRadius="full" fontSize="10px" minW="24px" textAlign="center">{col.count}</Badge>
                      </HStack>
                    </HStack>
                  );
                })}
              </VStack>
            </VStack>
          )}
        </Box>
      </SimpleGrid>

      {/* Bottom Row: Attention / Activity Feed + Side Tasks */}
      <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={3.5}>
        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={4} boxShadow="xs">
          <Tabs index={attentionTab} onChange={setAttentionTab} variant="soft-rounded" colorScheme="green" size="sm">
            <Flex justify="space-between" align="center" mb={3} flexWrap="wrap" gap={2}>
              <TabList>
                <Tab fontWeight="700" fontSize="xs">
                  Needs Attention
                  {attentionTasks.length > 0 && (
                    <Badge ml={1.5} colorScheme={overdueTasks.length > 0 ? 'red' : 'orange'} borderRadius="full" fontSize="10px">
                      {attentionTasks.length}
                    </Badge>
                  )}
                </Tab>
                <Tab fontWeight="700" fontSize="xs">Recently Updated</Tab>
              </TabList>
            </Flex>

            <TabPanels>
              <TabPanel p={0}>
                {attentionTasks.length === 0 ? (
                  <Flex py={8} justify="center" align="center" bg={subtleBg} borderRadius="lg">
                    <Text fontSize="sm" color={mutedColor}>No overdue or urgent-due tasks.</Text>
                  </Flex>
                ) : (
                  <VStack align="stretch" spacing={0}>
                    {attentionTasks.map((task, idx) => {
                      const overdue = isOverdue(task);
                      const projId = task.project?._id || task.project;
                      const projName = projId ? projectNameById.get(String(projId)) : null;
                      return (
                        <HStack
                          key={task._id}
                          justify="space-between"
                          py={2.5}
                          px={2}
                          borderTop={idx === 0 ? 'none' : '1px solid'}
                          borderColor={borderColor}
                          borderRadius="md"
                          _hover={{ bg: subtleBg }}
                          cursor={projId ? 'pointer' : 'default'}
                          onClick={() => projId && onOpenProject?.(projId)}
                        >
                          <HStack spacing={2.5} minW={0}>
                            <Box boxSize="7px" borderRadius="full" bg={overdue ? 'red.500' : 'orange.400'} flexShrink={0} />
                            <Box minW={0}>
                              <Text fontSize="sm" fontWeight="600" noOfLines={1}>{getTaskTitle(task)}</Text>
                              {projName && <Text fontSize="11px" color={mutedColor} noOfLines={1}>{projName}</Text>}
                            </Box>
                          </HStack>
                          <HStack spacing={2} flexShrink={0}>
                            {(task.assignedTo || []).length > 0 && (
                              <AvatarGroup size="2xs" max={2}>
                                {task.assignedTo.map((name) => (
                                  <Avatar key={name} name={name} getInitials={() => initialsFor(name)} />
                                ))}
                              </AvatarGroup>
                            )}
                            <Badge colorScheme={overdue ? 'red' : 'orange'} variant="subtle" borderRadius="full" fontSize="10px">
                              {overdue ? 'Overdue' : formatDate(task.endDate)}
                            </Badge>
                          </HStack>
                        </HStack>
                      );
                    })}
                  </VStack>
                )}
              </TabPanel>

              <TabPanel p={0}>
                {recentTasks.length === 0 ? (
                  <Flex py={8} justify="center" align="center" bg={subtleBg} borderRadius="lg">
                    <Text fontSize="sm" color={mutedColor}>No tasks yet — create a project to get started.</Text>
                  </Flex>
                ) : (
                  <VStack align="stretch" spacing={0}>
                    {recentTasks.map((task, idx) => {
                      const colKey = getColumnForTask(task);
                      const projId = task.project?._id || task.project;
                      const projName = projId ? projectNameById.get(String(projId)) : null;
                      return (
                        <HStack
                          key={task._id}
                          justify="space-between"
                          py={2.5}
                          px={2}
                          borderTop={idx === 0 ? 'none' : '1px solid'}
                          borderColor={borderColor}
                          borderRadius="md"
                          _hover={{ bg: subtleBg }}
                          cursor={projId ? 'pointer' : 'default'}
                          onClick={() => projId && onOpenProject?.(projId)}
                        >
                          <HStack spacing={2.5} minW={0}>
                            <Box boxSize="7px" borderRadius="full" bg={DONUT_COLORS[colKey]} flexShrink={0} />
                            <Box minW={0}>
                              <Text fontSize="sm" fontWeight="600" noOfLines={1}>{getTaskTitle(task)}</Text>
                              {projName && <Text fontSize="11px" color={mutedColor} noOfLines={1}>{projName}</Text>}
                            </Box>
                          </HStack>
                          <Text fontSize="xs" color={mutedColor} flexShrink={0}>
                            {formatDate(task.updatedAt || task.createdAt)}
                          </Text>
                        </HStack>
                      );
                    })}
                  </VStack>
                )}
              </TabPanel>
            </TabPanels>
          </Tabs>
        </Box>

        <SideTasksList tasks={tasks} users={users} permissions={permissions} fetchTasks={fetchTasks} maxItems={6} />
      </SimpleGrid>
    </Box>
  );
}
