import {
  Badge, Box, Button, Flex, Grid, Heading, HStack, Icon, SimpleGrid, Stack, Text, useColorModeValue,
} from '@chakra-ui/react';
import {
  FiAlertOctagon, FiAlertTriangle, FiAward, FiCheckCircle, FiChevronRight,
  FiDollarSign, FiInfo, FiTarget, FiTrendingUp,
} from 'react-icons/fi';
import { Bar, Card, Change, RECORDING, compactMoney, money, percent, plural, useCooColors } from './cooUi';
import { Empty, byValue } from './COOSalesSections';
import SalesChart from './SalesChart';
import { monthOf, rangeLabel } from './salesPeriod';

const Tile = ({ label, value, icon, iconBg, iconColor, accentTop, children, ...props }) => {
  const { muted } = useCooColors();
  return (
    <Card interactive accentTop={accentTop} {...props}>
      <Flex justify="space-between" align="flex-start" gap={3}>
        <Box minW={0}>
          <Text fontSize="xs" fontWeight="700" textTransform="uppercase" letterSpacing="0.06em" color={muted}>
            {label}
          </Text>
          <Text
            fontSize={{ base: 'xl', md: '2xl' }}
            fontWeight="800"
            lineHeight="1.2"
            letterSpacing="-0.02em"
            fontVariantNumeric="tabular-nums"
            my={2}
          >
            {value}
          </Text>
        </Box>
        {icon && (
          <Flex
            display={{ base: 'none', md: 'flex' }}
            w="38px"
            h="38px"
            borderRadius="xl"
            bg={iconBg}
            color={iconColor}
            align="center"
            justify="center"
            flexShrink={0}
          >
            <Icon as={icon} boxSize={5} />
          </Flex>
        )}
      </Flex>
      {children}
    </Card>
  );
};

const Panel = ({ title, subtitle, action, onAction, children, ...props }) => {
  const { muted } = useCooColors();
  return (
    <Card {...props}>
      <Flex justify="space-between" align="flex-start" gap={2} mb={4}>
        <Box minW={0}>
          <Heading as="h2" size="sm" fontWeight="800" letterSpacing="-0.01em">{title}</Heading>
          {subtitle && <Text fontSize="xs" color={muted} mt={0.5}>{subtitle}</Text>}
        </Box>
        {action && (
          <Button size="xs" variant="ghost" colorScheme="teal" rightIcon={<Icon as={FiChevronRight} />} onClick={onAction} flexShrink={0}>
            {action}
          </Button>
        )}
      </Flex>
      {children}
    </Card>
  );
};

const Trend = ({ trend, title }) => (
  <Panel title={title} subtitle="Revenue trajectory across the selected window">
    <SalesChart points={trend.points} unit={trend.unit} label={title} h={{ base: '220px', md: '280px' }} />
  </Panel>
);

const MonthForecast = ({ month }) => {
  const { muted, elevated, border, accent } = useCooColors();
  const { value, deals, lastMonthValue, forecast, workingDaysLeft } = month;
  const max = Math.max(value, forecast || 0, lastMonthValue);
  const rows = [
    { label: 'This month so far', amount: value, detail: plural(deals, 'deal'), highlight: false },
    {
      label: 'Likely month end',
      amount: forecast,
      detail: workingDaysLeft ? `${plural(workingDaysLeft, 'working day')} left at this pace` : 'Last working day',
      highlight: true,
    },
    { label: 'Last month', amount: lastMonthValue, detail: 'full month', highlight: false },
  ];
  return (
    <Panel title="Month forecast" subtitle="Pace projection vs prior month">
      <Stack spacing={3.5}>
        {rows.map(({ label, amount, detail, highlight }) => (
          <Box
            key={label}
            p={highlight ? 3 : 0}
            borderRadius={highlight ? 'xl' : undefined}
            bg={highlight ? elevated : 'transparent'}
            border={highlight ? '1px solid' : 'none'}
            borderColor={border}
          >
            <Flex justify="space-between" gap={3} mb={1.5} fontSize="sm">
              <Text fontWeight={highlight ? '700' : '600'} color={highlight ? accent : undefined}>{label}</Text>
              <Text fontWeight="700" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
                {amount === null ? '—' : money(amount)}
              </Text>
            </Flex>
            <Bar value={amount || 0} max={max} />
            <Text fontSize="xs" color={muted} mt={1.5}>
              {amount === null ? 'Available after 3 working days' : detail}
            </Text>
          </Box>
        ))}
      </Stack>
    </Panel>
  );
};

