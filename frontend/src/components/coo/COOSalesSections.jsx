import { useEffect, useState } from 'react';
import {
  Badge, Box, Button, Collapse, Drawer, DrawerBody, DrawerCloseButton, DrawerContent, DrawerHeader, DrawerOverlay,
  Flex, Grid, HStack, Heading, Icon, Input, InputGroup, InputLeftElement, Select, SimpleGrid, Stack, Text,
  useBreakpointValue,
} from '@chakra-ui/react';
import { FiChevronDown, FiChevronRight, FiChevronUp, FiSearch } from 'react-icons/fi';
import {
  Bar, Card, Change, DayDots, Person, RECORDING, SmallChange, StatusBadge, ago, compactMoney, money, percent, plural, useCooColors,
} from './cooUi';
import SalesChart from './SalesChart';
import axiosInstance from '../../services/axiosInstance';

export const byValue = (a, b) => b.completedValue - a.completedValue || b.completed - a.completed || a.name.localeCompare(b.name);
const missingText = (missing) => Object.entries(missing).filter(([, count]) => count)
  .map(([field, count]) => `${count} without ${field}`).join(', ');

const ETHIOPIA = 'Africa/Addis_Ababa';
const dayText = (value) => new Date(value).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: ETHIOPIA });
const timeText = (value) => new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: ETHIOPIA });

// Sales entered long after they were made, or many at once, in this period.
const entryText = (entry) => [
  entry?.late ? `${entry.late} entered late` : '',
  entry?.batched ? `${entry.batched} entered in a batch` : '',
].filter(Boolean).join(', ');

const batchText = ({ at, count, minutes }) => `${count} sales entered within ${plural(minutes, 'minute')} on ${dayText(at)} at ${timeText(at)}`;

const PACE = {
  reached: { label: '✓ Reached', badge: 'green' },
  on_pace: { label: '→ On pace', badge: 'teal' },
  behind: { label: '! Behind', badge: 'orange' },
};
const mainTarget = (agent) => agent.targets.monthly || agent.targets.weekly;

export const Figure = ({ label, value }) => {
  const { muted, elevated, border } = useCooColors();
  return (
    <Box minW={0} p={3} borderRadius="xl" bg={elevated} border="1px solid" borderColor={border}>
      <Text fontSize={{ base: 'lg', md: 'xl' }} fontWeight="800" lineHeight="1.3" fontVariantNumeric="tabular-nums">
        {value}
      </Text>
      <Text fontSize="xs" color={muted} mt={0.5}>{label}</Text>
    </Box>
  );
};

export const Empty = ({ children }) => {
  const { muted } = useCooColors();
  return <Text py={5} fontSize="sm" color={muted}>{children}</Text>;
};

const Target = ({ target }) => {
  const { muted } = useCooColors();
  if (!target) return <Text fontSize="xs" color={muted}>No target set</Text>;
  return (
    <Box>
      <Flex justify="space-between" align="center" gap={2} mb={1.5}>
        <Text fontSize="xs" fontWeight="600" fontVariantNumeric="tabular-nums">{target.achieved} of {target.goal} deals</Text>
        <Badge fontSize="10px" colorScheme={PACE[target.pace].badge} variant="subtle" borderRadius="full" px={2} textTransform="none">
          {PACE[target.pace].label}
        </Badge>
      </Flex>
      <Bar value={target.achieved} max={target.goal} />
    </Box>
  );
};

const RowList = ({ children }) => <Card p={{ base: 0, md: 0 }} overflow="hidden">{children}</Card>;

const Row = ({ columns, children, ...props }) => {
  const { border, hover } = useCooColors();
  return (
    <Grid
      as="button"
      w="100%"
      textAlign="left"
      templateColumns={columns}
      gap={{ base: 2, md: 3, lg: 5 }}
      alignItems="center"
      px={{ base: 4, md: 5 }}
      py={3.5}
      borderBottom="1px solid"
      borderColor={border}
      _last={{ borderBottom: 0 }}
      transition="background 0.15s ease"
      _hover={{ bg: hover }}
      _focusVisible={{ boxShadow: 'inset 0 0 0 2px var(--chakra-colors-teal-400)', outline: 'none' }}
      {...props}
    >
      {children}
    </Grid>
  );
};

