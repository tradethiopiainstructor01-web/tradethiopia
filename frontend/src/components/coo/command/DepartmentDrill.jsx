import { useCallback, useEffect, useState } from 'react';
import {
  Alert, AlertIcon, Avatar, Badge, Box, Button, Flex, HStack, Icon, SimpleGrid, Skeleton, Table, Tbody, Td, Text, Th,
  Thead, Tooltip, Tr, VStack,
} from '@chakra-ui/react';
import {
  FiAlertTriangle, FiCheckCircle, FiClock, FiFileText, FiFlag, FiInbox, FiRefreshCw, FiSend, FiUsers, FiZap,
} from 'react-icons/fi';
import { DEPARTMENTS, getDepartment, errorText } from './commandApi';
import OrdersBoard from './OrdersBoard';
import {
  Empty, HealthBadge, HealthRing, PRIORITY, Panel, SEVERITY, StatTile, StatusBadge, daysLate, shortDate, useCommandColors,
} from './commandUi';

const STATUS_COLORS = {
  Pending: 'gray.400', 'In Progress': 'blue.400', pending: 'gray.400', ongoing: 'blue.400', assigned: 'purple.300',
  in_progress: 'blue.400', submitted: 'teal.400', rejected: 'red.400',
};

// A bar split by how much open work sits in each status.
const StatusBar = ({ counts }) => {
  const c = useCommandColors();
  const entries = Object.entries(counts || {}).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (!total) return <Text fontSize="sm" color={c.muted}>No open tasks.</Text>;
  return (
    <Box>
      <Flex h="12px" borderRadius="full" overflow="hidden" bg={c.raised}>
        {entries.map(([status, value]) => (
          <Tooltip key={status} label={`${status.replace('_', ' ')}: ${value}`} hasArrow>
            <Box w={`${(value / total) * 100}%`} bg={STATUS_COLORS[status] || 'orange.300'} />
          </Tooltip>
        ))}
      </Flex>
      <HStack spacing={4} mt={2} flexWrap="wrap">
        {entries.map(([status, value]) => (
          <HStack key={status} spacing={1.5} fontSize="xs">
            <Box w="8px" h="8px" borderRadius="full" bg={STATUS_COLORS[status] || 'orange.300'} />
            <Text color={c.muted} textTransform="capitalize">{status.replace('_', ' ')}</Text>
            <Text fontWeight="700">{value}</Text>
          </HStack>
        ))}
      </HStack>
    </Box>
  );
};

const WorkList = ({ rows, emptyText }) => {
  const c = useCommandColors();
  if (!rows.length) return <Empty>{emptyText}</Empty>;
  return (
    <VStack align="stretch" spacing={2} maxH="360px" overflowY="auto" pr={1}>
      {rows.map((w) => (
        <Flex key={`${w.source}-${w._id}`} gap={3} p={3} bg={c.raised} borderRadius="lg" align="center">
          <Box flex={1} minW={0}>
            <Text fontSize="sm" fontWeight="600" color={c.ink} noOfLines={1}>{w.title}</Text>
            <HStack spacing={2} fontSize="xs" color={c.muted}>
              <Badge fontSize="9px" variant="outline">{w.source}</Badge>
              <Text noOfLines={1}>{w.who}</Text>
            </HStack>
          </Box>
          <Box textAlign="right" flexShrink={0}>
            {w.priority && PRIORITY[w.priority] && w.priority !== 'normal' && <StatusBadge map={PRIORITY} value={w.priority} />}
            <Text fontSize="xs" fontWeight={w.overdue ? '700' : '500'} color={w.overdue ? 'red.500' : c.muted}>
              {w.overdue ? `${daysLate(w.dueDate)}d late` : shortDate(w.dueDate)}
            </Text>
          </Box>
        </Flex>
      ))}
    </VStack>
  );
};

