import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  ButtonGroup,
  CircularProgress,
  CircularProgressLabel,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  InputGroup,
  InputLeftElement,
  Progress,
  Select,
  SimpleGrid,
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
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiGrid,
  FiList,
  FiSearch,
  FiUserPlus,
  FiUsers,
} from 'react-icons/fi';
import { initialsFor, isActiveTeamMember } from '../utils/itProject';
import { TIMEFRAMES, displayName, evaluateTeamMember } from '../utils/itTeamMetrics';
import TeamManagePanel from './TeamManagePanel';
import SpecialtyBadge from './SpecialtyBadge';
import { itRoleLabel } from '../utils/itSpecialties';
import TeamMemberDetailDrawer from './TeamMemberDetailDrawer';
import { GithubStrip } from './GithubActivity';
import TeamPresence from './TeamPresence';

function ScoreCard({ person, onInspect }) {
  const cardBg = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const headingColor = useColorModeValue('gray.900', 'white');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const trackColor = useColorModeValue('gray.100', 'whiteAlpha.100');

  return (
    <Box
      bg={cardBg}
      border="1px solid"
      borderColor={borderColor}
      borderRadius="xl"
      p={3.5}
      boxShadow="xs"
      cursor="pointer"
      transition="transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease"
      _hover={{ transform: 'translateY(-2px)', boxShadow: 'md', borderColor: 'green.400' }}
      onClick={() => onInspect(person.user)}
    >
      <HStack justify="space-between" align="flex-start" mb={3}>
        <HStack spacing={2.5} minW={0}>
          <Avatar size="sm" name={person.name} getInitials={() => initialsFor(person.name)} bg="#2d6a4f" color="white" />
          <Box minW={0}>
            <HStack spacing={1.5}>
              <Text fontWeight="700" fontSize="13px" color={headingColor} noOfLines={1}>{person.name}</Text>
              {person.user && !isActiveTeamMember(person.user) && (
                <Badge colorScheme="gray" fontSize="9px" borderRadius="full">Inactive</Badge>
              )}
              <Badge colorScheme={person.gradeInfo.color} borderRadius="full" fontSize="9px" px={1.5} variant="subtle">
                {person.gradeInfo.grade}
              </Badge>
            </HStack>
            <HStack spacing={1.5} mt={0.5} flexWrap="wrap">
              <Text fontSize="11px" color={mutedColor} noOfLines={1}>{itRoleLabel(person.user?.role) || person.role}</Text>
              <SpecialtyBadge user={person.user} size="xs" />
            </HStack>
          </Box>
        </HStack>
        <CircularProgress value={person.score} color={`${person.gradeInfo.color}.500`} trackColor={trackColor} size="40px" thickness="9px" flexShrink={0}>
          <CircularProgressLabel fontSize="10px" fontWeight="800">{person.score}</CircularProgressLabel>
        </CircularProgress>
      </HStack>

      <Box mb={3}>
        <Flex justify="space-between" fontSize="10px" color={mutedColor} fontWeight="600" mb={1}>
          <Text>Completion • {person.totalPoints} pts</Text>
          <Text color={headingColor} fontWeight="700">{person.completed.length}/{person.total} ({person.completionRate}%)</Text>
        </Flex>
        <Progress value={person.completionRate} size="xs" borderRadius="full" colorScheme="green" />
      </Box>

      <SimpleGrid columns={4} spacing={1} pt={2} borderTop="1px solid" borderColor={borderColor}>
        <VStack spacing={0}>
          <Text fontWeight="800" fontSize="xs" color={headingColor}>{person.completed.length}</Text>
          <Text fontSize="10px" color={mutedColor}>Done</Text>
        </VStack>
        <VStack spacing={0}>
          <Text fontWeight="800" fontSize="xs" color="blue.500">{person.active.length}</Text>
          <Text fontSize="10px" color={mutedColor}>Active</Text>
        </VStack>
        <VStack spacing={0}>
          <Text fontWeight="800" fontSize="xs" color={person.overdue.length > 0 ? 'red.500' : mutedColor}>{person.overdue.length}</Text>
          <Text fontSize="10px" color={mutedColor}>Overdue</Text>
        </VStack>
        <VStack spacing={0}>
          <Text fontWeight="800" fontSize="xs" color={headingColor}>{person.onTimeRate === null ? '—' : `${person.onTimeRate}%`}</Text>
          <Text fontSize="10px" color={mutedColor}>On time</Text>
        </VStack>
      </SimpleGrid>
      <GithubStrip user={person.user} />
    </Box>
  );
}

