import React, { useState } from 'react';
import { Badge, Box, Button, HStack, Text, Textarea, useColorModeValue, useToast } from '@chakra-ui/react';
import { useItApi } from './ProjectCodePanel';

const fmt = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// Offboarding ends with the IT Manager's clearance: the owner asks once every step is ticked,
// the IT Manager grants it (HR is told) or sends it back.
export default function OffboardingClearance({ task, permissions = {}, myName, onUpdated }) {
  const api = useItApi();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const bg = useColorModeValue('purple.50', 'rgba(183,148,244,0.08)');
  const okBg = useColorModeValue('green.50', 'rgba(104,211,145,0.08)');
  const backBg = useColorModeValue('orange.50', 'rgba(246,173,85,0.08)');
  const noteBg = useColorModeValue('white', 'gray.800');
  if (task?.templateKind !== 'offboarding') return null;

  const c = task.clearance || {};
  const steps = task.subtasks || [];
  const left = steps.filter((s) => !s.done).length;
  const isManager = Boolean(permissions.isManager);
  const involved = [...(task.assignedTo || []), task.taskLeader].some((n) => n && String(n).trim().toLowerCase() === String(myName || '').trim().toLowerCase());
  const canRequest = (involved || permissions.canApproveTasks) && c.status !== 'requested' && c.status !== 'granted';

  const call = async (path, body, done, key = path) => {
    setBusy(key);
    try {
      const r = await api('post', `/checklists/${task._id}/clearance/${path}`, body);
      toast({ status: 'success', title: done, duration: 2500 });
      setNote('');
      onUpdated?.(r.data);
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    } finally {
      setBusy('');
    }
  };

  if (c.status === 'granted') {
    return (
      <Box mb={5} p={3} borderRadius="12px" bg={okBg} border="1px solid" borderColor="green.200">
        <Text fontSize="13px" fontWeight="800">✅ IT clearance granted</Text>
        <Text fontSize="12px">By {c.decidedByName} on {fmt(c.decidedAt)}. HR has been told.{c.note ? ` Note: ${c.note}` : ''}</Text>
      </Box>
    );
  }

  return (
    <Box mb={5} p={3} borderRadius="12px" bg={c.status === 'returned' ? backBg : bg} border="1px solid" borderColor={c.status === 'returned' ? 'orange.200' : 'purple.200'}>
      <HStack justify="space-between" flexWrap="wrap">
        <Text fontSize="13px" fontWeight="800">🚪 IT clearance</Text>
        <Badge colorScheme={c.status === 'requested' ? 'purple' : c.status === 'returned' ? 'orange' : 'gray'}>
          {c.status === 'requested' ? 'Waiting for the IT Manager' : c.status === 'returned' ? 'Sent back' : `${steps.length - left}/${steps.length} steps done`}
        </Badge>
      </HStack>
      <Text fontSize="12px" mt={1}>
        {c.status === 'requested'
          ? `${c.requestedByName || 'The team'} finished the steps and asked for clearance on ${fmt(c.requestedAt)}.`
          : c.status === 'returned'
            ? `${c.decidedByName} sent it back: ${c.note}`
            : 'Tick every step, then ask the IT Manager for the final IT clearance.'}
      </Text>

      {canRequest && (
        <Button mt={2} size="sm" colorScheme="purple" isDisabled={left > 0} isLoading={busy === 'request'} onClick={() => call('request', {}, 'Clearance requested from the IT Manager')}>
          {left > 0 ? `Request IT clearance (${left} step${left === 1 ? '' : 's'} left)` : 'Request IT clearance'}
        </Button>
      )}

      {isManager && c.status === 'requested' && (
        <Box mt={2}>
          <Textarea size="sm" rows={2} bg={noteBg} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (required to send back, optional to grant)" />
          <HStack mt={2} spacing={2}>
            <Button size="sm" colorScheme="green" isLoading={busy === 'grant'} onClick={() => call('decide', { decision: 'grant', note }, 'IT clearance granted. HR notified.', 'grant')}>
              Grant IT clearance
            </Button>
            <Button size="sm" variant="outline" colorScheme="orange" isDisabled={!note.trim()} isLoading={busy === 'return'} onClick={() => call('decide', { decision: 'return', note }, 'Sent back to the team', 'return')}>
              Send back
            </Button>
          </HStack>
        </Box>
      )}
      {!isManager && c.status === 'requested' && <Text fontSize="11px" mt={1}>Only the IT Manager can grant the clearance.</Text>}
    </Box>
  );
}
