// IT dashboard → System logs: errors, problems and activity in the portal, the AI's view of
// what is wrong, and deleting logs that are no longer needed (by dates, year, month, level, type).
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge, Box, Button, Flex, HStack, Input, InputGroup, InputLeftElement, Modal, ModalBody, ModalCloseButton, ModalContent,
  ModalFooter, ModalHeader, ModalOverlay, Radio, RadioGroup, Select, SimpleGrid, Spinner, Stack, Table, Tbody, Td, Text, Th,
  Thead, Tr, useColorModeValue, useDisclosure, useToast,
} from '@chakra-ui/react';
import { FiAlertOctagon, FiAlertTriangle, FiActivity, FiChevronDown, FiChevronRight, FiDatabase, FiRefreshCw, FiSearch, FiTrash2 } from 'react-icons/fi';
import { HiOutlineSparkles } from 'react-icons/hi';
import axios from '../services/axiosInstance';
import { useAssistantStore } from '../assistant/assistantStore';

const NAVY = '#0B2545';
const PAGE_SIZE = 50;

const TYPES = [
  ['', 'All types'],
  ['server_error,crash', 'Server errors & crashes'],
  ['website_error,desktop_error', 'Errors on people\'s screens'],
  ['slow', 'Slow requests'],
  ['login_failed', 'Failed sign-ins'],
  ['login', 'Sign-ins'],
  ['activity', 'Changes (who did what)'],
];
const TYPE_LABEL = {
  server_error: 'Server error', crash: 'Crash', website_error: 'Website error', desktop_error: 'Desktop app error',
  slow: 'Slow', login: 'Sign-in', login_failed: 'Failed sign-in', activity: 'Change',
};
const LEVEL_COLOR = { error: 'red', warning: 'orange', info: 'gray' };
const PERIODS = [
  ['24h', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['month', 'A month'], ['year', 'A year'],
  ['range', 'Date range'], ['all', 'All time'],
];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const when = (v) => new Date(v).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const size = (bytes) => {
  if (bytes == null) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};
const thisYear = new Date().getFullYear();

/** The filters on the page, as the server's query. */
export const toQuery = (f) => {
  const q = {};
  if (f.level) q.level = f.level;
  if (f.type) q.category = f.type;
  if (f.search.trim()) q.search = f.search.trim();
  const hours = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30 }[f.period];
  if (hours) q.from = new Date(Date.now() - hours * 3600000).toISOString();
  if (f.period === 'month') { q.year = f.year; q.month = f.month; }
  if (f.period === 'year') q.year = f.year;
  if (f.period === 'range') {
    if (f.from) q.from = f.from;
    if (f.to) q.to = f.to;
  }
  return q;
};

function Stat({ icon, label, value, color, sub }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  return (
    <Flex bg={bg} borderWidth="1px" borderColor={border} borderRadius="10px" p={4} gap={3} align="center">
      <Flex w="38px" h="38px" borderRadius="10px" bg={`${color}.50`} color={`${color}.500`} align="center" justify="center" fontSize="18px" flexShrink={0}>{icon}</Flex>
      <Box minW={0}>
        <Text fontSize="20px" fontWeight="700" lineHeight="1.1">{value}</Text>
        <Text fontSize="12px" color="gray.500" noOfLines={1}>{label}{sub ? ` · ${sub}` : ''}</Text>
      </Box>
    </Flex>
  );
}

