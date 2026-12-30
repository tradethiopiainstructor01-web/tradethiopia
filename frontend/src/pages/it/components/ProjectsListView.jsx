import React, { useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Flex,
  Heading,
  HStack,
  Icon,
  IconButton,
  Input,
  InputGroup,
  InputLeftElement,
  Progress,
  Select,
  SimpleGrid,
  Spinner,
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
} from '@chakra-ui/react';
import {
  FiArrowRight,
  FiCalendar,
  FiGrid,
  FiList,
  FiPlus,
  FiSearch,
} from 'react-icons/fi';
import ProjectFormModal from './ProjectFormModal';
import {
  formatDate,
  getDaysRemaining,
  getProjectHealth,
  getProjectTaskStats,
} from '../utils/itProject';

const STATUS_COLOR = { planning: 'gray', active: 'blue', completed: 'green', archived: 'purple' };
const STATUS_ACCENT = { planning: 'gray.400', active: 'blue.500', completed: 'green.500', archived: 'purple.500' };
const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'planning', label: 'Planning' },
  { key: 'completed', label: 'Completed' },
  { key: 'archived', label: 'Archived' },
];

function timeframeProgress(project) {
  if (!project.startDate || !project.endDate) return null;
  const start = new Date(project.startDate).getTime();
  const end = new Date(project.endDate).getTime();
  if (end <= start) return null;
  const now = Date.now();
  return Math.max(0, Math.min(100, Math.round(((now - start) / (end - start)) * 100)));
}

function ProjectCard({ project, stats, health, onOpen }) {
  const cardBg = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const subtleBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const headingColor = useColorModeValue('gray.900', 'white');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const daysLeft = getDaysRemaining(project.endDate);
  const timePct = timeframeProgress(project);

  return (
    <Box
      bg={cardBg}
      border="1px solid"
      borderColor={borderColor}
      borderRadius="xl"
      overflow="hidden"
      boxShadow="xs"
      cursor="pointer"
      transition="transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease"
      _hover={{ transform: 'translateY(-2px)', boxShadow: 'md', borderColor: 'green.400' }}
      onClick={() => onOpen(project)}
      display="flex"
      flexDirection="column"
    >
      <Box h="3px" bg={STATUS_ACCENT[project.status] || 'blue.500'} />
      <Box p={4} flex="1" display="flex" flexDirection="column">
        <Flex justify="space-between" align="flex-start" gap={2} mb={2}>
          <Heading size="sm" color={headingColor} noOfLines={1} fontWeight="700">
            {project.name}
          </Heading>
          <HStack spacing={1.5} flexShrink={0}>
            <Badge colorScheme={health.color} borderRadius="full" fontSize="10px" px={2} variant="subtle">
              {health.label}
            </Badge>
            <Badge colorScheme={STATUS_COLOR[project.status] || 'gray'} borderRadius="full" fontSize="10px" px={2} textTransform="capitalize">
              {project.status}
            </Badge>
          </HStack>
        </Flex>

        <Text fontSize="xs" color={mutedColor} noOfLines={2} mb={3.5} minH="32px">
          {project.description || 'No description provided.'}
        </Text>

        <Box mb={3} p={2.5} bg={subtleBg} borderRadius="lg">
          <Flex justify="space-between" align="center" mb={1}>
            <Text fontSize="11px" fontWeight="600" color={mutedColor}>
              Tasks
            </Text>
            <Text fontSize="11px" fontWeight="800" color={headingColor}>
              {stats.completed}/{stats.total} ({stats.completionPct}%)
            </Text>
          </Flex>
          <Progress
            value={stats.completionPct}
            size="xs"
            borderRadius="full"
            colorScheme={stats.completionPct === 100 ? 'green' : health.color === 'red' ? 'red' : 'blue'}
          />
        </Box>

        {(project.startDate || project.endDate) && (
          <Box mb={3}>
            <Flex justify="space-between" align="center" mb={1}>
              <HStack spacing={1} fontSize="11px" color={mutedColor} fontWeight="500">
                <Icon as={FiCalendar} boxSize={3} />
                <Text>{formatDate(project.startDate) || '—'} → {formatDate(project.endDate) || '—'}</Text>
              </HStack>
              {daysLeft !== null && project.status !== 'completed' && (
                <Text
                  fontSize="10px"
                  fontWeight="700"
                  color={daysLeft < 0 ? 'red.500' : daysLeft <= 5 ? 'orange.500' : mutedColor}
                >
                  {daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : daysLeft === 0 ? 'Due today' : `${daysLeft}d left`}
                </Text>
              )}
            </Flex>
            {timePct !== null && (
              <Progress value={timePct} size="2xs" borderRadius="full" colorScheme="gray" />
            )}
          </Box>
        )}

        <Flex justify="space-between" align="center" mt="auto" pt={3} borderTop="1px solid" borderColor={borderColor}>
          <HStack spacing={4}>
            <VStack spacing={0} align="start">
              <Text fontWeight="800" fontSize="sm" color={headingColor}>{project.sprintCount || 0}</Text>
              <Text fontSize="10px" color={mutedColor} fontWeight="600">Sprints</Text>
            </VStack>
            <VStack spacing={0} align="start">
              <Text fontWeight="800" fontSize="sm" color={headingColor}>{stats.inProgress}</Text>
              <Text fontSize="10px" color={mutedColor} fontWeight="600">Active</Text>
            </VStack>
            {stats.overdue > 0 && (
              <VStack spacing={0} align="start">
                <Text fontWeight="800" fontSize="sm" color="red.500">{stats.overdue}</Text>
                <Text fontSize="10px" color="red.400" fontWeight="600">Overdue</Text>
              </VStack>
            )}
          </HStack>

          <HStack spacing={1} color="#2d6a4f" _dark={{ color: 'green.300' }} fontSize="xs" fontWeight="700">
            <Text>Open</Text>
            <Icon as={FiArrowRight} boxSize={3.5} />
          </HStack>
        </Flex>
      </Box>
    </Box>
  );
}

