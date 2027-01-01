import { useCallback, useEffect, useState } from 'react';
import {
  Alert, AlertIcon, Badge, Box, Button, Flex, HStack, Icon, SimpleGrid, Skeleton, Text, VStack,
} from '@chakra-ui/react';
import {
  FiAlertTriangle, FiCheckCircle, FiClock, FiFlag, FiLayers, FiRefreshCw, FiSend, FiUsers,
} from 'react-icons/fi';
import { getOverview, errorText } from './commandApi';
import {
  Empty, HealthBadge, HealthRing, Panel, SEVERITY, StatTile, useCommandColors,
} from './commandUi';

const DepartmentCard = ({ dept, onOpen }) => {
  const c = useCommandColors();
  const s = dept.stats;
  const worst = dept.health.risks[0];
  return (
    <Flex
      as="button"
      type="button"
      onClick={() => onOpen(dept.name)}
      direction="column"
      textAlign="left"
      bg={c.surface}
      border="1px solid"
      borderColor={c.border}
      borderRadius="xl"
      boxShadow={c.shadow}
      p={4}
      gap={3}
      minW={0}
      position="relative"
      overflow="hidden"
      transition="transform .15s ease, box-shadow .15s ease"
      _hover={{ transform: 'translateY(-3px)', borderColor: c.accent }}
    >
      <Box position="absolute" top={0} left={0} right={0} h="3px"
        bg={dept.health.level === 'at_risk' ? 'red.400' : dept.health.level === 'watch' ? 'orange.300' : 'green.400'} />
      <Flex align="center" gap={3}>
        <HealthRing health={dept.health} size="54px" />
        <Box minW={0} flex={1}>
          <Text fontWeight="800" color={c.ink} noOfLines={1}>{dept.name}</Text>
          <Text fontSize="xs" color={c.muted} noOfLines={1}>
            {dept.leaders.length ? dept.leaders.join(', ') : 'No manager account'}
          </Text>
          <Box mt={1}><HealthBadge level={dept.health.level} /></Box>
        </Box>
      </Flex>
      <SimpleGrid columns={4} spacing={1} textAlign="center">
        {[
          ['Staff', s.headcount],
          ['Open', s.openTasks],
          ['Late', s.overdueTasks],
          ['Orders', s.openDirectives],
        ].map(([label, value]) => (
          <Box key={label} bg={c.raised} borderRadius="md" py={1.5}>
            <Text fontSize="md" fontWeight="800" color={label === 'Late' && value ? 'red.500' : c.ink}>{value}</Text>
            <Text fontSize="10px" color={c.muted} textTransform="uppercase" letterSpacing="0.05em">{label}</Text>
          </Box>
        ))}
      </SimpleGrid>
      <HStack spacing={1.5} minH="20px">
        {worst ? (
          <>
            <Icon as={FiAlertTriangle} color={`${SEVERITY[worst.severity].color}.500`} boxSize={3.5} flexShrink={0} />
            <Text fontSize="xs" color={c.muted} noOfLines={1}>{worst.message}</Text>
          </>
        ) : (
          <>
            <Icon as={FiCheckCircle} color="green.500" boxSize={3.5} />
            <Text fontSize="xs" color={c.muted}>No gaps found</Text>
          </>
        )}
      </HStack>
    </Flex>
  );
};