const STAGES = [
  ['Pending', 'Pending', 'gray.400'],
  ['Prospect', 'Prospect', 'blue.400'],
  ['Scheduled', 'Scheduled', 'purple.400'],
  ['Completed', 'Sold', 'teal.400'],
  ['Cancelled', 'Lost', 'red.400'],
];

const Pipeline = ({ pipeline }) => {
  const { muted, elevated, border } = useCooColors();
  const counts = Object.values(pipeline.stages);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const maxStage = Math.max(...counts);
  return (
    <Panel title="Where new customers stand" subtitle="Lead stage distribution & win rate">
      {!total ? <Empty>No customers added in this period.</Empty> : (
        <Stack spacing={3}>
          {STAGES.map(([key, label, color]) => (
            <Grid key={key} templateColumns="82px 1fr 44px" alignItems="center" gap={3} fontSize="sm">
              <HStack spacing={2}>
                <Box w="8px" h="8px" borderRadius="full" bg={color} flexShrink={0} />
                <Text fontWeight="600" fontSize="xs">{label}</Text>
              </HStack>
              <Bar value={pipeline.stages[key]} max={maxStage} color={color} />
              <Text textAlign="right" fontWeight="700" fontSize="xs" fontVariantNumeric="tabular-nums">
                {pipeline.stages[key].toLocaleString()}
              </Text>
            </Grid>
          ))}
          <Box mt={1} p={3} borderRadius="xl" bg={elevated} border="1px solid" borderColor={border}>
            <Text fontSize="xs" fontWeight="600" color={muted}>
              {pipeline.winRate === null
                ? 'None sold or lost yet.'
                : `${pipeline.winRate}% of customers with an outcome were sold.`}
            </Text>
          </Box>
        </Stack>
      )}
    </Panel>
  );
};

const Movers = ({ agents, compareLabel, onAgent }) => {
  const { muted, hover } = useCooColors();
  const moved = agents.map((a) => ({ ...a, change: a.completedValue - a.previousValue })).filter((a) => a.change);
  const up = moved.filter((a) => a.change > 0).sort((a, b) => b.change - a.change).slice(0, 3);
  const down = moved.filter((a) => a.change < 0).sort((a, b) => a.change - b.change).slice(0, 3);
  return (
    <Panel title="Biggest changes" subtitle={compareLabel ? `Compared with ${compareLabel}` : 'Period-over-period shifts'}>
      {!moved.length && <Empty>{compareLabel ? 'No change between the two periods.' : 'Choose a shorter period to compare people.'}</Empty>}
      <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={4}>
        {[['Sold more', up, '↑', 'green'], ['Sold less', down, '↓', 'red']].filter(([, people]) => people.length).map(([label, people, icon, color]) => (
          <Box key={label} minW={0}>
            <Badge colorScheme={color} variant="subtle" borderRadius="full" px={2.5} py={0.5} mb={2} textTransform="none">
              {icon} {label}
            </Badge>
            <Stack spacing={1}>
              {people.map((a) => (
                <Flex
                  key={a.agentId}
                  as="button"
                  w="100%"
                  minH="44px"
                  align="center"
                  justify="space-between"
                  textAlign="left"
                  px={2.5}
                  py={1.5}
                  borderRadius="lg"
                  _hover={{ bg: hover }}
                  onClick={() => onAgent(a.agentId)}
                >
                  <Box minW={0}>
                    <Text fontSize="sm" fontWeight="700" noOfLines={1}>{a.name}</Text>
                    <Text fontSize="xs" color={muted} fontVariantNumeric="tabular-nums">
                      {a.change > 0 ? '+' : '-'}{money(Math.abs(a.change))}
                    </Text>
                  </Box>
                  <Icon as={FiChevronRight} color={muted} boxSize={4} flexShrink={0} />
                </Flex>
              ))}
            </Stack>
          </Box>
        ))}
      </SimpleGrid>
    </Panel>
  );
};

