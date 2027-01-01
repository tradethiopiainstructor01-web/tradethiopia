// Shows when the portal is offline, sends waiting changes when it is back, and lets the
// person decide about changes that clashed with someone else's.
import { useCallback, useEffect, useState } from 'react';
import {
  Badge, Box, Button, Drawer, DrawerBody, DrawerCloseButton, DrawerContent, DrawerHeader, DrawerOverlay,
  HStack, Text, VStack, useToast,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiCloudOff, FiRefreshCw } from 'react-icons/fi';
import { useUserStore } from '../store/user';
import { discard, flush, keepMine, myItems, onOutboxChange, retry } from './outbox';
import { labelFor } from './rules.mjs';

const FIELD_NAMES = {
  taskName: 'Title', description: 'Description', subtasks: 'Subtasks', labels: 'Labels', estimateHours: 'Estimate',
  storyPoints: 'Story points', workCategory: 'Category', issueType: 'Type', workflowStatus: 'Column', status: 'Status',
  // Sales customers
  customerName: 'Name', firstName: 'First name', lastName: 'Last name', phone: 'Phone', email: 'Email',
  callStatus: 'Call status', followupStatus: 'Follow-up stage', schedulePreference: 'Schedule', note: 'Note',
  supervisorComment: 'Supervisor comment', courseName: 'Course', coursePrice: 'Price', productInterest: 'Interest',
  paymentOption: 'Payment option', paymentBank: 'Bank', contactTitle: 'Contact title', gender: 'Gender', date: 'Date',
  // Social Media KPI report and ENISRA follow-ups
  metrics: 'Targets and results', summaryNotes: 'Notes', companyName: 'Company', jobSeekerName: 'Job seeker',
  positionsOffered: 'Positions', salaryRange: 'Salary range', packageType: 'Package',
  title: 'Title', content: 'Text', progress: 'Progress', materialStatus: 'Materials', trainingType: 'Training',
  // Candidates
  fullName: 'Name', currentStage: 'Stage', hiredStatus: 'Decision', positionAppliedFor: 'Position', department: 'Department',
};
// A whole customer record is sent back; while it waits, show only what people usually change.
const SALES_SUMMARY = ['callStatus', 'followupStatus', 'schedulePreference', 'note'];
const show = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.length && typeof value[0] !== 'object' ? value.join(', ') : `${value.length} item${value.length === 1 ? '' : 's'}`;
  if (typeof value === 'object') return 'changed';
  const text = String(value);
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
};
const ago = (time) => {
  const min = Math.round((Date.now() - time) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};

const useOnline = () => {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return online;
};

function Item({ item, busy, act }) {
  let fields = Object.keys(item.body || {});
  if (['ensraUpdate', 'socialKpi', 'trainingUpdate', 'b2bUpdate', 'noteUpdate'].includes(item.kind)) {
    // Whole records: while waiting, the title says enough; on a clash, what differs.
    fields = item.state === 'conflict' ? Object.keys(item.current || {}) : [];
  }
  if (item.kind === 'candidateUpdate') {
    fields = item.state === 'conflict' ? Object.keys(item.current || {}) : ['currentStage', 'hiredStatus'].filter((f) => item.body?.[f]);
  }
  if (item.kind === 'salesUpdate') {
    fields = item.state === 'conflict'
      ? Object.keys(item.current || {})
      : SALES_SUMMARY.filter((f) => item.body?.[f] !== undefined && item.body?.[f] !== '');
  }
  return (
    <Box borderWidth="1px" borderRadius="12px" p={3} borderColor={item.state === 'pending' ? 'gray.200' : 'orange.300'} _dark={{ borderColor: item.state === 'pending' ? 'gray.600' : 'orange.400' }}>
      <HStack justify="space-between" align="flex-start" mb={1}>
        <Box minW={0}>
          <Text fontSize="13px" fontWeight="800" noOfLines={1}>{item.title || ((item.resource || 'it') === 'it' ? 'IT task' : labelFor(item.kind))}</Text>
          <Text fontSize="12px" color="gray.500">{labelFor(item.kind)} · {ago(item.createdAt)}</Text>
        </Box>
        {item.state === 'pending' && <Badge colorScheme="blue">Waiting</Badge>}
        {item.state === 'conflict' && <Badge colorScheme="orange">Changed by someone else</Badge>}
        {item.state === 'failed' && <Badge colorScheme="red">Not saved</Badge>}
      </HStack>

      {item.kind === 'comment' && <Text fontSize="13px" noOfLines={3}>“{item.body?.body}”</Text>}
      {item.kind === 'worklog' && <Text fontSize="13px">{item.body?.hours} h{item.body?.note ? ` — ${item.body.note}` : ''}</Text>}
      {item.kind === 'followupNote' && <Text fontSize="13px" noOfLines={3}>“{item.body?.text}”</Text>}
      {item.kind === 'followupLog' && <Text fontSize="13px" noOfLines={2}>{item.body?.channel}{item.body?.note ? ` — ${item.body.note}` : ''}</Text>}
      {item.kind === 'followupAttempt' && <Text fontSize="13px">One more {item.body?.type} attempt</Text>}
      {item.kind === 'receptionLead' && <Text fontSize="13px">{[item.body?.customerName, item.body?.phone].filter(Boolean).join(' · ')}</Text>}
      {item.kind === 'employeeRequest' && <Text fontSize="13px">Your {item.body?.category} request{item.body?.subcategory ? ` (${item.body.subcategory})` : ''}</Text>}
      {item.kind === 'candidateAdd' && <Text fontSize="13px">{[item.body?.fullName, item.body?.positionAppliedFor || item.body?.position, item.body?.department].filter(Boolean).join(' · ')}</Text>}
      {item.kind === 'financeDraft' && (
        <Text fontSize="13px">
          New {String(item.path || '').split('/').pop()}{item.body?.amount ? ` · ${item.body.amount}` : ''}
        </Text>
      )}
      {(item.kind === 'noteAdd' || item.kind === 'noteUpdate') && <Text fontSize="13px" noOfLines={3}>“{item.body?.content}”</Text>}
      {item.kind === 'deptReport' && <Text fontSize="13px">Report for {item.body?.month}</Text>}
      {(item.kind === 'trainingAdd' || item.kind === 'b2bAdd') && <Text fontSize="13px">{item.body?.customerName || item.body?.companyName}</Text>}
      {item.kind === 'ensraAdd' && <Text fontSize="13px">{item.body?.companyName || item.body?.jobSeekerName}</Text>}
      {['update', 'workflow', 'salesUpdate', 'candidateUpdate', 'ensraUpdate', 'socialKpi', 'trainingUpdate', 'b2bUpdate', 'noteUpdate'].includes(item.kind) && (
        <VStack align="stretch" spacing={1} mt={1}>
          {fields.map((f) => (
            <Box key={f} fontSize="12.5px">
              <Text as="span" fontWeight="700">{FIELD_NAMES[f] || f}: </Text>
              <Text as="span">yours <b>{show(item.body[f])}</b></Text>
              {item.state === 'conflict' && <Text as="span" color="gray.500"> · now <b>{show(item.current?.[f])}</b></Text>}
            </Box>
          ))}
        </VStack>
      )}
      {item.state === 'failed' && <Text fontSize="12.5px" color="red.500" mt={1}>{item.error}</Text>}

      {item.state === 'conflict' && (
        <HStack mt={3} spacing={2}>
          <Button size="sm" colorScheme="yellow" isLoading={busy} onClick={() => act(keepMine, item, 'Your change was saved')}>Use mine</Button>
          <Button size="sm" variant="outline" isDisabled={busy} onClick={() => act(discard, item, 'Kept their version')}>Keep theirs</Button>
        </HStack>
      )}
      {item.state === 'failed' && (
        <HStack mt={3} spacing={2}>
          <Button size="sm" variant="outline" isLoading={busy} onClick={() => act(retry, item)}>Try again</Button>
          <Button size="sm" variant="ghost" isDisabled={busy} onClick={() => act(discard, item, 'Change removed')}>Discard</Button>
        </HStack>
      )}
    </Box>
  );
}

export default function OfflineCenter() {
  const toast = useToast();
  const userId = useUserStore((s) => s.currentUser?._id);
  const online = useOnline();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(() => { myItems().then(setItems).catch(() => setItems([])); }, []);

  const send = useCallback(async () => {
    setSyncing(true);
    try {
      const sent = await flush();
      if (sent > 0) toast({ title: `${sent} offline change${sent === 1 ? '' : 's'} saved`, status: 'success', duration: 2500 });
    } catch { /* tried again later */ } finally {
      setSyncing(false);
      load();
    }
  }, [load, toast]);

  useEffect(() => {
    if (!userId) return undefined;
    load();
    return onOutboxChange(load);
  }, [userId, load]);

  // Send as soon as the network is back, and keep trying while anything waits.
  const pending = items.filter((i) => i.state === 'pending').length;
  useEffect(() => {
    if (!userId || !online) return undefined;
    send();
    if (!pending) return undefined;
    const timer = setInterval(send, 20000);
    return () => clearInterval(timer);
  }, [userId, online, pending > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!userId) return null;
  const review = items.filter((i) => i.state !== 'pending');
  if (online && !items.length) return null;

  const act = async (fn, item, done) => {
    setBusyId(item.id);
    try {
      await fn(item);
      if (done) toast({ title: done, status: 'success', duration: 2000 });
    } finally {
      setBusyId(null);
      load();
    }
  };

  let tone = 'gray.800';
  let icon = FiCloudOff;
  let text = `Offline — showing saved data.${pending ? ` ${pending} change${pending === 1 ? '' : 's'} saved on this computer.` : ''}`;
  if (online && review.length) {
    tone = 'orange.500';
    icon = FiAlertTriangle;
    text = `${review.length} offline change${review.length === 1 ? ' needs' : 's need'} your review`;
  } else if (online) {
    tone = 'blue.600';
    icon = FiRefreshCw;
    text = `Sending ${pending} offline change${pending === 1 ? '' : 's'}…`;
  }

  return (
    <>
      <Box position="fixed" top="10px" left="50%" transform="translateX(-50%)" zIndex={1500} role="status">
        <HStack
          as="button" type="button" onClick={() => setOpen(true)} spacing={2} bg={tone} color="white" px={4} py="7px"
          borderRadius="full" boxShadow="0 10px 30px rgba(0,0,0,0.25)" fontSize="13px" fontWeight="700"
          _hover={{ filter: 'brightness(1.1)' }}
        >
          <Box as={icon} className={online && !review.length && syncing ? 'te-spin' : undefined} />
          <Text>{text}</Text>
          {items.length > 0 && <Text textDecoration="underline" opacity={0.85}>View</Text>}
        </HStack>
      </Box>
      <style>{'@keyframes te-spin { to { transform: rotate(360deg); } } .te-spin { animation: te-spin 1s linear infinite; }'}</style>

      <Drawer isOpen={open} placement="right" onClose={() => setOpen(false)} size="sm">
        <DrawerOverlay />
        <DrawerContent>
          <DrawerCloseButton />
          <DrawerHeader borderBottomWidth="1px">
            <Text>Offline changes</Text>
            <Text fontSize="13px" fontWeight="500" color="gray.500" mt={1}>
              {online ? 'Connected. Waiting changes are being sent.' : 'You are offline. Your task work is saved on this computer and is sent when the internet is back.'}
            </Text>
          </DrawerHeader>
          <DrawerBody py={4}>
            <VStack align="stretch" spacing={3}>
              {!items.length && <Text fontSize="14px" color="gray.500">Nothing is waiting. Everything you did is saved.</Text>}
              {review.length > 0 && (
                <Text fontSize="13px" color="gray.600" _dark={{ color: 'gray.300' }}>
                  Someone else changed these while you were offline, or the server refused them. Choose what to keep — nothing is overwritten without you.
                </Text>
              )}
              {[...review, ...items.filter((i) => i.state === 'pending')].map((item) => (
                <Item key={item.id} item={item} busy={busyId === item.id} act={act} />
              ))}
              {online && pending > 0 && (
                <Button size="sm" leftIcon={<FiRefreshCw />} variant="outline" onClick={send} isLoading={syncing}>Send now</Button>
              )}
              <Text fontSize="12px" color="gray.500" pt={2}>
                Offline you can work on your own IT tasks: edit them, move them, comment and log work. Things that affect other people — assigning, approving, payments, payroll — need the internet.
              </Text>
            </VStack>
          </DrawerBody>
        </DrawerContent>
      </Drawer>
    </>
  );
}