const CommandCentre = ({ onOpenDepartment, onOpenOrders }) => {
  const c = useCommandColors();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getOverview());
    } catch (e) {
      setError(errorText(e, 'Could not load the departments'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) {
    return (
      <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={4}>
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} h="150px" borderRadius="xl" />)}
      </SimpleGrid>
    );
  }
  if (error && !data) {
    return (
      <Alert status="error" borderRadius="xl">
        <AlertIcon />{error}
        <Button ml="auto" size="sm" onClick={load}>Try again</Button>
      </Alert>
    );
  }

  const t = data.totals;
  const sorted = [...data.departments].sort((a, b) => a.health.score - b.health.score);
  return (
    <VStack align="stretch" spacing={5}>
      <Flex
        borderRadius="2xl"
        p={{ base: 5, md: 6 }}
        color="white"
        bgGradient="linear(120deg, #1a2e22 0%, #2d6a4f 60%, #40916c 100%)"
        boxShadow="0 18px 40px -20px rgba(26,46,34,0.8)"
        direction={{ base: 'column', md: 'row' }}
        gap={5}
        align={{ md: 'center' }}
      >
        <Box flex={1}>
          <Text fontSize="xs" fontWeight="700" letterSpacing="0.12em" textTransform="uppercase" opacity={0.7}>
            Operations command centre
          </Text>
          <Text fontSize={{ base: 'xl', md: '2xl' }} fontWeight="800" mt={1}>
            {t.atRisk ? `${t.atRisk} department${t.atRisk > 1 ? 's need' : ' needs'} attention` : 'All departments are on track'}
          </Text>
          <Text fontSize="sm" opacity={0.8} mt={1}>
            {t.headcount} staff · {t.openTasks} open tasks · {t.overdueTasks} overdue · {t.doneLast30} finished in 30 days
          </Text>
        </Box>
        <HStack spacing={3}>
          <Button leftIcon={<FiSend />} bg="white" color="#1a2e22" _hover={{ bg: '#e8f3ec' }} onClick={() => onOpenOrders(true)}>
            Give an order
          </Button>
          <Button leftIcon={<FiRefreshCw />} variant="outline" color="white" borderColor="whiteAlpha.500"
            _hover={{ bg: 'whiteAlpha.200' }} onClick={load} isLoading={loading}>
            Refresh
          </Button>
        </HStack>
      </Flex>

      <SimpleGrid columns={{ base: 2, md: 3, xl: 6 }} spacing={3}>
        <StatTile label="Average health" value={`${t.averageHealth}`} hint="out of 100" icon={FiLayers} tone="green" />
        <StatTile label="Staff" value={t.headcount} hint="active" icon={FiUsers} tone="teal" />
        <StatTile label="Open tasks" value={t.openTasks} hint={`${t.doneLast30} done in 30 days`} icon={FiClock} tone="blue" />
        <StatTile label="Overdue" value={t.overdueTasks} hint="tasks past due" icon={FiAlertTriangle} tone="red" />
        <StatTile label="Open orders" value={t.openDirectives} hint={`${t.overdueDirectives} late`} icon={FiFlag} tone="purple" onClick={() => onOpenOrders(false)} />
        <StatTile label="Need attention" value={t.atRisk + t.watch} hint={`${t.atRisk} at risk · ${t.watch} watch`} icon={FiAlertTriangle} tone="orange" />
      </SimpleGrid>

      <Flex gap={5} direction={{ base: 'column', xl: 'row' }} align="stretch">
        <Box flex={2} minW={0}>
          <Flex align="baseline" mb={3} gap={2}>
            <Text fontWeight="800" fontSize="lg" color={c.ink}>Departments</Text>
            <Text fontSize="xs" color={c.muted}>Weakest first · open one to see its work, people and gaps</Text>
          </Flex>
          <SimpleGrid columns={{ base: 1, md: 2, '2xl': 3 }} spacing={4}>
            {sorted.map((dept) => <DepartmentCard key={dept.name} dept={dept} onOpen={onOpenDepartment} />)}
          </SimpleGrid>
        </Box>
        <Box flex={1} minW={{ xl: '320px' }}>
          <Panel title="Gaps & risks" icon={FiAlertTriangle}
            action={<Badge colorScheme={data.topRisks.length ? 'red' : 'green'} borderRadius="full">{data.topRisks.length}</Badge>}>
            {data.topRisks.length ? (
              <VStack align="stretch" spacing={2.5}>
                {data.topRisks.map((risk, i) => (
                  <Flex
                    key={`${risk.department}-${i}`}
                    as="button"
                    type="button"
                    onClick={() => onOpenDepartment(risk.department)}
                    gap={3}
                    p={3}
                    textAlign="left"
                    borderRadius="lg"
                    bg={c.raised}
                    borderLeft="3px solid"
                    borderLeftColor={`${SEVERITY[risk.severity].color}.400`}
                    _hover={{ bg: c.soft }}
                  >
                    <Box minW={0}>
                      <HStack spacing={2}>
                        <Text fontSize="xs" fontWeight="800" color={c.ink}>{risk.department}</Text>
                        <Badge colorScheme={SEVERITY[risk.severity].color} fontSize="9px">{SEVERITY[risk.severity].label}</Badge>
                      </HStack>
                      <Text fontSize="sm" color={c.muted} mt={0.5}>{risk.message}</Text>
                    </Box>
                  </Flex>
                ))}
              </VStack>
            ) : <Empty>No serious gaps right now.</Empty>}
          </Panel>
          <Text fontSize="11px" color={c.muted} mt={2} textAlign="right">
            Updated {new Date(data.generatedAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </Box>
      </Flex>
    </VStack>
  );
};

export default CommandCentre;