const LEVELS = {
  urgent: { label: 'Urgent', color: 'red', icon: FiAlertOctagon, border: 'red.400' },
  warning: { label: 'Check', color: 'orange', icon: FiAlertTriangle, border: 'orange.400' },
  info: { label: 'Note', color: 'blue', icon: FiInfo, border: 'blue.400' },
};

const listNames = (people) => people.slice(0, 2).map((a) => a.name).join(', ') + (people.length > 2 ? ` and ${people.length - 2} more` : '');

// Only things someone should act on, each opening the section that explains it.
const findAlerts = ({ totals, agents, trainings, recordingReady, range }, compareLabel) => {
  const alerts = [];
  const add = (level, title, detail, view) => alerts.push({ level, title, detail, view });

  if (compareLabel && totals.previousValue) {
    const change = Math.round((totals.completedValue / totals.previousValue - 1) * 100);
    if (change <= -20) add(change <= -50 ? 'urgent' : 'warning', `Sales are down ${-change}%`, `${money(totals.completedValue)} now, ${money(totals.previousValue)} in ${compareLabel}`, 'people');
  }
  // The rest describes today, so it does not belong beside an earlier period.
  if (!range.current) return alerts;

  const behind = agents.filter((a) => (a.targets.monthly || a.targets.weekly)?.pace === 'behind');
  if (behind.length) add('warning', `${plural(behind.length, 'person').replace('persons', 'people')} behind target`, listNames(behind), 'people');

  const stopped = agents.filter((a) => recordingReady && a.recording?.status === 'inactive' && a.open > 0);
  if (stopped.length) add('warning', `${stopped.length === 1 ? '1 person has' : `${stopped.length} people have`} stopped recording`, `Still holding open customers: ${listNames(stopped)}`, 'recording');

  if (totals.unassigned) add('warning', `${plural(totals.unassigned, 'customer')} without an agent`, 'Waiting for the sales manager to assign them', null);

  const neglected = totals.overdue + totals.never_contacted;
  if (neglected) add('info', `${neglected.toLocaleString()} of ${totals.open.toLocaleString()} open customers need follow-up`, `${totals.overdue.toLocaleString()} overdue, ${totals.never_contacted.toLocaleString()} never contacted`, 'people');

  const unsold = trainings.filter((t) => t.key && !t.deals && t.interested >= 10).sort((a, b) => b.interested - a.interested);
  if (unsold.length) add('info', `${plural(unsold.length, 'training')} with interest but no sales`, `${unsold[0].name}: ${unsold[0].interested.toLocaleString()} interested`, 'trainings');

  const order = Object.keys(LEVELS);
  return alerts.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
};