const DepartmentDrill = ({ department, onDepartment, myId }) => {
  const c = useCommandColors();
  const name = DEPARTMENTS.includes(department) ? department : DEPARTMENTS[0];
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [compose, setCompose] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getDepartment(name));
    } catch (e) {
      setError(errorText(e, 'Could not load this department'));
    } finally {
      setLoading(false);
    }
  }, [name]);

  useEffect(() => { setData(null); load(); }, [load]);

  const s = data?.stats;
  return (
    <VStack align="stretch" spacing={5}>
      <Flex gap={2} overflowX="auto" pb={1} sx={{ scrollbarWidth: 'thin' }}>
        {DEPARTMENTS.map((d) => (
          <Button key={d} size="sm" flexShrink={0} borderRadius="full" onClick={() => onDepartment(d)}
            bg={d === name ? '#2d6a4f' : c.surface} color={d === name ? 'white' : c.ink}
            border="1px solid" borderColor={d === name ? '#2d6a4f' : c.border}
            _hover={{ bg: d === name ? '#3a7d5c' : c.soft }}>
            {d}
          </Button>
        ))}
      </Flex>

      {error && (
        <Alert status="error" borderRadius="xl"><AlertIcon />{error}<Button ml="auto" size="sm" onClick={load}>Try again</Button></Alert>
      )}

      {!data ? (
        <VStack align="stretch" spacing={4}>
          <Skeleton h="120px" borderRadius="xl" />
          <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>{[1, 2, 3, 4].map((i) => <Skeleton key={i} h="80px" borderRadius="xl" />)}</SimpleGrid>
        </VStack>
      ) : (
        <>
          <Flex bg={c.surface} border="1px solid" borderColor={c.border} borderRadius="xl" boxShadow={c.shadow} p={5} gap={5}
            align={{ md: 'center' }} direction={{ base: 'column', md: 'row' }}>
            <HStack spacing={4} flex={1} minW={0}>
              <HealthRing health={data.health} size="84px" />
              <Box minW={0}>
                <HStack spacing={2}>
                  <Text fontSize="2xl" fontWeight="800" color={c.ink}>{data.name}</Text>
                  <HealthBadge level={data.health.level} />
                </HStack>
                <Text fontSize="sm" color={c.muted}>
                  Managed by {data.leaders.length ? data.leaders.join(', ') : <b>no one — give someone the manager role</b>}
                </Text>
                <HStack spacing={3} mt={1} fontSize="xs" color={c.muted} flexWrap="wrap">
                  <HStack spacing={1}><Icon as={FiFileText} />
                    <Text>{s.lastReportMissing ? `${s.lastMonth} report missing` : `${s.lastMonth} report sent`}</Text>
                  </HStack>
                  {s.pendingRequests > 0 && <HStack spacing={1}><Icon as={FiInbox} /><Text>{s.pendingRequests} requests waiting</Text></HStack>}
                </HStack>
              </Box>
            </HStack>
            <HStack spacing={2}>
              <Button colorScheme="green" leftIcon={<FiSend />} onClick={() => setCompose(true)}>Give {data.name} an order</Button>
              <Button variant="outline" leftIcon={<FiRefreshCw />} onClick={load} isLoading={loading}>Refresh</Button>
            </HStack>
          </Flex>

          <SimpleGrid columns={{ base: 2, md: 3, xl: 6 }} spacing={3}>
            <StatTile label="Staff" value={s.headcount} icon={FiUsers} tone="teal" />
            <StatTile label="Open tasks" value={s.openTasks} icon={FiClock} tone="blue" />
            <StatTile label="Overdue" value={s.overdueTasks} hint={s.openTasks ? `${Math.round((s.overdueTasks / s.openTasks) * 100)}% of open` : undefined} icon={FiAlertTriangle} tone="red" />
            <StatTile label="Done · 30 days" value={s.doneLast30} icon={FiCheckCircle} tone="green" />
            <StatTile label="Open orders" value={s.openDirectives} hint={s.orderProgress === null ? 'none running' : `${s.orderProgress}% done on average`} icon={FiFlag} tone="purple" />
            <StatTile label="Blocked work" value={s.blockedItems} icon={FiZap} tone="orange" />
          </SimpleGrid>

          <SimpleGrid columns={{ base: 1, xl: 2 }} spacing={5}>
            <Panel title="Gaps & risks" icon={FiAlertTriangle}>
              {data.health.risks.length ? (
                <VStack align="stretch" spacing={2}>
                  {data.health.risks.map((r, i) => (
                    <HStack key={i} p={3} borderRadius="lg" bg={c.raised} borderLeft="3px solid" borderLeftColor={`${SEVERITY[r.severity].color}.400`} spacing={3}>
                      <Badge colorScheme={SEVERITY[r.severity].color} fontSize="9px">{SEVERITY[r.severity].label}</Badge>
                      <Text fontSize="sm" flex={1}>{r.message}</Text>
                      <Text fontSize="10px" textTransform="uppercase" color={c.muted}>{r.area}</Text>
                    </HStack>
                  ))}
                </VStack>
              ) : <Empty>No gaps found — this department is on track.</Empty>}
            </Panel>
            <Panel title="How the work is going" icon={FiClock}>
              <StatusBar counts={data.statusCounts} />
              <Text fontSize="xs" fontWeight="800" textTransform="uppercase" letterSpacing="0.08em" color={c.muted} mt={5} mb={2}>
                High-priority work coming up
              </Text>
              <WorkList rows={data.urgentWork} emptyText="No high-priority work waiting." />
            </Panel>
          </SimpleGrid>

          <SimpleGrid columns={{ base: 1, xl: 2 }} spacing={5}>
            <Panel title="Overdue work" icon={FiAlertTriangle}
              action={<Badge colorScheme={data.overdueWork.length ? 'red' : 'green'} borderRadius="full">{data.overdueWork.length}</Badge>}>
              <WorkList rows={data.overdueWork} emptyText="Nothing is overdue." />
            </Panel>
            <Panel title="People" icon={FiUsers}>
              {data.members.length ? (
                <Box maxH="360px" overflowY="auto">
                  <Table size="sm" variant="simple">
                    <Thead position="sticky" top={0} bg={c.surface} zIndex={1}>
                      <Tr><Th>Name</Th><Th isNumeric>Open</Th><Th isNumeric>Late</Th><Th isNumeric>Done 30d</Th></Tr>
                    </Thead>
                    <Tbody>
                      {data.members.map((m) => (
                        <Tr key={m._id}>
                          <Td>
                            <HStack spacing={2}>
                              <Avatar size="xs" name={m.name} bg={m.isLeader ? '#2d6a4f' : 'gray.400'} color="white" />
                              <Box minW={0}>
                                <Text fontSize="sm" fontWeight="600" noOfLines={1}>{m.name}{m.isLeader && <Badge ml={1} colorScheme="green" fontSize="8px">Manager</Badge>}</Text>
                                <Text fontSize="xs" color={c.muted} noOfLines={1}>{m.jobTitle || m.role}</Text>
                              </Box>
                            </HStack>
                          </Td>
                          <Td isNumeric>{m.open}</Td>
                          <Td isNumeric color={m.overdue ? 'red.500' : undefined} fontWeight={m.overdue ? '700' : undefined}>{m.overdue}</Td>
                          <Td isNumeric>{m.doneLast30}</Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                </Box>
              ) : <Empty>No active staff found in this department.</Empty>}
            </Panel>
          </SimpleGrid>

          <Box>
            <Text fontWeight="800" fontSize="lg" color={c.ink} mb={3}>Plans & orders for {data.name}</Text>
            <OrdersBoard department={data.name} myId={myId} composeOnOpen={compose} onComposeHandled={() => setCompose(false)} />
          </Box>
        </>
      )}
    </VStack>
  );
};

export default DepartmentDrill;