export default function ProjectsListView({ projects = [], tasks = [], loading, canCreate, onOpenProject, onRefresh }) {
  const cardBg = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const headingColor = useColorModeValue('gray.900', 'white');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');

  const [formOpen, setFormOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('status');
  const [viewMode, setViewMode] = useState('grid');

  const enrichedProjects = useMemo(() => (
    projects.map((project) => {
      const stats = getProjectTaskStats(project, tasks);
      const health = getProjectHealth(project, stats);
      return { project, stats, health };
    })
  ), [projects, tasks]);

  const statusCounts = useMemo(() => {
    const counts = { all: projects.length, active: 0, planning: 0, completed: 0, archived: 0 };
    projects.forEach((p) => {
      if (counts[p.status] !== undefined) counts[p.status] += 1;
    });
    return counts;
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = enrichedProjects.filter(({ project }) => {
      if (statusFilter !== 'all' && project.status !== statusFilter) return false;
      if (query) {
        const hay = `${project.name || ''} ${project.description || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const statusOrder = { active: 0, planning: 1, completed: 2, archived: 3 };
    return list.sort((a, b) => {
      if (sortBy === 'progress') return b.stats.completionPct - a.stats.completionPct;
      if (sortBy === 'name') return (a.project.name || '').localeCompare(b.project.name || '');
      if (sortBy === 'due') {
        const da = a.project.endDate ? new Date(a.project.endDate).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.project.endDate ? new Date(b.project.endDate).getTime() : Number.MAX_SAFE_INTEGER;
        return da - db;
      }
      return (statusOrder[a.project.status] ?? 4) - (statusOrder[b.project.status] ?? 4);
    });
  }, [enrichedProjects, search, statusFilter, sortBy]);

  return (
    <Box>
      {/* Unified Toolbar */}
      <Flex
        bg={cardBg}
        border="1px solid"
        borderColor={borderColor}
        borderRadius="xl"
        p={3}
        mb={5}
        gap={3}
        flexWrap="wrap"
        align="center"
        justify="space-between"
        boxShadow="xs"
      >
        <HStack spacing={2} flexWrap="wrap" flex={1} minW={{ base: '100%', md: 'auto' }}>
          <InputGroup size="sm" maxW={{ base: '100%', sm: '230px' }}>
            <InputLeftElement pointerEvents="none">
              <Icon as={FiSearch} color="gray.400" />
            </InputLeftElement>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              borderRadius="lg"
            />
          </InputGroup>

          <HStack spacing={1} flexWrap="wrap">
            {STATUS_FILTERS.map((f) => (
              <Button
                key={f.key}
                size="xs"
                borderRadius="full"
                variant={statusFilter === f.key ? 'solid' : 'ghost'}
                colorScheme={statusFilter === f.key ? 'green' : 'gray'}
                onClick={() => setStatusFilter(f.key)}
                fontWeight="700"
              >
                {f.label}
                <Badge ml={1.5} borderRadius="full" fontSize="10px" variant="subtle">
                  {statusCounts[f.key] || 0}
                </Badge>
              </Button>
            ))}
          </HStack>
        </HStack>

        <HStack spacing={2}>
          <Select size="sm" value={sortBy} onChange={(e) => setSortBy(e.target.value)} borderRadius="lg" maxW="150px" fontWeight="600">
            <option value="status">Sort: Status</option>
            <option value="progress">Sort: Progress</option>
            <option value="due">Sort: Due Date</option>
            <option value="name">Sort: Name</option>
          </Select>

          <ButtonGroup size="sm" isAttached variant="outline">
            <IconButton
              aria-label="Grid view"
              icon={<FiGrid />}
              isActive={viewMode === 'grid'}
              colorScheme={viewMode === 'grid' ? 'green' : 'gray'}
              borderRadius="lg"
              onClick={() => setViewMode('grid')}
            />
            <IconButton
              aria-label="Table view"
              icon={<FiList />}
              isActive={viewMode === 'table'}
              colorScheme={viewMode === 'table' ? 'green' : 'gray'}
              borderRadius="lg"
              onClick={() => setViewMode('table')}
            />
          </ButtonGroup>

          {canCreate && (
            <Button
              size="sm"
              bg="#2d6a4f"
              color="white"
              _hover={{ bg: '#3a7d5c' }}
              leftIcon={<FiPlus />}
              borderRadius="lg"
              fontWeight="700"
              onClick={() => setFormOpen(true)}
            >
              New project
            </Button>
          )}
        </HStack>
      </Flex>

      {/* Content */}
      {loading ? (
        <Flex justify="center" py={16}><Spinner size="lg" color="blue.500" /></Flex>
      ) : filteredProjects.length === 0 ? (
        <Flex direction="column" align="center" justify="center" py={14} bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl">
          <Text fontSize="sm" color={mutedColor} mb={3}>
            {projects.length === 0
              ? (canCreate ? 'No projects yet — create one to start planning sprints and tasks.' : 'You are not on any project yet. The IT Manager or Team Leader adds you to a project team.')
              : 'No projects match your current filters.'}
          </Text>
          {projects.length > 0 && (
            <Button size="sm" variant="outline" borderRadius="lg" onClick={() => { setSearch(''); setStatusFilter('all'); }}>
              Reset filters
            </Button>
          )}
        </Flex>
      ) : viewMode === 'grid' ? (
        <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={4}>
          {filteredProjects.map(({ project, stats, health }) => (
            <ProjectCard
              key={project._id}
              project={project}
              stats={stats}
              health={health}
              onOpen={onOpenProject}
            />
          ))}
        </SimpleGrid>
      ) : (
        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" overflow="hidden" boxShadow="xs">
          <TableContainer>
            <Table size="sm">
              <Thead>
                <Tr>
                  <Th>Project</Th>
                  <Th>Status</Th>
                  <Th>Health</Th>
                  <Th>Progress</Th>
                  <Th>Sprints</Th>
                  <Th>Timeline</Th>
                  <Th isNumeric>Action</Th>
                </Tr>
              </Thead>
              <Tbody>
                {filteredProjects.map(({ project, stats, health }) => (
                  <Tr
                    key={project._id}
                    _hover={{ bg: rowHover }}
                    cursor="pointer"
                    onClick={() => onOpenProject(project)}
                  >
                    <Td maxW="260px">
                      <Text fontWeight="700" color={headingColor} noOfLines={1}>{project.name}</Text>
                      {project.description && (
                        <Text fontSize="xs" color={mutedColor} noOfLines={1}>{project.description}</Text>
                      )}
                    </Td>
                    <Td>
                      <Badge colorScheme={STATUS_COLOR[project.status] || 'gray'} borderRadius="full" textTransform="capitalize" fontSize="10px">
                        {project.status}
                      </Badge>
                    </Td>
                    <Td>
                      <Badge colorScheme={health.color} variant="subtle" borderRadius="full" fontSize="10px">
                        {health.label}
                      </Badge>
                    </Td>
                    <Td minW="160px">
                      <HStack spacing={2}>
                        <Progress value={stats.completionPct} size="xs" borderRadius="full" colorScheme="blue" flex={1} />
                        <Text fontSize="xs" fontWeight="700" minW="48px" textAlign="right">
                          {stats.completed}/{stats.total}
                        </Text>
                      </HStack>
                    </Td>
                    <Td fontWeight="700">{project.sprintCount || 0}</Td>
                    <Td fontSize="xs" color={mutedColor}>
                      {project.startDate || project.endDate
                        ? `${formatDate(project.startDate) || '—'} – ${formatDate(project.endDate) || '—'}`
                        : '—'}
                    </Td>
                    <Td isNumeric>
                      <Button size="xs" variant="ghost" colorScheme="blue" rightIcon={<FiArrowRight />}>
                        Open
                      </Button>
                    </Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </TableContainer>
        </Box>
      )}

      <ProjectFormModal isOpen={formOpen} onClose={() => setFormOpen(false)} onSaved={onRefresh} />
    </Box>
  );
}