const Alerts = ({ alerts, onView }) => {
  const { muted, elevated, border, hover } = useCooColors();
  const clearColor = useColorModeValue('green.600', 'green.300');
  return (
    <Panel title="Needs attention" subtitle={alerts.length ? `${plural(alerts.length, 'action item')} detected` : 'Automated risk scan'}>
      {!alerts.length ? (
        <Flex align="center" gap={3} p={4} borderRadius="xl" bg={elevated} border="1px solid" borderColor={border}>
          <Icon as={FiCheckCircle} boxSize={5} color={clearColor} />
          <Text fontSize="sm" fontWeight="600">Nothing needs attention in this period.</Text>
        </Flex>
      ) : (
        <Stack spacing={2.5}>
          {alerts.map(({ level, title, detail, view }) => {
            const cfg = LEVELS[level];
            return (
              <Flex
                key={title}
                as={view ? 'button' : 'div'}
                onClick={view ? () => onView(view) : undefined}
                textAlign="left"
                align="center"
                gap={3}
                px={3}
                py={2.5}
                borderRadius="xl"
                bg={elevated}
                border="1px solid"
                borderColor={border}
                borderLeft="3px solid"
                borderLeftColor={cfg.border}
                transition="background 0.15s ease"
                _hover={view ? { bg: hover } : undefined}
              >
                <Badge colorScheme={cfg.color} variant="subtle" borderRadius="full" px={2} py={0.5} fontSize="10px" flexShrink={0}>
                  <HStack spacing={1}>
                    <Icon as={cfg.icon} boxSize={3} />
                    <Text>{cfg.label}</Text>
                  </HStack>
                </Badge>
                <Box minW={0} flex={1}>
                  <Text fontSize="sm" fontWeight="700" noOfLines={1}>{title}</Text>
                  <Text fontSize="xs" color={muted} noOfLines={2}>{detail}</Text>
                </Box>
                {view && <Icon as={FiChevronRight} color={muted} boxSize={4} flexShrink={0} />}
              </Flex>
            );
          })}
        </Stack>
      )}
    </Panel>
  );
};

const TeamTarget = ({ agents, range, onView }) => {
  const { muted } = useCooColors();
  const targets = agents.map((a) => a.targets.monthly).filter(Boolean);
  const goal = targets.reduce((sum, t) => sum + t.goal, 0);
  const achieved = targets.reduce((sum, t) => sum + t.achieved, 0);
  const count = (pace) => targets.filter((t) => t.pace === pace).length;
  const pct = goal ? Math.round((achieved / goal) * 100) : 0;
  return (
    <Panel title={`Team target, ${range.current ? 'this month' : monthOf(range.to)}`} subtitle="Monthly targets set by the sales manager" action="See people" onAction={() => onView('people')}>
      {!targets.length ? <Empty>The sales manager did not set monthly targets for this month.</Empty> : (
        <Stack spacing={3.5}>
          <Flex align="baseline" justify="space-between" gap={2} wrap="wrap">
            <Text fontSize="3xl" fontWeight="800" letterSpacing="-0.02em" fontVariantNumeric="tabular-nums">
              {pct}%
            </Text>
            <Text fontSize="sm" fontWeight="600" color={muted}>
              {achieved.toLocaleString()} of {goal.toLocaleString()} deals
            </Text>
          </Flex>
          <Bar value={achieved} max={goal} h="10px" />
          <Flex gap={2} wrap="wrap" pt={1}>
            <Badge colorScheme="green" variant="subtle" borderRadius="full" px={2.5} py={0.5} textTransform="none">
              {count('reached')} reached
            </Badge>
            <Badge colorScheme="teal" variant="subtle" borderRadius="full" px={2.5} py={0.5} textTransform="none">
              {count('on_pace')} on pace
            </Badge>
            <Badge colorScheme="orange" variant="subtle" borderRadius="full" px={2.5} py={0.5} textTransform="none">
              {count('behind')} behind
            </Badge>
          </Flex>
          {range.current && (
            <Text fontSize="xs" color={muted}>{plural(Math.max(...targets.map((t) => t.daysLeft)), 'day')} remaining</Text>
          )}
        </Stack>
      )}
    </Panel>
  );
};