export default function SystemLogsView() {
  const toast = useToast();
  const [filters, setFilters] = useState({ level: '', type: '', period: '7d', year: thisYear, month: new Date().getMonth() + 1, from: '', to: '', search: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [overview, setOverview] = useState(null);
  const [open, setOpen] = useState(null);
  const [loading, setLoading] = useState(false);
  const deleting = useDisclosure();

  const aiAvailable = useAssistantStore((s) => Boolean(s.status?.available));
  const loadAiStatus = useAssistantStore((s) => s.loadStatus);
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const detailBg = useColorModeValue('gray.50', 'blackAlpha.300');
  const title = useColorModeValue(NAVY, 'white');

  const query = useMemo(() => toQuery(filters), [filters]);
  const set = (key) => (e) => { setFilters((f) => ({ ...f, [key]: e.target.value })); setPage(1); };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, ov] = await Promise.all([
        axios.get('/logs', { params: { ...query, page, limit: PAGE_SIZE } }),
        axios.get('/logs/overview'),
      ]);
      setData(list.data);
      setOverview(ov.data);
    } catch (error) {
      toast({ status: 'error', title: error.response?.data?.message || 'Could not load the logs' });
    } finally {
      setLoading(false);
    }
  }, [query, page, toast]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { loadAiStatus?.(); }, [loadAiStatus]);

  const askAi = () => {
    const store = useAssistantStore.getState();
    store.newChat();
    store.setPanelOpen(true);
    store.send('Check the system logs of the last 24 hours. Is anything wrong in the portal? Tell me the most important problems first, their likely cause and what I should do.');
  };

  const items = data?.items || [];
  const day = overview?.lastDay || {};
  const st = overview?.storage || {};

  return (
    <Box>
      <Flex justify="space-between" align={{ base: 'stretch', md: 'center' }} direction={{ base: 'column', md: 'row' }} gap={3} mb={4}>
        <Text fontSize="14px" color="gray.500">Errors, problems and changes in the portal. Delete the logs you no longer need to save space.</Text>
        <HStack spacing={2} flexShrink={0}>
          {aiAvailable && (
            <Button size="sm" leftIcon={<HiOutlineSparkles />} onClick={askAi} bg={NAVY} color="white" _hover={{ bg: '#13345F' }} borderRadius="6px">
              Ask AI what is wrong
            </Button>
          )}
          <Button size="sm" variant="outline" leftIcon={<FiRefreshCw />} onClick={load} isLoading={loading} borderRadius="6px">Refresh</Button>
          <Button size="sm" variant="outline" colorScheme="red" leftIcon={<FiTrash2 />} onClick={deleting.onOpen} borderRadius="6px">Delete logs</Button>
        </HStack>
      </Flex>

      <SimpleGrid columns={{ base: 2, lg: 4 }} spacing={3} mb={4}>
        <Stat icon={<FiAlertOctagon />} color="red" label="Errors" sub="last 24 h" value={overview ? day.error : '…'} />
        <Stat icon={<FiAlertTriangle />} color="orange" label="Warnings" sub="last 24 h" value={overview ? day.warning : '…'} />
        <Stat icon={<FiActivity />} color="blue" label="Changes & sign-ins" sub="last 24 h" value={overview ? day.info : '…'} />
        <Stat icon={<FiDatabase />} color="purple" label="Logs stored" sub={[size(st.bytes), st.oldest ? `since ${new Date(st.oldest).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}` : ''].filter(Boolean).join(' · ')} value={overview ? (st.count || 0).toLocaleString() : '…'} />
      </SimpleGrid>

      <Box bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="10px">
        <Flex px={4} py={3} gap={2} wrap="wrap" align="center" borderBottomWidth="1px" borderColor={border}>
          <InputGroup size="sm" maxW="220px">
            <InputLeftElement pointerEvents="none" color="gray.400"><FiSearch /></InputLeftElement>
            <Input placeholder="Search message, page, person" value={filters.search} onChange={set('search')} borderRadius="6px" />
          </InputGroup>
          <Select size="sm" maxW="140px" value={filters.level} onChange={set('level')} borderRadius="6px">
            <option value="">All levels</option>
            <option value="error">Errors</option>
            <option value="warning">Warnings</option>
            <option value="info">Info</option>
          </Select>
          <Select size="sm" maxW="210px" value={filters.type} onChange={set('type')} borderRadius="6px">
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          <Select size="sm" maxW="150px" value={filters.period} onChange={set('period')} borderRadius="6px">
            {PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          {filters.period === 'month' && (
            <Select size="sm" maxW="130px" value={filters.month} onChange={set('month')} borderRadius="6px">
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </Select>
          )}
          {(filters.period === 'month' || filters.period === 'year') && (
            <Select size="sm" maxW="100px" value={filters.year} onChange={set('year')} borderRadius="6px">
              {[0, 1, 2, 3, 4].map((n) => <option key={n} value={thisYear - n}>{thisYear - n}</option>)}
            </Select>
          )}
          {filters.period === 'range' && (
            <HStack spacing={1}>
              <Input size="sm" type="date" value={filters.from} onChange={set('from')} borderRadius="6px" maxW="150px" aria-label="From" />
              <Text fontSize="13px" color="gray.500">to</Text>
              <Input size="sm" type="date" value={filters.to} onChange={set('to')} borderRadius="6px" maxW="150px" aria-label="To" />
            </HStack>
          )}
          <Text fontSize="12px" color="gray.500" ml="auto">{data ? `${data.total.toLocaleString()} logs` : ''}</Text>
        </Flex>

        {data === null ? (
          <Flex py={12} justify="center"><Spinner /></Flex>
        ) : items.length === 0 ? (
          <Text px={4} py={10} textAlign="center" fontSize="14px" color="gray.500">No logs match. Try a longer period or fewer filters.</Text>
        ) : (
          <Box overflowX="auto">
            <Table size="sm">
              <Thead>
                <Tr><Th w="24px" /><Th>Time</Th><Th>Level</Th><Th>Type</Th><Th>What happened</Th><Th>Who</Th></Tr>
              </Thead>
              <Tbody>
                {items.map((l) => {
                  const isOpen = open === l._id;
                  return (
                    <Fragment key={l._id}>
                      <Tr cursor="pointer" onClick={() => setOpen(isOpen ? null : l._id)} _hover={{ bg: detailBg }}>
                        <Td color="gray.400">{isOpen ? <FiChevronDown /> : <FiChevronRight />}</Td>
                        <Td fontSize="12px" whiteSpace="nowrap" color="gray.600">{when(l.at)}</Td>
                        <Td><Badge colorScheme={LEVEL_COLOR[l.level]} fontSize="10px">{l.level}</Badge></Td>
                        <Td fontSize="12px" whiteSpace="nowrap">{TYPE_LABEL[l.category] || l.category}</Td>
                        <Td fontSize="13px" maxW="460px"><Text noOfLines={1}>{l.message}</Text></Td>
                        <Td fontSize="12px" whiteSpace="nowrap">{l.userName || '—'}</Td>
                      </Tr>
                      {isOpen && (
                        <Tr>
                          <Td colSpan={6} bg={detailBg}>
                            <Stack spacing={1} fontSize="12px" py={1}>
                              <Text fontSize="13px" fontWeight="600" color={title} whiteSpace="pre-wrap">{l.message}</Text>
                              {l.path && <Text><b>Where:</b> {l.method} {l.path}</Text>}
                              <Text>
                                <b>From:</b> {l.source}
                                {l.status != null && <> · <b>Status:</b> {l.status}</>}
                                {l.durationMs != null && <> · <b>Took:</b> {(l.durationMs / 1000).toFixed(2)} s</>}
                              </Text>
                              {l.details && (
                                <Box as="pre" fontSize="11px" whiteSpace="pre-wrap" bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="6px" p={2} maxH="240px" overflowY="auto">
                                  {l.details}
                                </Box>
                              )}
                            </Stack>
                          </Td>
                        </Tr>
                      )}
                    </Fragment>
                  );
                })}
              </Tbody>
            </Table>
          </Box>
        )}

        {data && data.pages > 1 && (
          <Flex px={4} py={3} justify="space-between" align="center" borderTopWidth="1px" borderColor={border}>
            <Text fontSize="12px" color="gray.500">
              {((page - 1) * PAGE_SIZE + 1).toLocaleString()}–{Math.min(page * PAGE_SIZE, data.total).toLocaleString()} of {data.total.toLocaleString()}
            </Text>
            <HStack>
              <Button size="xs" variant="outline" isDisabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Newer</Button>
              <Button size="xs" variant="outline" isDisabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Older</Button>
            </HStack>
          </Flex>
        )}
      </Box>

      <DeleteLogs isOpen={deleting.isOpen} onClose={deleting.onClose} filters={filters} query={query} onDeleted={() => { setPage(1); load(); }} />
    </Box>
  );
}

