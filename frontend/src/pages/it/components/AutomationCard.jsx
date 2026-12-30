import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Collapse,
  HStack,
  Icon,
  Link,
  Switch,
  Text,
  Tooltip,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiChevronDown, FiChevronUp, FiRefreshCw, FiZap } from 'react-icons/fi';
import { useItApi } from './ProjectCodePanel';
import { useITWorkspace } from '../ITWorkspaceContext';
import { timeAgo } from '../utils/itIssue';

const RULES = [
  ['Task branch pushed, or a commit with the key', 'To do → In progress'],
  ['Pull request opened', '→ In review'],
  ['Pull request or branch merged into main', '→ Done'],
];

// GitHub → task automation for one project: status, on/off, sync, recent moves.
export default function AutomationCard({ project }) {
  const api = useItApi();
  const ws = useITWorkspace();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');
  const [showLog, setShowLog] = useState(false);
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const ruleBg = useColorModeValue('gray.50', 'whiteAlpha.50');

  const load = useCallback(() => {
    api('get', `/${project._id}/repo/automation`).then((r) => setData(r.data)).catch(() => setData(null));
  }, [api, project._id]);
  useEffect(load, [load, ws.live?.projects]);

  const toggle = async (enabled) => {
    setBusy('toggle');
    try {
      await api('post', `/${project._id}/repo/automation`, { enabled });
      toast({ status: 'success', title: enabled ? 'Automation on: GitHub will update tasks instantly' : 'Automation off', duration: 2500 });
      load();
    } catch (e) {
      toast({ status: 'warning', title: e?.response?.data?.message || e.message, duration: 6000 });
    } finally {
      setBusy('');
    }
  };

  const sync = async () => {
    setBusy('sync');
    try {
      const r = await api('post', `/${project._id}/repo/sync`);
      toast({ status: 'success', title: r.data.moved ? `${r.data.moved} task${r.data.moved === 1 ? '' : 's'} moved` : 'Everything is already up to date', duration: 2500 });
      if (r.data.moved) ws.fetchTasks?.();
      load();
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    } finally {
      setBusy('');
    }
  };

  if (!data) return null;

  return (
    <Box border="1px solid" borderColor={border} borderRadius="xl" p={3}>
      <HStack justify="space-between" mb={2}>
        <HStack>
          <Icon as={FiZap} color={data.off ? muted : 'green.400'} />
          <Text fontWeight="800" fontSize="sm">Automation</Text>
          <Badge colorScheme={data.off ? 'gray' : 'green'} fontSize="9px">{data.off ? 'off' : (data.enabled ? 'instant' : 'checks every minute')}</Badge>
        </HStack>
        <HStack spacing={2}>
          <Tooltip label="Read recent commits and pull requests now and update tasks">
            <Button size="xs" variant="outline" leftIcon={<FiRefreshCw />} isLoading={busy === 'sync'} onClick={sync}>Sync now</Button>
          </Tooltip>
          {data.canManage && (
            <Tooltip label={data.off ? 'Let GitHub update tasks' : 'Stop GitHub from updating tasks'}>
              <span><Switch size="sm" colorScheme="green" isChecked={!data.off} isDisabled={busy === 'toggle'} onChange={(e) => toggle(e.target.checked)} /></span>
            </Tooltip>
          )}
        </HStack>
      </HStack>

      <VStack align="stretch" spacing={1} bg={ruleBg} borderRadius="md" p={2} fontSize="12px">
        {RULES.map(([when, then]) => (
          <HStack key={when} justify="space-between"><Text>{when}</Text><Text fontWeight="700">{then}</Text></HStack>
        ))}
        <Text fontSize="11px" color={muted} pt={1}>Tasks only move forward, never back. Put the key (e.g. {project.key || 'KEY'}-12) in the branch name, commit message or PR title.</Text>
        {data.hookError && !data.enabled && !data.off && (
          <Text fontSize="11px" color="orange.500">GitHub did not allow instant updates ({data.hookError}). Tasks still update, about a minute later. For instant updates, give the GitHub token the Webhooks permission.</Text>
        )}
      </VStack>

      <HStack justify="space-between" mt={2} fontSize="11px" color={muted}>
        <Text>
          {data.lastEventAt ? `Last update ${timeAgo(data.lastEventAt)}` : 'No automatic updates yet'}
          {data.lastSyncAt ? ` · synced ${timeAgo(data.lastSyncAt)}` : ''}
        </Text>
        {data.log?.length > 0 && (
          <Button size="xs" variant="link" rightIcon={showLog ? <FiChevronUp /> : <FiChevronDown />} onClick={() => setShowLog((v) => !v)}>
            Recent moves ({data.log.length})
          </Button>
        )}
      </HStack>
      <Collapse in={showLog} animateOpacity>
        <VStack align="stretch" spacing={0.5} mt={2} maxH="200px" overflowY="auto" fontSize="12px">
          {data.log.map((l) => (
            <HStack key={`${l.at}${l.text}`} spacing={2}>
              <Text color={muted} w="70px" flexShrink={0}>{timeAgo(l.at)}</Text>
              {l.url ? <Link href={l.url} isExternal noOfLines={1}>{l.text}</Link> : <Text noOfLines={1}>{l.text}</Text>}
            </HStack>
          ))}
        </VStack>
      </Collapse>
    </Box>
  );
}