const TopList = ({ title, subtitle, rows, empty, onMore, onSelect }) => {
  const { muted, elevated, hover } = useCooColors();
  const rankBadge = (idx) => {
    if (idx === 0) return { bg: 'yellow.400', color: 'gray.900' };
    if (idx === 1) return { bg: 'gray.300', color: 'gray.900' };
    if (idx === 2) return { bg: 'orange.300', color: 'gray.900' };
    return { bg: elevated, color: muted };
  };
  return (
    <Panel title={title} subtitle={subtitle} action="See all" onAction={onMore}>
      {!rows.length && <Empty>{empty}</Empty>}
      <Stack spacing={3}>
        {rows.map((row, idx) => {
          const rk = rankBadge(idx);
          return (
            <Box
              key={row.id}
              as="button"
              w="100%"
              textAlign="left"
              p={2.5}
              mx={-2.5}
              borderRadius="xl"
              transition="background 0.15s ease"
              _hover={{ bg: hover }}
              onClick={() => onSelect(row.id)}
            >
              <Flex justify="space-between" align="center" gap={3} mb={2} fontSize="sm">
                <HStack spacing={2.5} minW={0}>
                  <Flex
                    w="22px"
                    h="22px"
                    borderRadius="full"
                    bg={rk.bg}
                    color={rk.color}
                    align="center"
                    justify="center"
                    fontSize="11px"
                    fontWeight="800"
                    flexShrink={0}
                  >
                    {idx + 1}
                  </Flex>
                  <Text fontWeight="700" noOfLines={1}>{row.name}</Text>
                </HStack>
                <Text fontWeight="800" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">{money(row.value)}</Text>
              </Flex>
              <Bar value={row.value} max={rows[0].value} />
              <Text fontSize="xs" color={muted} mt={1.5}>{row.detail}</Text>
            </Box>
          );
        })}
      </Stack>
    </Panel>
  );
};