const HeaderRow = ({ columns, labels }) => {
  const { border, muted, elevated } = useCooColors();
  return (
    <Grid
      display={{ base: 'none', lg: 'grid' }}
      templateColumns={columns}
      gap={5}
      px={5}
      py={3}
      bg={elevated}
      borderBottom="1px solid"
      borderColor={border}
    >
      {labels.map((label) => (
        <Text key={label} fontSize="11px" fontWeight="800" textTransform="uppercase" letterSpacing="0.06em" color={muted}>
          {label}
        </Text>
      ))}
    </Grid>
  );
};

const PEOPLE_COLUMNS = '36px 1.6fr 1fr 0.6fr 1.4fr 1.3fr 0.9fr';
const PEOPLE_SORTS = {
  value: ['Sales value', byValue],
  deals: ['Deals', (a, b) => b.completed - a.completed || byValue(a, b)],
  target: ['Target progress', (a, b) => (mainTarget(b)?.percent ?? -1) - (mainTarget(a)?.percent ?? -1) || byValue(a, b)],
  followups: ['Follow-ups done', (a, b) => b.followups - a.followups || byValue(a, b)],
};

export const People = ({ agents, closedSales, bestTraining, onAgent }) => {
  const { surface, muted, border, elevated } = useCooColors();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('value');
  const [showAll, setShowAll] = useState(false);
  const term = search.trim().toLowerCase();
  const sorted = [...agents].sort(PEOPLE_SORTS[sort][1]);
  const busy = sorted.filter((a) => a.completed || a.added || a.followups || mainTarget(a));
  const visible = term ? sorted.filter((a) => a.name.toLowerCase().includes(term)) : showAll ? sorted : busy;
  const hidden = sorted.length - busy.length;

  return (
    <Stack spacing={4}>
      <Flex gap={3} wrap={{ base: 'wrap', sm: 'nowrap' }}>
        <InputGroup flex={1}>
          <InputLeftElement pointerEvents="none" color={muted}>
            <Icon as={FiSearch} boxSize={4} />
          </InputLeftElement>
          <Input
            bg={surface}
            borderColor={border}
            borderRadius="xl"
            placeholder="Search a person"
            aria-label="Search a person"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </InputGroup>
        <Select
          bg={surface}
          borderColor={border}
          borderRadius="xl"
          w={{ base: '100%', sm: '220px' }}
          flexShrink={0}
          fontWeight="600"
          fontSize="sm"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sort people by"
        >
          {Object.entries(PEOPLE_SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        </Select>
      </Flex>
      <RowList>
        <HeaderRow columns={PEOPLE_COLUMNS} labels={['#', 'Person', 'Sales value', 'Deals', 'Best-selling training', 'Target', 'Recording']} />
        {!visible.length && <Box px={5}><Empty>{term ? 'No one matches that name.' : 'No sales activity in this period.'}</Empty></Box>}
        {visible.map((agent, index) => (
          <Row key={agent.agentId} columns={{ base: '24px 1fr auto', lg: PEOPLE_COLUMNS }} onClick={() => onAgent(agent.agentId)}>
            <Flex
              w="24px"
              h="24px"
              borderRadius="full"
              bg={index < 3 ? 'teal.500' : elevated}
              color={index < 3 ? 'white' : muted}
              align="center"
              justify="center"
              fontSize="xs"
              fontWeight="800"
            >
              {index + 1}
            </Flex>
            <Person name={agent.name} detail={bestTraining(agent.agentId) || 'No training sold in this period'} detailDisplay={{ lg: 'none' }} />
            <Box textAlign={{ base: 'right', lg: 'left' }}>
              <Text fontSize={{ base: 'sm', md: 'md' }} fontWeight="800" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
                {money(agent.completedValue)}
              </Text>
              <Text display={{ lg: 'none' }} fontSize="xs" color={muted}>{plural(agent.completed, 'deal')}</Text>
              <SmallChange current={agent.completedValue} previous={agent.previousValue} />
            </Box>
            <Text display={{ base: 'none', lg: 'block' }} fontWeight="700" fontVariantNumeric="tabular-nums">{agent.completed}</Text>
            <Box display={{ base: 'none', lg: 'block' }}><Text fontSize="sm" noOfLines={2}>{bestTraining(agent.agentId) || '—'}</Text></Box>
            <Box display={{ base: 'none', lg: 'block' }}><Target target={mainTarget(agent)} /></Box>
            <Box display={{ base: 'none', lg: 'block' }}>{agent.recording ? <StatusBadge status={agent.recording.status} /> : '—'}</Box>
          </Row>
        ))}
      </RowList>
      {!term && hidden > 0 && (
        <Button variant="ghost" size="sm" colorScheme="teal" alignSelf="center" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Hide people with no activity' : `Show ${hidden} more with no activity in this period`}
        </Button>
      )}
      {closedSales?.deals > 0 && (
        <Text fontSize="xs" color={muted} textAlign="center">
          Only active sales accounts are listed. The totals also include {plural(closedSales.deals, 'sale')} worth {money(closedSales.value)} by closed accounts.
        </Text>
      )}
    </Stack>
  );
};

const TRAINING_SORTS = {
  value: ['Sales value', (a, b) => b.value - a.value],
  deals: ['Deals', (a, b) => b.deals - a.deals],
  interested: ['Interested customers', (a, b) => b.interested - a.interested],
};

export const Trainings = ({ trainings, openKey, onOpen, onAgent }) => {
  const { surface, muted, hover, border, elevated } = useCooColors();
  const [sort, setSort] = useState('value');
  const rows = [...trainings].sort((a, b) => TRAINING_SORTS[sort][1](a, b) || b.value - a.value || b.interested - a.interested);
  const max = Math.max(...rows.map((t) => t[sort]), 0);

  return (
    <Stack spacing={4}>
      <Flex gap={3} align="center" justify="space-between" wrap="wrap">
        <Text fontSize="sm" color={muted}>Interested means open customers right now, whatever period is chosen.</Text>
        <Select
          bg={surface}
          borderColor={border}
          borderRadius="xl"
          w={{ base: '100%', sm: '220px' }}
          flexShrink={0}
          fontWeight="600"
          fontSize="sm"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sort trainings by"
        >
          {Object.entries(TRAINING_SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        </Select>
      </Flex>
      <RowList>
        {!rows.length && <Box px={5}><Empty>No trainings to show.</Empty></Box>}
        {rows.map((training) => {
          const open = openKey === training.key;
          return (
            <Box key={training.key} borderBottom="1px solid" borderColor={border} _last={{ borderBottom: 0 }}>
              <Row columns="1fr" border={0} aria-expanded={open} onClick={() => onOpen(open ? null : training.key)}>
                <Box minW={0}>
                  <Flex justify="space-between" align="center" gap={3} mb={2}>
                    <Text fontWeight="700" fontSize="sm" noOfLines={2}>{training.name}</Text>
                    <Text fontWeight="800" fontSize="md" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
                      {money(training.value)}
                    </Text>
                  </Flex>
                  <Bar value={training[sort]} max={max} />
                  <Flex justify="space-between" align="center" mt={2} fontSize="xs" color={muted} gap={2}>
                    <Text>
                      {plural(training.deals, 'deal')} · {training.interested.toLocaleString()} interested
                      {training.deals > 0 && ` · ${compactMoney(training.value / training.deals)} average`}{' '}
                      <SmallChange current={training.value} previous={training.previousValue} />
                    </Text>
                    <HStack spacing={1} whiteSpace="nowrap" fontWeight="600">
                      <Text>{open ? 'Hide sellers' : 'Sellers'}</Text>
                      <Icon as={open ? FiChevronUp : FiChevronDown} boxSize={3.5} />
                    </HStack>
                  </Flex>
                </Box>
              </Row>
              <Collapse in={open} unmountOnExit>
                <Box px={{ base: 4, md: 5 }} pb={4} pt={1} bg={elevated}>
                  {!training.sellers.length && <Text fontSize="sm" color={muted}>No one sold this training in this period.</Text>}
                  <Stack spacing={1}>
                    {training.sellers.map((seller) => (
                      <Flex
                        key={seller.agentId}
                        as="button"
                        w="100%"
                        minH="42px"
                        px={3}
                        align="center"
                        justify="space-between"
                        gap={3}
                        borderRadius="lg"
                        _hover={{ bg: hover }}
                        onClick={() => seller.agentId !== 'closed' && onAgent(seller.agentId)}
                        cursor={seller.agentId === 'closed' ? 'default' : 'pointer'}
                      >
                        <Text fontSize="sm" fontWeight="600" noOfLines={1} textAlign="left">{seller.name}</Text>
                        <HStack spacing={2}>
                          <Text fontSize="sm" fontWeight="700" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
                            {money(seller.value)} · {plural(seller.deals, 'deal')}
                          </Text>
                          <Icon as={FiChevronRight} color={muted} boxSize={4} />
                        </HStack>
                      </Flex>
                    ))}
                  </Stack>
                </Box>
              </Collapse>
            </Box>
          );
        })}
      </RowList>
    </Stack>
  );
};

const RECORDING_COLUMNS = '1.6fr 0.9fr 1.2fr 0.7fr 0.7fr 1.5fr';
const STATUS_ORDER = Object.keys(RECORDING);

export const Recording = ({ agents, days, ready, onAgent }) => {
  const { muted, surface, border } = useCooColors();
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const team = agents.filter((a) => a.recording).sort((a, b) => (
    STATUS_ORDER.indexOf(a.recording.status) - STATUS_ORDER.indexOf(b.recording.status)
    || b.recording.activeDays - a.recording.activeDays
    || (b.recording.updated + b.recording.recorded) - (a.recording.updated + a.recording.recorded)
    || a.name.localeCompare(b.name)));
  const term = search.trim().toLowerCase();
  const visible = team.filter((a) => (status === 'all' || a.recording.status === status) && a.name.toLowerCase().includes(term));
  const statuses = STATUS_ORDER.filter((key) => team.some((a) => a.recording.status === key));

  return (
    <Stack spacing={4}>
      {!ready && (
        <Card borderLeft="4px solid" borderLeftColor="teal.400">
          <Text fontWeight="700" fontSize="sm">Still collecting update history</Text>
          <Text fontSize="sm" color={muted} mt={0.5}>
            Updates are counted from the day this version went live. No one is marked irregular or inactive until 6 working days have been collected.
          </Text>
        </Card>
      )}
      <Flex gap={3} align="center" justify="space-between" wrap="wrap">
        <InputGroup maxW={{ md: '340px' }}>
          <InputLeftElement pointerEvents="none" color={muted}>
            <Icon as={FiSearch} boxSize={4} />
          </InputLeftElement>
          <Input
            bg={surface}
            borderColor={border}
            borderRadius="xl"
            placeholder="Search a person"
            aria-label="Search a person"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </InputGroup>
        <HStack spacing={2} overflowX="auto" pb={1} sx={{ scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
          {['all', ...statuses].map((key) => (
            <Button
              key={key}
              size="sm"
              flexShrink={0}
              borderRadius="full"
              variant={status === key ? 'solid' : 'outline'}
              colorScheme={status === key ? 'teal' : 'gray'}
              aria-pressed={status === key}
              onClick={() => setStatus(key)}
            >
              {key === 'all' ? 'Everyone' : RECORDING[key].label} ({key === 'all' ? team.length : team.filter((a) => a.recording.status === key).length})
            </Button>
          ))}
        </HStack>
      </Flex>
      {status !== 'all' && <Text fontSize="sm" color={muted}>{RECORDING[status].hint}.</Text>}
      <RowList>
        <HeaderRow columns={RECORDING_COLUMNS} labels={['Person', 'Status', 'Last 6 working days', 'Added', 'Updated', 'Missing or late']} />
        {!visible.length && <Box px={5}><Empty>No one matches.</Empty></Box>}
        {visible.map(({ agentId, name, recording, entry }) => (
          <Row key={agentId} columns={{ base: '1fr auto', lg: RECORDING_COLUMNS }} onClick={() => onAgent(agentId)}>
            <Person name={name} detail={ago(recording.lastRecordedAt)} />
            <Box><StatusBadge status={recording.status} /></Box>
            <DayDots days={days} flags={recording.dayFlags} />
            <Text display={{ base: 'none', lg: 'block' }} fontWeight="700" fontVariantNumeric="tabular-nums">{recording.recorded}</Text>
            <Text display={{ base: 'none', lg: 'block' }} fontWeight="700" fontVariantNumeric="tabular-nums">{recording.updated}</Text>
            <Text display={{ lg: 'none' }} fontSize="xs" color={muted} textAlign="right">
              {recording.recorded} added<br />{recording.updated} updated
            </Text>
            <Box gridColumn={{ base: '1 / -1', lg: 'auto' }} display={{ base: recording.incomplete || entryText(entry) ? 'block' : 'none', lg: 'block' }}>
              <Text
                fontSize="xs"
                color={recording.incomplete ? 'orange.500' : muted}
                fontWeight={recording.incomplete ? '600' : '400'}
                display={{ base: recording.incomplete ? 'block' : 'none', lg: 'block' }}
              >
                {recording.incomplete ? `${recording.incomplete} of ${recording.checked} incomplete: ${missingText(recording.missing)}`
                  : recording.checked ? 'All complete' : '—'}
              </Text>
              {entryText(entry) && <Text fontSize="xs" color="orange.500" fontWeight="600">Sales {entryText(entry)}</Text>}
            </Box>
          </Row>
        ))}
      </RowList>
    </Stack>
  );
};

const Section = ({ title, children }) => (
  <Box>
    <Heading size="xs" textTransform="uppercase" letterSpacing="0.06em" color="gray.500" mb={3}>{title}</Heading>
    {children}
  </Box>
);

const FIRST_SALES = 8;

// Every sale this person completed in the chosen period.
const AgentSales = ({ agentId, choice, periodKey, asOf }) => {
  const { muted, border } = useCooColors();
  const [sales, setSales] = useState(null);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => { setSales(null); setShowAll(false); }, [agentId, periodKey]);
  useEffect(() => {
    let active = true;
    setFailed(false);
    axiosInstance.get(`/coo-dashboard/sales/people/${agentId}`, { params: { ...choice, date: choice.date || undefined } })
      .then((response) => active && setSales(response.data.sales))
      .catch(() => active && setFailed(true));
    return () => { active = false; };
    // `periodKey` stands for `choice`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, periodKey, asOf, tries]);

  if (!sales && failed) return <Button size="sm" variant="outline" onClick={() => setTries(tries + 1)}>Could not load the sales. Try again</Button>;
  if (!sales) return <Text fontSize="sm" color={muted}>Loading sales…</Text>;
  if (!sales.length) return <Text fontSize="sm" color={muted}>No completed sales in this period.</Text>;
  return (
    <>
      {(showAll ? sales : sales.slice(0, FIRST_SALES)).map((sale) => (
        <Flex key={sale.id} justify="space-between" align="center" gap={3} py={2} borderBottom="1px solid" borderColor={border}>
          <Box minW={0}>
            <Text fontSize="sm" fontWeight="600">{sale.training}</Text>
            <Text fontSize="xs" color={muted}>
              {new Date(sale.on).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: ETHIOPIA })}
            </Text>
            {(sale.lateDays > 0 || sale.batch) && (
              <Flex gap={1} mt={1} wrap="wrap">
                {sale.lateDays > 0 && (
                  <Badge colorScheme="orange" variant="subtle" fontSize="10px" textTransform="none" title={`Entered ${dayText(sale.enteredAt)} at ${timeText(sale.enteredAt)}`}>
                    Entered {plural(sale.lateDays, 'working day')} later
                  </Badge>
                )}
                {sale.batch && (
                  <Badge colorScheme="orange" variant="subtle" fontSize="10px" textTransform="none" title={batchText(sale.batch)}>
                    Batch of {sale.batch.count}, {dayText(sale.batch.at)}
                  </Badge>
                )}
              </Flex>
            )}
          </Box>
          <Text fontSize="sm" fontWeight="700" whiteSpace="nowrap">{sale.value ? money(sale.value) : 'No price entered'}</Text>
        </Flex>
      ))}
      {!showAll && sales.length > FIRST_SALES && (
        <Button size="sm" variant="ghost" colorScheme="teal" mt={2} onClick={() => setShowAll(true)}>Show all {sales.length} sales</Button>
      )}
    </>
  );
};

export const AgentDetail = ({ agent, trainings, trend, days, periodLabel, compareLabel, running, choice, periodKey, asOf, onClose }) => {
  const { muted, surface, elevated, border } = useCooColors();
  const placement = useBreakpointValue({ base: 'bottom', md: 'right' }, { ssr: false });
  const mobile = placement === 'bottom';
  const recording = agent?.recording;
  const neglected = agent ? agent.overdue + agent.never_contacted : 0;

  return (
    <Drawer isOpen={Boolean(agent)} onClose={onClose} placement={placement} size="md">
      <DrawerOverlay backdropFilter="blur(4px)" />
      <DrawerContent
        bg={surface}
        maxH={mobile ? '88dvh' : undefined}
        borderTopRadius={mobile ? '2xl' : undefined}
        borderBottomRadius={mobile ? 0 : undefined}
      >
        <DrawerCloseButton size="lg" />
        {agent && (
          <>
            <DrawerHeader pr={14} borderBottom="1px solid" borderColor={border}>
              <Person name={agent.name} detail={periodLabel} />
            </DrawerHeader>
            <DrawerBody py={5} pb="calc(24px + env(safe-area-inset-bottom))">
              <Stack spacing={6}>
                <Box p={4} borderRadius="2xl" bg={elevated} border="1px solid" borderColor={border}>
                  <Text fontSize="xs" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={muted}>
                    Completed sales
                  </Text>
                  <Text fontSize="3xl" fontWeight="800" lineHeight="1.2" fontVariantNumeric="tabular-nums" my={1}>
                    {money(agent.completedValue)}
                  </Text>
                  {compareLabel && <Change current={agent.completedValue} previous={agent.previousValue} label={compareLabel} />}
                </Box>

                <SimpleGrid columns={3} spacing={3}>
                  <Figure label="Deals" value={agent.completed} />
                  <Figure label="Follow-ups" value={agent.followups} />
                  <Figure label="Sold rate" value={percent(agent.conversionRate)} />
                </SimpleGrid>

                {agent.trend && (
                  <Section title={trend.unit === 'month' ? 'Sales per month' : 'Sales per day'}>
                    <SalesChart
                      points={trend.points.map(({ key }, index) => ({ key, ...agent.trend[index] }))}
                      unit={trend.unit}
                      label={`Sales by ${agent.name}`}
                      h="180px"
                    />
                  </Section>
                )}

                <Section title="Each sale">
                  {entryText(agent.entry) && (
                    <Box bg="orange.50" _dark={{ bg: 'orange.900' }} borderRadius="md" px={3} py={2} mb={3} fontSize="sm">
                      <Text fontWeight="600">
                        {plural(agent.completed, 'sale')} in this period: {entryText(agent.entry)}.
                      </Text>
                      {agent.entry.batches.slice(0, 3).map((batch) => (
                        <Text key={String(batch.at)} fontSize="xs">{batchText(batch)}.</Text>
                      ))}
                      {agent.entry.late > 0 && (
                        <Text fontSize="xs">Late means entered 2 or more working days after the sale date.</Text>
                      )}
                      <Text fontSize="xs" color={muted} mt={1}>Ask them whether these were sold on the dates shown.</Text>
                    </Box>
                  )}
                  <AgentSales agentId={agent.agentId} choice={choice} periodKey={periodKey} asOf={asOf} />
                </Section>

                <Section title="Target from the sales manager">
                  <Stack spacing={3}>
                    {[['monthly', running ? 'This month' : 'Month'], ['weekly', running ? 'This week' : 'Week']].filter(([type]) => agent.targets[type]).map(([type, label]) => (
                      <Box key={type} p={3} borderRadius="xl" bg={elevated} border="1px solid" borderColor={border}>
                        <Text fontSize="xs" fontWeight="600" color={muted} mb={1.5}>
                          {label}{running ? ` · ${plural(agent.targets[type].daysLeft, 'day')} left` : ' target in that period'}
                        </Text>
                        <Target target={agent.targets[type]} />
                      </Box>
                    ))}
                    {!mainTarget(agent) && <Text fontSize="sm" color={muted}>No target set.</Text>}
                  </Stack>
                </Section>

                <Section title="Trainings sold">
                  {!trainings.length && <Text fontSize="sm" color={muted}>None in this period.</Text>}
                  <Stack spacing={3}>
                    {trainings.map((training) => (
                      <Box key={training.key}>
                        <Flex justify="space-between" gap={3} fontSize="sm" mb={1.5}>
                          <Text fontWeight="600">{training.name}</Text>
                          <Text fontWeight="700" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
                            {money(training.value)} · {plural(training.deals, 'deal')}
                          </Text>
                        </Flex>
                        <Bar value={training.value} max={trainings[0].value} />
                      </Box>
                    ))}
                  </Stack>
                </Section>

                {recording && (
                  <Section title="Recording">
                    <Box p={3.5} borderRadius="xl" bg={elevated} border="1px solid" borderColor={border}>
                      <Flex justify="space-between" align="center" gap={3} wrap="wrap">
                        <StatusBadge status={recording.status} />
                        <DayDots days={days} flags={recording.dayFlags} />
                      </Flex>
                      <Text fontSize="sm" color={muted} mt={3}>
                        {RECORDING[recording.status].hint}. {ago(recording.lastRecordedAt)}.
                      </Text>
                      <Text fontSize="sm" fontWeight="600" mt={2}>
                        {plural(recording.recorded, 'record')} added, {recording.updated} updated in this period.
                      </Text>
                      {recording.incomplete > 0 && (
                        <Text fontSize="xs" color="orange.500" fontWeight="600" mt={1.5}>
                          {recording.incomplete} of {recording.checked} incomplete: {missingText(recording.missing)}.
                        </Text>
                      )}
                    </Box>
                  </Section>
                )}

                <Section title="Open customers">
                  <Box p={3.5} borderRadius="xl" bg={elevated} border="1px solid" borderColor={border}>
                    <Text fontSize="sm" fontWeight="600">
                      {agent.open.toLocaleString()} open now
                      {neglected > 0 && `, ${agent.overdue.toLocaleString()} overdue for follow-up and ${agent.never_contacted.toLocaleString()} never contacted`}.
                    </Text>
                  </Box>
                </Section>
              </Stack>
            </DrawerBody>
          </>
        )}
      </DrawerContent>
    </Drawer>
  );
};