/** Delete what the filters show, everything older than some days, or every log. */
function DeleteLogs({ isOpen, onClose, filters, query, onDeleted }) {
  const toast = useToast();
  const [mode, setMode] = useState('filters');
  const [days, setDays] = useState('90');
  const [count, setCount] = useState(null);
  const [busy, setBusy] = useState(false);

  const target = useMemo(() => {
    if (mode === 'older') return { olderThanDays: Number(days) };
    if (mode === 'all') return { all: true };
    return query;
  }, [mode, days, query]);

  useEffect(() => {
    if (!isOpen) return undefined;
    setCount(null);
    let active = true;
    const params = mode === 'all' ? {} : target;
    axios.get('/logs/count', { params }).then(({ data }) => active && setCount(data.count)).catch(() => active && setCount(null));
    return () => { active = false; };
  }, [isOpen, mode, target]);

  const describe = () => {
    const parts = [];
    if (filters.level) parts.push(`${filters.level}s`);
    if (filters.type) parts.push(TYPES.find(([v]) => v === filters.type)?.[1]);
    const period = {
      '24h': 'from the last 24 hours', '7d': 'from the last 7 days', '30d': 'from the last 30 days',
      month: `from ${MONTHS[filters.month - 1]} ${filters.year}`, year: `from ${filters.year}`,
      range: `from ${filters.from || 'the start'} to ${filters.to || 'today'}`, all: 'from any time',
    }[filters.period];
    if (period) parts.push(period);
    if (filters.search.trim()) parts.push(`containing “${filters.search.trim()}”`);
    return parts.filter(Boolean).join(', ');
  };

  const remove = async () => {
    setBusy(true);
    try {
      const { data } = await axios.post('/logs/delete', target);
      toast({ status: 'success', title: `Deleted ${data.deleted.toLocaleString()} logs` });
      onClose();
      onDeleted();
    } catch (error) {
      toast({ status: 'error', title: error.response?.data?.message || 'Could not delete the logs' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="md" isCentered>
      <ModalOverlay />
      <ModalContent borderRadius="12px">
        <ModalHeader fontSize="17px">Delete logs</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <RadioGroup value={mode} onChange={setMode}>
            <Stack spacing={3} fontSize="14px">
              <Radio value="filters" alignItems="flex-start">
                <Text fontSize="14px">The logs shown with the current filters</Text>
                <Text fontSize="12px" color="gray.500">{describe() || 'All logs'}</Text>
              </Radio>
              <Radio value="older">
                <HStack spacing={2}>
                  <Text fontSize="14px">Everything older than</Text>
                  <Select size="xs" w="110px" value={days} onChange={(e) => setDays(e.target.value)} onClick={() => setMode('older')} borderRadius="6px">
                    <option value="7">7 days</option>
                    <option value="30">30 days</option>
                    <option value="90">90 days</option>
                    <option value="180">6 months</option>
                    <option value="365">1 year</option>
                  </Select>
                </HStack>
              </Radio>
              <Radio value="all"><Text fontSize="14px">Every log</Text></Radio>
            </Stack>
          </RadioGroup>
          <Box mt={5} p={3} borderRadius="8px" bg="red.50" color="red.700" fontSize="13px">
            {count === null ? <HStack><Spinner size="xs" /><Text>Counting…</Text></HStack>
              : <Text><b>{count.toLocaleString()}</b> {count === 1 ? 'log' : 'logs'} will be deleted. This cannot be undone.</Text>}
          </Box>
        </ModalBody>
        <ModalFooter gap={2}>
          <Button variant="ghost" onClick={onClose} size="sm">Cancel</Button>
          <Button colorScheme="red" size="sm" leftIcon={<FiTrash2 />} onClick={remove} isLoading={busy} isDisabled={!count}>
            {count ? `Delete ${count.toLocaleString()}` : 'Delete'}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
