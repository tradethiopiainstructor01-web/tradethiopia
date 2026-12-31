// "Alert check": send people a real "New notification" and watch what happens to it:
// sent → on their screen → opened. For managers who need to know alerts reach their staff.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge, Box, Button, Checkbox, Flex, HStack, Input, InputGroup, InputLeftElement, Link, Select, Spinner, Switch,
  Table, Tbody, Td, Text, Th, Thead, Tooltip, Tr, useColorModeValue, useToast,
} from '@chakra-ui/react';
import { FiArrowLeft, FiBell, FiSearch } from 'react-icons/fi';
import { Link as RouterLink } from 'react-router-dom';
import axios from '../services/axiosInstance';
import { useUserStore } from '../store/user';
import { getRoleDashboardPath } from '../utils/dashboardAccess';

const NAVY = '#0B2545';
const GOLD = '#C3922C';
const CHECKS_EVERY_MS = 5000;
const PEOPLE_EVERY_MS = 20000;
// After this long on a running app without reaching the screen, something is wrong on that computer.
const SHOW_WITHIN_MS = 60 * 1000;

const timeOf = (value) => (value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
const dayTime = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return d.toDateString() === new Date().toDateString() ? timeOf(d) : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${timeOf(d)}`;
};

/** What happened to one alert, in plain words. */
export const checkStatus = (c, now = Date.now()) => {
  if (c.openedAt) return { color: 'green', label: `Opened ${timeOf(c.openedAt)}`, help: 'They saw it and clicked it.' };
  if (c.shownAt) return { color: 'yellow', label: `On screen ${timeOf(c.shownAt)}`, help: 'The card appeared on their computer, but they have not clicked it yet.' };
  const age = now - new Date(c.sentAt).getTime();
  if (!c.appOnline) return { color: 'gray', label: 'Waiting: app not running', help: 'Their desktop app was not running when this was sent. It appears as soon as they start it (or in the bell on the website).' };
  if (age < SHOW_WITHIN_MS) return { color: 'blue', label: 'Sending…', help: 'Their app is running; waiting for it to show the card.' };
  return { color: 'red', label: 'Not shown', help: 'Their app was running but did not show the card. Ask them to restart the app (or the computer) so it updates.' };
};

function AppState({ person }) {
  if (person.appOnline) return <HStack spacing={1.5}><Box w="8px" h="8px" borderRadius="full" bg="green.400" /><Text fontSize="13px">Running now</Text></HStack>;
  if (person.appInstalled) {
    return (
      <Tooltip label={`Last connected ${dayTime(person.appLastSeen)}`} hasArrow>
        <HStack spacing={1.5}><Box w="8px" h="8px" borderRadius="full" bg="gray.400" /><Text fontSize="13px">Installed, not running</Text></HStack>
      </Tooltip>
    );
  }
  return <Text fontSize="13px" color="gray.500">No desktop app</Text>;
}

export default function AlertCheckPage() {
  const toast = useToast();
  const currentUser = useUserStore((s) => s.currentUser);
  const [people, setPeople] = useState(null);
  const [checks, setChecks] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [sending, setSending] = useState('');
  const [now, setNow] = useState(Date.now());

  const pageBg = useColorModeValue('#F5F7FA', 'gray.900');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const title = useColorModeValue(NAVY, 'white');
  const subtle = useColorModeValue('gray.500', 'gray.400');

  const loadPeople = useCallback(() => axios.get('/notifications/alert-check/people')
    .then(({ data }) => setPeople(data?.people || []))
    .catch(() => setPeople((p) => p || [])), []);
  const loadChecks = useCallback(() => axios.get('/notifications/alert-check/recent')
    .then(({ data }) => { setChecks(data?.checks || []); setNow(Date.now()); })
    .catch(() => {}), []);

  useEffect(() => {
    loadPeople();
    loadChecks();
    const a = setInterval(loadChecks, CHECKS_EVERY_MS);
    const b = setInterval(loadPeople, PEOPLE_EVERY_MS);
    return () => { clearInterval(a); clearInterval(b); };
  }, [loadPeople, loadChecks]);

  const departments = useMemo(() => [...new Set((people || []).map((p) => p.department).filter(Boolean))].sort(), [people]);
  const shown = useMemo(() => (people || []).filter((p) => (!department || p.department === department)
    && (!search || `${p.name} ${p.department} ${p.jobTitle}`.toLowerCase().includes(search.toLowerCase()))), [people, department, search]);
  const running = (people || []).filter((p) => p.appOnline).length;
  const installed = (people || []).filter((p) => p.appInstalled).length;

  const send = async (ids, key) => {
    setSending(key);
    try {
      const { data } = await axios.post('/notifications/alert-check', { userIds: ids, urgent });
      toast({ status: 'success', title: data?.sent === 1 ? 'Test alert sent' : `Test alert sent to ${data?.sent} people`, description: 'Watch below to see it reach them.', duration: 3000 });
      if (key === 'selected') setSelected(new Set());
      loadChecks();
    } catch (error) {
      toast({ status: 'error', title: error.response?.data?.message || 'Could not send the test alert', duration: 3000 });
    } finally {
      setSending('');
    }
  };

  const toggle = (id) => setSelected((s) => { const next = new Set(s); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const allShown = shown.length > 0 && shown.every((p) => selected.has(p._id));
  const toggleAll = () => setSelected((s) => {
    const next = new Set(s);
    shown.forEach((p) => (allShown ? next.delete(p._id) : next.add(p._id)));
    return next;
  });

  const card = { bg: cardBg, borderWidth: '1px', borderColor: border, borderRadius: '10px', boxShadow: '0 8px 24px rgba(15,23,42,0.06)' };

  return (
    <Box minH="100vh" bg={pageBg} py={{ base: 6, md: 10 }} px={4}>
      <Box maxW="1100px" mx="auto">
        <Link as={RouterLink} to={getRoleDashboardPath(currentUser?.role)} fontSize="13px" color={subtle} display="inline-flex" alignItems="center" gap={1} mb={4}>
          <FiArrowLeft /> Back to my dashboard
        </Link>
        <Flex align="center" gap={3} mb={1}>
          <Flex w="40px" h="40px" borderRadius="10px" bg="rgba(195,146,44,0.12)" color={GOLD} align="center" justify="center" fontSize="20px"><FiBell /></Flex>
          <Box>
            <Text fontSize="22px" fontWeight="700" color={title}>Alert check</Text>
            <Text fontSize="13px" color={subtle}>Send a real “New notification” and see whether it reaches each person.</Text>
          </Box>
        </Flex>
        {people && (
          <Text fontSize="13px" color={subtle} mt={3}>
            Desktop app: <b>{running}</b> running now · <b>{installed}</b> installed · {people.length} people
          </Text>
        )}

        {/* ---------- Sent alerts ---------- */}
        <Box {...card} mt={6}>
          <Flex px={5} py={4} justify="space-between" align="center" borderBottomWidth="1px" borderColor={border}>
            <Text fontWeight="700" color={title}>Sent alerts</Text>
            <Text fontSize="12px" color={subtle}>Last 7 days · updates by itself</Text>
          </Flex>
          {checks.length === 0 ? (
            <Text px={5} py={6} fontSize="14px" color={subtle}>Nothing sent yet. Choose people below and press <b>Send test alert</b>.</Text>
          ) : (
            <Box overflowX="auto" maxH="360px" overflowY="auto">
              <Table size="sm">
                <Thead position="sticky" top={0} bg={cardBg} zIndex={1}>
                  <Tr><Th>Person</Th><Th>Sent</Th><Th>App when sent</Th><Th>Result</Th></Tr>
                </Thead>
                <Tbody>
                  {checks.map((c) => {
                    const s = checkStatus(c, now);
                    return (
                      <Tr key={c.id}>
                        <Td><Text fontWeight="600" fontSize="14px">{c.person}</Text><Text fontSize="12px" color={subtle}>{c.department}</Text></Td>
                        <Td fontSize="13px">{dayTime(c.sentAt)}{c.urgent && <Badge ml={2} colorScheme="red" fontSize="10px">Urgent</Badge>}<Text fontSize="12px" color={subtle}>by {c.sentBy}</Text></Td>
                        <Td fontSize="13px">{c.appOnline ? 'Running' : 'Not running'}</Td>
                        <Td>
                          <Tooltip label={s.help} hasArrow>
                            <Badge colorScheme={s.color} fontSize="11px" px={2} py={0.5} borderRadius="full" textTransform="none">
                              {s.label === 'Sending…' && <Spinner size="xs" mr={1.5} />}{s.label}
                            </Badge>
                          </Tooltip>
                        </Td>
                      </Tr>
                    );
                  })}
                </Tbody>
              </Table>
            </Box>
          )}
        </Box>

        {/* ---------- People ---------- */}
        <Box {...card} mt={6}>
          <Flex px={5} py={4} gap={3} wrap="wrap" align="center" borderBottomWidth="1px" borderColor={border}>
            <InputGroup size="sm" maxW="240px">
              <InputLeftElement pointerEvents="none" color={subtle}><FiSearch /></InputLeftElement>
              <Input placeholder="Search people" value={search} onChange={(e) => setSearch(e.target.value)} borderRadius="6px" />
            </InputGroup>
            <Select size="sm" maxW="200px" value={department} onChange={(e) => setDepartment(e.target.value)} borderRadius="6px">
              <option value="">All departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
            <HStack spacing={2} ml={{ md: 'auto' }}>
              <Switch size="sm" colorScheme="red" isChecked={urgent} onChange={(e) => setUrgent(e.target.checked)} id="urgent-check" />
              <Text as="label" htmlFor="urgent-check" fontSize="13px" cursor="pointer">Urgent (middle of the screen)</Text>
            </HStack>
            <Button size="sm" bg={NAVY} color="white" _hover={{ bg: '#13345F' }} borderRadius="6px" leftIcon={<FiBell />}
              isDisabled={!selected.size} isLoading={sending === 'selected'} onClick={() => send([...selected], 'selected')}>
              Send to selected ({selected.size})
            </Button>
          </Flex>
          {people === null ? (
            <Flex py={10} justify="center"><Spinner color={GOLD} /></Flex>
          ) : (
            <Box overflowX="auto">
              <Table size="sm">
                <Thead>
                  <Tr>
                    <Th w="36px"><Checkbox isChecked={allShown} onChange={toggleAll} aria-label="Select everyone shown" /></Th>
                    <Th>Person</Th><Th>Desktop app</Th><Th textAlign="right">Check</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {shown.map((p) => (
                    <Tr key={p._id}>
                      <Td><Checkbox isChecked={selected.has(p._id)} onChange={() => toggle(p._id)} aria-label={`Select ${p.name}`} /></Td>
                      <Td><Text fontWeight="600" fontSize="14px">{p.name}</Text><Text fontSize="12px" color={subtle}>{[p.jobTitle, p.department].filter(Boolean).join(' · ')}</Text></Td>
                      <Td><AppState person={p} /></Td>
                      <Td textAlign="right">
                        <Button size="xs" variant="outline" borderRadius="6px" isLoading={sending === p._id} onClick={() => send([p._id], p._id)}>
                          Send test alert
                        </Button>
                      </Td>
                    </Tr>
                  ))}
                  {shown.length === 0 && <Tr><Td colSpan={4}><Text py={4} fontSize="14px" color={subtle}>No one matches.</Text></Td></Tr>}
                </Tbody>
              </Table>
            </Box>
          )}
        </Box>

        <Text fontSize="12px" color={subtle} mt={4} lineHeight="1.6">
          The person sees an ordinary “New notification” with its sound. Clicking it opens a page that confirms their alerts work.
          Use <b>Urgent</b> to test the centred notice that tasks with Urgent or High priority use.
        </Text>
      </Box>
    </Box>
  );
}
