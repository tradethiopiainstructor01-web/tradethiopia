import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Icon,
  Input,
  SimpleGrid,
  Spinner,
  Text,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiCheckCircle, FiDownload, FiRefreshCw, FiShield } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';

const API = () => `${import.meta.env.VITE_API_URL}/api/it/fresh-start`;

const CLEARED = [
  ['projects', 'Projects', 'with their documents list and Env & Deps secrets'],
  ['sprints', 'Sprints', ''],
  ['tasks', 'IT tasks', 'project tasks, side tasks and internal IT work'],
  ['notifications', 'Notifications', 'about those tasks'],
  ['reviews', 'Monthly reviews', ''],
  ['awards', 'Stars and badges given', 'earned badges restart from zero'],
  ['standups', 'Daily standups', ''],
  ['reports', 'IT reports', ''],
];

function Card({ children, ...rest }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  return <Box bg={bg} border="1px solid" borderColor={border} borderRadius="10px" p={4} {...rest}>{children}</Box>;
}

/** One-time clean slate for the IT workspace. IT Manager only. */
export default function FreshStartView() {
  const { currentUser } = useUserStore();
  const headers = { Authorization: `Bearer ${currentUser?.token}` };
  const muted = useColorModeValue('gray.500', 'gray.400');
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [backedUp, setBackedUp] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [typed, setTyped] = useState('');
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(null);

  const load = useCallback(() => {
    setError('');
    axios.get(API(), { headers })
      .then((r) => setPlan(r.data?.data || null))
      .catch((e) => setError(e.response?.data?.message || 'Could not count the IT data.'));
  }, [currentUser?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);

  const download = async () => {
    setDownloading(true);
    setError('');
    try {
      const r = await axios.get(`${API()}/backup`, { headers, responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `it-workspace-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackedUp(true);
    } catch (e) {
      setError('The backup could not be downloaded. Nothing was deleted.');
    } finally {
      setDownloading(false);
    }
  };

  const run = async () => {
    setRunning(true);
    setError('');
    try {
      const r = await axios.post(API(), { confirm: 'RESET', expect: { tasks: plan.counts.tasks, projects: plan.counts.projects } }, { headers });
      setDone(r.data?.data || {});
    } catch (e) {
      const msg = e.response?.data?.message || 'Fresh start failed.';
      setError(msg);
      if (e.response?.status === 409 && e.response?.data?.data) { setPlan(e.response.data.data); setBackedUp(false); setTyped(''); }
    } finally {
      setRunning(false);
    }
  };

  if (done) {
    const r = done.result || {};
    return (
      <VStack align="stretch" spacing={4} maxW="720px">
        <HStack><Icon as={FiCheckCircle} color="green.500" boxSize={6} /><Heading size="md">The IT workspace is fresh</Heading></HStack>
        <Card>
          <Text fontSize="14px">
            Deleted {r.projects || 0} projects, {r.sprints || 0} sprints, {r.tasks || 0} tasks, {r.notifications || 0} notifications,{' '}
            {r.reviews || 0} reviews, {r.awards || 0} awards, {r.standups || 0} standups and {r.reports || 0} reports.
          </Text>
          {r.unlinked > 0 && <Text fontSize="13px" color={muted} mt={2}>{r.unlinked} requests from other departments had been planned into a project. They were kept and are no longer linked to it.</Text>}
          <Text fontSize="13px" color={muted} mt={2}>Keep the backup file somewhere safe. This action was recorded in the audit log.</Text>
        </Card>
        <Box><Button colorScheme="green" leftIcon={<FiRefreshCw />} onClick={() => window.location.assign('/it')}>Open the workspace</Button></Box>
      </VStack>
    );
  }

  return (
    <VStack align="stretch" spacing={4} maxW="760px">
      <Box>
        <Heading size="md">Fresh start</Heading>
        <Text fontSize="13px" color={muted}>Clear the IT team&apos;s own projects and tasks to start using the workspace for real. You can do this once; other departments&apos; data is never touched.</Text>
      </Box>

      {error && (
        <HStack bg="red.50" _dark={{ bg: 'rgba(248,113,113,0.1)' }} color="red.600" borderRadius="8px" px={3} py={2}>
          <Icon as={FiAlertTriangle} /><Text fontSize="13px">{error}</Text>
        </HStack>
      )}
      {!plan && !error && <HStack color={muted}><Spinner size="sm" /><Text fontSize="13px">Counting the IT data…</Text></HStack>}

      {plan && (
        <>
          <Card>
            <Text fontWeight="800" fontSize="sm" mb={3}>Will be deleted</Text>
            <SimpleGrid columns={{ base: 1, sm: 2 }} spacingX={6} spacingY={2}>
              {CLEARED.map(([key, label, note]) => (
                <Flex key={key} justify="space-between" gap={3}>
                  <Box minW={0}>
                    <Text fontSize="13px" fontWeight="600">{label}</Text>
                    {note && <Text fontSize="11px" color={muted}>{note}</Text>}
                  </Box>
                  <Text fontSize="15px" fontWeight="800">{plan.counts[key] ?? 0}</Text>
                </Flex>
              ))}
            </SimpleGrid>
          </Card>

          <Card>
            <HStack mb={2}><Icon as={FiShield} color="green.500" /><Text fontWeight="800" fontSize="sm">Stays exactly as it is</Text></HStack>
            <VStack align="stretch" spacing={1} fontSize="13px">
              <Text>{plan.kept.requestsAndTickets} requests and customer-service tickets from other departments</Text>
              {plan.kept.externalJobs > 0 && <Text>{plan.kept.externalJobs} external client jobs</Text>}
              {plan.kept.offboardingAndChecklists > 0 && <Text>{plan.kept.offboardingAndChecklists} offboarding and checklist tasks about a person</Text>}
              <Text>Team members, profiles, GitHub usernames and the GitHub connection</Text>
              <Text>Recurring duties and templates</Text>
              <Text>The GitHub repositories and their code</Text>
              {plan.kept.unlinkedFromProjects > 0 && (
                <Text color={muted}>{plan.kept.unlinkedFromProjects} of the kept requests were planned into a project; they stay, without the project.</Text>
              )}
            </VStack>
          </Card>

          <Card>
            <Text fontWeight="800" fontSize="sm" mb={1}>1. Download the backup</Text>
            <Text fontSize="13px" color={muted} mb={3}>One file with everything listed above. Project secrets stay encrypted in it.</Text>
            <Button size="sm" leftIcon={backedUp ? <FiCheckCircle /> : <FiDownload />} colorScheme={backedUp ? 'green' : 'gray'} variant={backedUp ? 'solid' : 'outline'} isLoading={downloading} onClick={download}>
              {backedUp ? 'Backup downloaded' : 'Download backup'}
            </Button>
          </Card>

          <Card opacity={backedUp ? 1 : 0.55}>
            <Text fontWeight="800" fontSize="sm" mb={1}>2. Delete</Text>
            <Text fontSize="13px" color={muted} mb={3}>This cannot be undone from the workspace. Type RESET to confirm.</Text>
            <HStack>
              <Input size="sm" maxW="200px" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="RESET" isDisabled={!backedUp} />
              <Button size="sm" colorScheme="red" isDisabled={!backedUp || typed !== 'RESET'} isLoading={running} onClick={run}>
                Delete IT data
              </Button>
            </HStack>
          </Card>
        </>
      )}
    </VStack>
  );
}