export default function TeamScorecards({
  tasks = [],
  reports = [],
  projects = [],
  users = [],
  usersLoading,
  permissions,
  fetchUsers,
}) {
  const [showManage, setShowManage] = useState(false);
  const [timeframe, setTimeframe] = useState('month');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('score');
  const [viewMode, setViewMode] = useState('cards');
  const [inspectedUser, setInspectedUser] = useState(null);

  const cardBg = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const headingColor = useColorModeValue('gray.900', 'white');
  const mutedColor = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');

  const teamUsers = useMemo(() => {
    const map = new Map();
    // Active people only: inactive or resigned staff are HR records, not team members.
    (users || [])
      .filter(isActiveTeamMember)
      .forEach((u) => {
        const name = displayName(u);
        if (name && !map.has(name)) map.set(name, u);
      });
    return Array.from(map.values()).sort((a, b) => {
      const aActive = isActiveTeamMember(a) ? 0 : 1;
      const bActive = isActiveTeamMember(b) ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return displayName(a).localeCompare(displayName(b));
    });
  }, [users, tasks]);

  const allScorecards = useMemo(
    () => teamUsers.map((u) => evaluateTeamMember(u, tasks, reports, timeframe)),
    [teamUsers, tasks, reports, timeframe],
  );

  const totals = useMemo(() => {
    const active = allScorecards.reduce((s, p) => s + p.active.length, 0);
    const overdue = allScorecards.reduce((s, p) => s + p.overdue.length, 0);
    const rates = allScorecards.map((p) => p.onTimeRate).filter((r) => r !== null);
    const avgOnTime = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null;
    return { members: allScorecards.length, active, overdue, avgOnTime };
  }, [allScorecards]);

  const scorecards = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allScorecards.filter((p) => (
      !q || p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q)
    ));

    return list.sort((a, b) => {
      if (sortBy === 'completed') return b.completed.length - a.completed.length;
      if (sortBy === 'active') return b.active.length - a.active.length;
      if (sortBy === 'overdue') return b.overdue.length - a.overdue.length;
      if (sortBy === 'points') return b.totalPoints - a.totalPoints;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return b.score - a.score;
    });
  }, [allScorecards, search, sortBy]);

  return (
    <Box>
      <TeamPresence onInspect={setInspectedUser} />

      {/* Compact Team Summary Strip */}
      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3} mb={4}>
        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={3.5} boxShadow="xs">
          <HStack justify="space-between">
            <Box>
              <Text fontSize="11px" fontWeight="600" color={mutedColor}>Team Members</Text>
              <Text fontSize="xl" fontWeight="800" color={headingColor}>{totals.members}</Text>
            </Box>
            <Flex boxSize="34px" borderRadius="lg" bg="green.50" color="green.600" _dark={{ bg: 'green.900', color: 'green.300' }} align="center" justify="center">
              <Icon as={FiUsers} boxSize={4} />
            </Flex>
          </HStack>
        </Box>

        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={3.5} boxShadow="xs">
          <HStack justify="space-between">
            <Box>
              <Text fontSize="11px" fontWeight="600" color={mutedColor}>Active Assigned</Text>
              <Text fontSize="xl" fontWeight="800" color={headingColor}>{totals.active}</Text>
            </Box>
            <Flex boxSize="34px" borderRadius="lg" bg="blue.50" color="blue.600" _dark={{ bg: 'blue.900', color: 'blue.300' }} align="center" justify="center">
              <Icon as={FiClock} boxSize={4} />
            </Flex>
          </HStack>
        </Box>

        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={3.5} boxShadow="xs">
          <HStack justify="space-between">
            <Box>
              <Text fontSize="11px" fontWeight="600" color={mutedColor}>Overdue Tasks</Text>
              <Text fontSize="xl" fontWeight="800" color={totals.overdue > 0 ? 'red.500' : headingColor}>{totals.overdue}</Text>
            </Box>
            <Flex boxSize="34px" borderRadius="lg" bg={totals.overdue > 0 ? 'red.50' : 'gray.50'} color={totals.overdue > 0 ? 'red.500' : 'gray.500'} _dark={{ bg: 'whiteAlpha.100' }} align="center" justify="center">
              <Icon as={FiAlertCircle} boxSize={4} />
            </Flex>
          </HStack>
        </Box>

        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={3.5} boxShadow="xs">
          <HStack justify="space-between">
            <Box>
              <Text fontSize="11px" fontWeight="600" color={mutedColor}>Avg On-Time SLA</Text>
              <Text fontSize="xl" fontWeight="800" color={headingColor}>
                {totals.avgOnTime === null ? '—' : `${totals.avgOnTime}%`}
              </Text>
            </Box>
            <Flex boxSize="34px" borderRadius="lg" bg="teal.50" color="teal.600" _dark={{ bg: 'teal.900', color: 'teal.300' }} align="center" justify="center">
              <Icon as={FiCheckCircle} boxSize={4} />
            </Flex>
          </HStack>
        </Box>
      </SimpleGrid>

      {/* Toolbar with Timeframe Selector */}
      <Flex bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" p={3} mb={4} gap={3} flexWrap="wrap" justify="space-between" align="center" boxShadow="xs">
        <HStack spacing={2} flexWrap="wrap" flex={1}>
          <InputGroup size="sm" maxW={{ base: '100%', sm: '210px' }}>
            <InputLeftElement pointerEvents="none">
              <Icon as={FiSearch} color="gray.400" />
            </InputLeftElement>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search member or role..." borderRadius="lg" />
          </InputGroup>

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
        </HStack>

        <HStack spacing={2} flexWrap="wrap">
          <Select size="sm" value={sortBy} onChange={(e) => setSortBy(e.target.value)} maxW="160px" borderRadius="lg" fontWeight="600">
            <option value="score">Sort: Performance</option>
            <option value="points">Sort: Most Points</option>
            <option value="active">Sort: Most Active</option>
            <option value="overdue">Sort: Most Overdue</option>
            <option value="completed">Sort: Completed</option>
            <option value="name">Sort: Name</option>
          </Select>

          <ButtonGroup size="sm" isAttached variant="outline">
            <IconButton
              aria-label="Card view"
              icon={<FiGrid />}
              isActive={viewMode === 'cards'}
              colorScheme={viewMode === 'cards' ? 'green' : 'gray'}
              borderRadius="lg"
              onClick={() => setViewMode('cards')}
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

          {(permissions?.canManageUsers || permissions?.canApproveTasks) && (
            <Button size="sm" leftIcon={<FiUserPlus />} bg="#2d6a4f" color="white" _hover={{ bg: '#3a7d5c' }} borderRadius="lg" fontWeight="700" onClick={() => setShowManage(true)}>
              Manage team
            </Button>
          )}
        </HStack>
      </Flex>

      {!usersLoading && scorecards.length === 0 ? (
        <Text color={mutedColor} fontSize="sm">No IT team members match your search.</Text>
      ) : viewMode === 'cards' ? (
        <SimpleGrid columns={{ base: 1, sm: 2, lg: 3 }} spacing={3.5}>
          {scorecards.map((person) => (
            <ScoreCard key={person.name} person={person} onInspect={setInspectedUser} />
          ))}
        </SimpleGrid>
      ) : (
        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" overflow="hidden" boxShadow="xs">
          <TableContainer>
            <Table size="sm">
              <Thead>
                <Tr>
                  <Th>Member</Th>
                  <Th>Role</Th>
                  <Th>Grade</Th>
                  <Th isNumeric>Active</Th>
                  <Th isNumeric>Done</Th>
                  <Th isNumeric>Overdue</Th>
                  <Th isNumeric>Points</Th>
                  <Th isNumeric>On-Time</Th>
                  <Th>Score</Th>
                </Tr>
              </Thead>
              <Tbody>
                {scorecards.map((person) => (
                  <Tr key={person.name} _hover={{ bg: rowHover }} cursor="pointer" onClick={() => setInspectedUser(person.user)}>
                    <Td>
                      <HStack spacing={2.5}>
                        <Avatar size="xs" name={person.name} getInitials={() => initialsFor(person.name)} bg="#2d6a4f" color="white" />
                        <Text fontWeight="700" fontSize="13px">{person.name}</Text>
                        {person.user && !isActiveTeamMember(person.user) && (
                          <Badge colorScheme="gray" fontSize="9px" borderRadius="full">Inactive</Badge>
                        )}
                      </HStack>
                    </Td>
                    <Td fontSize="xs" color={mutedColor}>
                      <HStack spacing={1.5}>
                        <Text>{itRoleLabel(person.user?.role) || person.role}</Text>
                        <SpecialtyBadge user={person.user} size="xs" />
                      </HStack>
                    </Td>
                    <Td>
                      <Badge colorScheme={person.gradeInfo.color} borderRadius="full" fontSize="10px" px={2}>
                        {person.gradeInfo.grade}
                      </Badge>
                    </Td>
                    <Td isNumeric fontWeight="700" color="blue.500">{person.active.length}</Td>
                    <Td isNumeric fontWeight="700" color="green.600">{person.completed.length}</Td>
                    <Td isNumeric fontWeight="700" color={person.overdue.length > 0 ? 'red.500' : mutedColor}>{person.overdue.length}</Td>
                    <Td isNumeric fontWeight="700">{person.totalPoints}</Td>
                    <Td isNumeric fontSize="xs" fontWeight="600">{person.onTimeRate === null ? '—' : `${person.onTimeRate}%`}</Td>
                    <Td minW="110px">
                      <HStack spacing={2}>
                        <Progress value={person.score} size="xs" borderRadius="full" colorScheme={person.gradeInfo.color} flex={1} />
                        <Text fontSize="xs" fontWeight="800" minW="24px">{person.score}</Text>
                      </HStack>
                    </Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </TableContainer>
        </Box>
      )}

      {inspectedUser && (
        <TeamMemberDetailDrawer
          user={inspectedUser}
          tasks={tasks}
          reports={reports}
          projects={projects}
          initialTimeframe={timeframe}
          onClose={() => setInspectedUser(null)}
        />
      )}

      {showManage && (
        <TeamManagePanel
          users={users}
          onClose={() => setShowManage(false)}
          refreshUsers={fetchUsers}
          canEditRoles={Boolean(permissions?.canManageUsers)}
        />
      )}
    </Box>
  );
}
