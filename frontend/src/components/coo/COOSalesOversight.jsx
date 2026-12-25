import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box, Button, Flex, HStack, Icon, Select, SimpleGrid, Skeleton, Stack, Text, Tooltip, useToast,
} from '@chakra-ui/react';
import { FiDownload, FiRefreshCw, FiShare2 } from 'react-icons/fi';
import axiosInstance from '../../services/axiosInstance';
import COOOverview from './COOOverview';
import PeriodPicker from './PeriodPicker';
import { PERIODS, choiceKey, compareLabel, customError, rangeLabel } from './salesPeriod';
import { useUserStore } from '../../store/user';
import { AgentDetail, People, Recording, Trainings } from './COOSalesSections';
import { Card, RECORDING, changePercent, money, plural, useCooColors } from './cooUi';

const REFRESH_MS = 60000;
const RETRY_MS = 8000; // after an error, or while the server is still updating its figures
const errorText = (error) => {
  if (!error.response) return 'The server cannot be reached. Trying again automatically.';
  return error.response.data?.message || error.message;
};

// Every period already opened is kept for this browser tab, so it shows at once next time,
// also after a page reload. Closing the tab removes it.
const PREFIX = 'coo-figures:';
const LAST = 'coo-last-period';
const storeKey = (userId, key) => `${PREFIX}${userId}:${key}`;
const remember = (userId, key, data) => {
  const write = () => sessionStorage.setItem(storeKey(userId, key), JSON.stringify(data));
  try {
    write();
  } catch {
    try {
      // Full after many periods: make room and keep the newest.
      Object.keys(sessionStorage).filter((name) => name.startsWith(PREFIX)).forEach((name) => sessionStorage.removeItem(name));
      write();
    } catch {
      // Storage is blocked: the page still works, it only loads again next time.
    }
  }
};
const read = (name) => {
  try {
    return JSON.parse(sessionStorage.getItem(name));
  } catch {
    return null;
  }
};
const lastChoice = () => {
  const choice = read(LAST);
  const usable = PERIODS.some((p) => p.key === choice?.period) && (choice.period !== 'custom' || !customError(choice));
  return usable ? choice : { period: 'month', date: '' };
};
const timeOf = (value) => {
  const date = new Date(value);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString('en', { day: 'numeric', month: 'short' })}, ${time}`;
};

const toCsv = (agents, bestTraining) => {
  const columns = [
    ['Person', (a) => a.name],
    ['Sales value (ETB)', (a) => a.completedValue],
    ['Deals completed', (a) => a.completed],
    ['Best-selling training', (a) => bestTraining(a.agentId)],
    ['Monthly target', (a) => a.targets.monthly?.goal],
    ['Monthly achieved', (a) => a.targets.monthly?.achieved],
    ['Weekly target', (a) => a.targets.weekly?.goal],
    ['Weekly achieved', (a) => a.targets.weekly?.achieved],
    ['Follow-ups done', (a) => a.followups],
    ['New records now sold %', (a) => a.conversionRate],
    ['Recording status', (a) => RECORDING[a.recording?.status]?.label],
    ['Active days (of last 6)', (a) => a.recording?.activeDays],
    ['Records added', (a) => a.recording?.recorded],
    ['Records updated', (a) => a.recording?.updated],
    ['Incomplete records', (a) => a.recording?.incomplete],
    ['Open customers', (a) => a.open],
    ['Overdue', (a) => a.overdue],
    ['Never contacted', (a) => a.never_contacted],
  ];
  // Leading =+-@ would run as a formula in Excel.
  const cell = (value) => {
    const text = String(value ?? '');
    return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  };
  return [columns.map(([title]) => cell(title)), ...agents.map((agent) => columns.map(([, read]) => cell(read(agent))))]
    .map((line) => line.join(',')).join('\r\n');
};

const Placeholder = ({ error, loading, onRetry }) => {
  const { muted } = useCooColors();
  return error ? (
    <Card p={10} textAlign="center">
      <Text fontWeight="800" fontSize="lg" mb={1}>Sales figures are not available right now</Text>
      <Text mb={5} fontSize="sm" color={muted}>{error}</Text>
      <Button colorScheme="teal" leftIcon={<Icon as={FiRefreshCw} />} onClick={onRetry} isLoading={loading}>
        Try now
      </Button>
    </Card>
  ) : (
    <Stack spacing={4}>
      <Text fontSize="sm" color={muted} role="status">
        Loading sales figures. Only the very first load takes long.
      </Text>
      <SimpleGrid columns={{ base: 2, xl: 4 }} spacing={4}>
        {[1, 2, 3, 4].map((i) => <Skeleton key={i} h="124px" borderRadius="xl" />)}
      </SimpleGrid>
      <SimpleGrid columns={{ base: 1, xl: 2 }} spacing={4}>
        <Skeleton h="320px" borderRadius="xl" />
        <Skeleton h="320px" borderRadius="xl" />
      </SimpleGrid>
    </Stack>
  );
};

const COOSalesOversight = ({ view, onView }) => {
  const { muted, surface, border } = useCooColors();
  const toast = useToast();
  const userId = useUserStore((state) => state.currentUser?._id);
  const [choice, setChoice] = useState(lastChoice);
  const key = choiceKey(choice);
  const [staleDays, setStaleDays] = useState(3);
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [agentId, setAgentId] = useState('');
  const [trainingKey, setTrainingKey] = useState(null);
  const [tick, setTick] = useState(0);
  const [pressed, setPressed] = useState(false); // someone asked for the newest figures
  const refresh = useCallback(() => setTick((value) => value + 1), []);
  const refreshNow = () => { setPressed(true); refresh(); };
  // Only figures for the period on the buttons are ever shown, never those of the one before.
  const kept = useMemo(() => read(storeKey(userId, key)), [userId, key]);
  const data = loaded?.key === key ? loaded.data : kept;

  const openPeriod = (next) => {
    setChoice(next);
    setError('');
    try {
      sessionStorage.setItem(LAST, JSON.stringify(next));
    } catch {
      // The choice is then not remembered after a reload.
    }
  };

  useEffect(() => {
    // A phone left in a pocket should not keep using mobile data.
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
    const onReturn = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [refresh]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    axiosInstance.get('/coo-dashboard/sales', { params: { ...choice, date: choice.date || undefined, staleDays, fresh: pressed ? 1 : undefined } })
      .then((response) => {
        if (!active) return;
        remember(userId, key, response.data);
        setLoaded({ key, data: response.data });
        setError('');
      })
      .catch((e) => active && setError(errorText(e)))
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setPressed(false);
      });
    return () => { active = false; };
    // `key` stands for `choice`, and `pressed` always changes together with `tick`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, staleDays, tick, userId]);

  useEffect(() => {
    if (loading || (!error && !data?.syncing)) return undefined;
    const timer = setTimeout(() => { if (!document.hidden) refresh(); }, RETRY_MS);
    return () => clearTimeout(timer);
  }, [error, data, loading, refresh]);

  const range = data?.range;
  const label = range && rangeLabel(range);
  const compared = range && compareLabel(range);
  const agentTrainings = (id) => data.trainings
    .flatMap((t) => t.sellers.filter((s) => s.agentId === id).map((s) => ({ key: t.key, name: t.name, deals: s.deals, value: s.value })))
    .sort((a, b) => b.value - a.value);
  const bestTraining = (id) => agentTrainings(id)[0]?.name || '';
  const agent = data?.agents.find((a) => a.agentId === agentId);

  const exportCsv = () => {
    const rows = [...data.agents].sort((a, b) => b.completedValue - a.completedValue);
    // The BOM lets Excel read Amharic text correctly.
    const url = URL.createObjectURL(new Blob(['\uFEFF', toCsv(rows, bestTraining)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `sales-performance-${range.from ? `${range.from}-to-${range.to}` : 'all-time'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const shareSummary = async () => {
    const { totals, trainings, month } = data;
    const top = [...data.agents].filter((a) => a.completed).sort((a, b) => b.completedValue - a.completedValue).slice(0, 3);
    const change = compared ? changePercent(totals.completedValue, totals.previousValue) : null;
    const text = [
      `Sales summary: ${label}`,
      `${money(totals.completedValue)} from ${plural(totals.completed, 'deal')}${change === null ? '' : ` (${change >= 0 ? 'up' : 'down'} ${Math.abs(change)}% on ${compared})`}`,
      ...top.map((a, index) => `${index + 1}. ${a.name}: ${money(a.completedValue)}`),
      trainings[0]?.deals ? `Best-selling training: ${trainings[0].name}` : '',
      !month?.forecast ? '' : `Likely month end: ${money(month.forecast)}`,
    ].filter(Boolean).join('\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast({ title: 'Summary copied. Paste it into any message.', status: 'success' });
      }
    } catch (e) {
      // Closing the phone's share menu is not a failure.
      if (e.name !== 'AbortError') toast({ title: 'The summary could not be shared', status: 'error' });
    }
  };

  return (
    <Stack spacing={5}>
      {/* Executive Command Bar */}
      <Flex gap={3} wrap="wrap" align="flex-start" justify="space-between">
        <PeriodPicker choice={choice} onChoose={openPeriod} />

        <Flex gap={2.5} align="center" justify="space-between" w={{ base: '100%', md: 'auto' }} wrap="wrap">
          <HStack
            spacing={2}
            px={3}
            py={1.5}
            borderRadius="full"
            bg={surface}
            border="1px solid"
            borderColor={border}
            role="status"
          >
            <Box
              w="7px"
              h="7px"
              borderRadius="full"
              bg={error ? 'red.400' : loading || data?.syncing ? 'orange.400' : 'green.400'}
            />
            <Text fontSize="xs" fontWeight="600" color={error ? 'red.500' : muted}>
              {data ? `${error ? 'Offline ·' : 'Updated'} ${timeOf(data.asOf)}${!error && (loading || data.syncing) ? ' · checking' : ''}` : error ? 'Offline' : 'Loading…'}
            </Text>
          </HStack>

          <HStack spacing={2}>
            <Select
              display={{ base: 'none', lg: 'block' }}
              size="sm"
              w="188px"
              bg={surface}
              borderColor={border}
              borderRadius="lg"
              fontSize="xs"
              fontWeight="600"
              value={staleDays}
              onChange={(e) => setStaleDays(Number(e.target.value))}
              aria-label="Follow-up rule"
            >
              {[1, 3, 7, 14].map((value) => (
                <option key={value} value={value}>Overdue after {value} day{value > 1 ? 's' : ''}</option>
              ))}
            </Select>
            <Tooltip label="Refresh data" hasArrow>
              <Button
                size="sm"
                variant="outline"
                bg={surface}
                borderColor={border}
                borderRadius="lg"
                leftIcon={<Icon as={FiRefreshCw} boxSize={3.5} />}
                onClick={refreshNow}
                isLoading={pressed}
                loadingText="Sync"
              >
                Refresh
              </Button>
            </Tooltip>
            <Tooltip label="Copy or share executive summary" hasArrow>
              <Button
                size="sm"
                variant="outline"
                bg={surface}
                borderColor={border}
                borderRadius="lg"
                leftIcon={<Icon as={FiShare2} boxSize={3.5} />}
                onClick={shareSummary}
                isDisabled={!data}
              >
                Share
              </Button>
            </Tooltip>
            <Tooltip label="Download CSV report" hasArrow>
              <Button
                size="sm"
                colorScheme="teal"
                borderRadius="lg"
                leftIcon={<Icon as={FiDownload} boxSize={3.5} />}
                onClick={exportCsv}
                isDisabled={!data}
              >
                Export
              </Button>
            </Tooltip>
          </HStack>
        </Flex>
      </Flex>

      {!data ? <Placeholder error={error} loading={loading} onRetry={refresh} /> : (
        <>
          {view === 'overview' && (
            <COOOverview
              data={data}
              compareLabel={compared}
              onView={onView}
              onAgent={setAgentId}
              onTraining={(key) => { setTrainingKey(key); onView('trainings'); }}
            />
          )}
          {view === 'people' && <People agents={data.agents} closedSales={data.totals.closedSales} bestTraining={bestTraining} onAgent={setAgentId} />}
          {view === 'trainings' && <Trainings trainings={data.trainings} openKey={trainingKey} onOpen={setTrainingKey} onAgent={setAgentId} />}
          {view === 'recording' && <Recording agents={data.agents} days={data.recordingDays} ready={data.recordingReady} onAgent={setAgentId} />}

          <AgentDetail
            agent={agent}
            trainings={agentTrainings(agentId)}
            trend={data.trend}
            days={data.recordingDays}
            periodLabel={label}
            running={range.current}
            choice={choice}
            periodKey={key}
            asOf={data.asOf}
            compareLabel={compared}
            onClose={() => setAgentId('')}
          />
        </>
      )}
    </Stack>
  );
};

export default COOSalesOversight;