const COOOverview = ({ data, compareLabel, onView, onAgent, onTraining }) => {
  const { muted, elevated, border } = useCooColors();
  const tealBg = useColorModeValue('teal.50', 'rgba(45, 212, 191, 0.15)');
  const tealInk = useColorModeValue('teal.600', 'teal.300');
  const blueBg = useColorModeValue('blue.50', 'rgba(59, 130, 246, 0.15)');
  const blueInk = useColorModeValue('blue.600', 'blue.300');
  const purpleBg = useColorModeValue('purple.50', 'rgba(168, 85, 247, 0.15)');
  const purpleInk = useColorModeValue('purple.600', 'purple.300');
  const amberBg = useColorModeValue('orange.50', 'rgba(251, 146, 60, 0.15)');
  const amberInk = useColorModeValue('orange.600', 'orange.300');

  const { totals, agents, trainings, trend, recordingReady, pipeline, month } = data;
  const sellers = agents.filter((a) => a.completed).sort(byValue);
  const team = agents.filter((a) => a.recording);
  const count = (status) => team.filter((a) => a.recording.status === status).length;
  const average = (value, deals) => (deals ? value / deals : 0);
  const { range } = data;
  // The day view shows the whole week before it, as one day alone has no trend.
  const trendTitle = `Sales per ${trend.unit}, ${range.from && range.from === range.to ? `7 days to ${rangeLabel(range)}` : rangeLabel(range)}`;

  return (
    <Stack spacing={5}>
      <Grid templateColumns={{ base: '1fr 1fr', xl: '1.4fr 1fr 1fr 1fr' }} gap={{ base: 3, md: 4 }}>
        <Tile
          gridColumn={{ base: '1 / -1', md: 'auto' }}
          label="Completed sales"
          value={money(totals.completedValue)}
          icon={FiDollarSign}
          iconBg={tealBg}
          iconColor={tealInk}
          accentTop="linear(to-r, teal.400, cyan.500)"
        >
          {compareLabel && <Change current={totals.completedValue} previous={totals.previousValue} label={compareLabel} />}
        </Tile>
        <Tile
          label="Deals completed"
          value={totals.completed.toLocaleString()}
          icon={FiCheckCircle}
          iconBg={blueBg}
          iconColor={blueInk}
        >
          <Text fontSize="xs" fontWeight="600" color={muted}>
            {compareLabel ? `${totals.previousCompleted.toLocaleString()} before` : `by ${sellers.length} people`}
          </Text>
        </Tile>
        <Tile
          label="Average sale"
          value={totals.completed ? compactMoney(average(totals.completedValue, totals.completed)) : '—'}
          icon={FiAward}
          iconBg={purpleBg}
          iconColor={purpleInk}
        >
          <Text fontSize="xs" fontWeight="600" color={muted}>
            {compareLabel && totals.previousCompleted ? `${compactMoney(average(totals.previousValue, totals.previousCompleted))} before` : 'per deal'}
          </Text>
        </Tile>
        <Tile
          gridColumn={{ base: '1 / -1', md: 'auto' }}
          label="New records now sold"
          value={percent(totals.conversionRate)}
          icon={FiTarget}
          iconBg={amberBg}
          iconColor={amberInk}
        >
          <Text fontSize="xs" fontWeight="600" color={muted}>of {totals.added.toLocaleString()} added</Text>
        </Tile>
      </Grid>

      <Grid templateColumns={{ base: 'minmax(0, 1fr)', xl: 'minmax(0, 1.65fr) minmax(0, 1fr)' }} gap={4}>
        <Trend trend={trend} title={trendTitle} />
        <Alerts alerts={findAlerts(data, compareLabel)} onView={onView} />
      </Grid>

      <SimpleGrid columns={{ base: 1, md: 2, xl: month ? 3 : 2 }} spacing={4}>
        {month && <MonthForecast month={month} />}
        <Pipeline pipeline={pipeline} />
        <Box gridColumn={month ? { md: '1 / -1', xl: 'auto' } : undefined} display="grid">
          <TeamTarget agents={agents} range={range} onView={onView} />
        </Box>
      </SimpleGrid>

      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
        <TopList
          title="Top sellers"
          subtitle="Highest revenue closed in this period"
          empty="No completed sales in this period."
          onMore={() => onView('people')}
          onSelect={onAgent}
          rows={sellers.slice(0, 5).map((a) => ({ id: a.agentId, name: a.name, value: a.completedValue, detail: plural(a.completed, 'deal') }))}
        />
        <TopList
          title="Top trainings"
          subtitle="Best-performing programs by sales"
          empty="No trainings sold in this period."
          onMore={() => onView('trainings')}
          onSelect={onTraining}
          rows={trainings.filter((t) => t.deals).slice(0, 5).map((t) => ({
            id: t.key,
            name: t.name,
            value: t.value,
            detail: `${plural(t.deals, 'deal')} by ${t.sellers.length === 1 ? '1 person' : `${t.sellers.length} people`}`,
          }))}
        />
        <Movers agents={agents} compareLabel={compareLabel} onAgent={onAgent} />
        <Panel title="Who is recording their work" subtitle="Based on the last 6 working days (Mon–Sat)" action="See all" onAction={() => onView('recording')}>
          <SimpleGrid columns={{ base: 2, sm: 4 }} spacing={3}>
            {Object.keys(RECORDING).filter((status) => count(status) || (recordingReady && status !== 'building')).map((status) => (
              <Box
                key={status}
                p={3}
                borderRadius="xl"
                bg={elevated}
                border="1px solid"
                borderColor={border}
              >
                <HStack spacing={1.5} mb={1}>
                  <Box w="7px" h="7px" borderRadius="full" bg={RECORDING[status].dot} />
                  <Text fontSize="xs" fontWeight="600" color={muted}>{RECORDING[status].label}</Text>
                </HStack>
                <Text fontSize="2xl" fontWeight="800" fontVariantNumeric="tabular-nums">{count(status)}</Text>
              </Box>
            ))}
          </SimpleGrid>
          <HStack spacing={2} mt={4} color={muted} fontSize="xs">
            <Icon as={FiTrendingUp} boxSize={3.5} />
            <Text>Tracks daily CRM updates and customer follow-up logging.</Text>
          </HStack>
        </Panel>
      </SimpleGrid>
    </Stack>
  );
};

export default COOOverview;
