import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, AlertIcon, Badge, Box, Button, ButtonGroup, Collapse, Flex, FormControl, FormLabel, HStack, Icon, IconButton,
  Input, Modal, ModalBody, ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalOverlay, Select, Skeleton,
  Text, Textarea, Tooltip, VStack, useToast,
} from '@chakra-ui/react';
import {
  FiCheck, FiChevronDown, FiChevronUp, FiClock, FiMessageSquare, FiPlus, FiRotateCcw, FiSend, FiTrash2, FiX,
} from 'react-icons/fi';
import * as api from './commandApi';
import { DEPARTMENTS } from './commandApi';
import {
  DIRECTIVE_STATUS, Empty, ITEM_STATUS, PRIORITY, ProgressLine, StatusBadge, daysLate, shortDate, useCommandColors,
} from './commandUi';

const Composer = ({ isOpen, onClose, onCreated, department }) => {
  const toast = useToast();
  const blank = { title: '', description: '', kind: 'order', department: department || '', priority: 'normal', dueDate: '' };
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (isOpen) setForm({ ...blank, department: department || '' }); }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async () => {
    setSaving(true);
    try {
      const { directive, notified } = await api.createDirective(form);
      toast({
        status: notified ? 'success' : 'warning',
        title: `${directive.kind === 'plan' ? 'Plan' : 'Order'} sent to ${directive.department}`,
        description: notified ? `${notified} manager${notified > 1 ? 's were' : ' was'} notified` : 'This department has no manager account to notify',
      });
      onCreated(directive);
      onClose();
    } catch (e) {
      toast({ status: 'error', title: api.errorText(e, 'Could not send the order') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg">
      <ModalOverlay backdropFilter="blur(2px)" />
      <ModalContent borderRadius="xl">
        <ModalHeader>Give a department a plan or an order</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack spacing={4}>
            <HStack w="100%" spacing={3}>
              <FormControl isRequired>
                <FormLabel fontSize="sm">Department</FormLabel>
                <Select value={form.department} onChange={set('department')} placeholder="Choose…">
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel fontSize="sm">Type</FormLabel>
                <ButtonGroup isAttached size="md" w="100%">
                  {['order', 'plan'].map((kind) => (
                    <Button key={kind} flex={1} onClick={() => setForm((f) => ({ ...f, kind }))}
                      colorScheme={form.kind === kind ? 'green' : 'gray'} variant={form.kind === kind ? 'solid' : 'outline'}>
                      {kind === 'order' ? 'Order' : 'Plan'}
                    </Button>
                  ))}
                </ButtonGroup>
              </FormControl>
            </HStack>
            <FormControl isRequired>
              <FormLabel fontSize="sm">Title</FormLabel>
              <Input value={form.title} onChange={set('title')} maxLength={200} placeholder="e.g. Reach 40 new ecommerce sellers this month" />
            </FormControl>
            <FormControl>
              <FormLabel fontSize="sm">What needs to happen</FormLabel>
              <Textarea value={form.description} onChange={set('description')} rows={4} maxLength={4000}
                placeholder="Goal, expected result, anything the manager should know" />
            </FormControl>
            <HStack w="100%" spacing={3}>
              <FormControl>
                <FormLabel fontSize="sm">Priority</FormLabel>
                <Select value={form.priority} onChange={set('priority')}>
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High — pops up on their screen</option>
                  <option value="urgent">Urgent — pops up on their screen</option>
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel fontSize="sm">Due date</FormLabel>
                <Input type="date" value={form.dueDate} onChange={set('dueDate')} />
              </FormControl>
            </HStack>
          </VStack>
        </ModalBody>
        <ModalFooter gap={2}>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button colorScheme="green" leftIcon={<FiSend />} onClick={submit} isLoading={saving}
            isDisabled={!form.title.trim() || !form.department}>
            Send
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

const ItemRow = ({ item, directive, canManage, isMine, onChange, busy }) => {
  const c = useCommandColors();
  const [note, setNote] = useState(item.note || '');
  useEffect(() => setNote(item.note || ''), [item.note]);
  const canUpdate = canManage || isMine;
  return (
    <Flex gap={3} p={3} borderRadius="lg" bg={isMine ? c.soft : c.raised} align={{ base: 'stretch', md: 'center' }}
      direction={{ base: 'column', md: 'row' }}>
      <Box flex={1} minW={0}>
        <Text fontSize="sm" fontWeight="600" color={c.ink}
          textDecoration={item.status === 'done' ? 'line-through' : undefined}>{item.title}</Text>
        <HStack spacing={2} fontSize="xs" color={c.muted} mt={0.5} flexWrap="wrap">
          <Text>{item.assigneeName || 'Not given to anyone'}{isMine ? ' (you)' : ''}</Text>
          <Text>·</Text>
          <Text color={item.overdue ? 'red.500' : undefined} fontWeight={item.overdue ? '700' : undefined}>
            {item.dueDate ? `Due ${shortDate(item.dueDate)}${item.overdue ? ` · ${daysLate(item.dueDate)}d late` : ''}` : 'No due date'}
          </Text>
        </HStack>
        {!canUpdate && item.note && <Text fontSize="xs" mt={1} fontStyle="italic" color={c.muted}>“{item.note}”</Text>}
        {canUpdate && (
          <Input size="xs" mt={2} value={note} placeholder="Add a note (what's done, what's blocking)…" maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note !== (item.note || '') && onChange(directive, item, { note })} />
        )}
      </Box>
      <HStack spacing={2} flexShrink={0}>
        {canUpdate ? (
          <Select size="sm" w="120px" value={item.status} isDisabled={busy}
            onChange={(e) => onChange(directive, item, { status: e.target.value, note })}>
            {Object.entries(ITEM_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        ) : <StatusBadge map={ITEM_STATUS} value={item.status} />}
        {canManage && (
          <Tooltip label="Remove this piece" hasArrow>
            <IconButton size="sm" variant="ghost" colorScheme="red" icon={<FiTrash2 />} aria-label="Remove"
              isDisabled={busy} onClick={() => onChange(directive, item, null)} />
          </Tooltip>
        )}
      </HStack>
    </Flex>
  );
};

const AddItem = ({ directive, team, onAdd, busy }) => {
  const [form, setForm] = useState({ title: '', assignee: '', dueDate: '' });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async () => {
    const ok = await onAdd(directive, form);
    if (ok) setForm({ title: '', assignee: '', dueDate: '' });
  };
  return (
    <Flex gap={2} direction={{ base: 'column', md: 'row' }}>
      <Input size="sm" flex={2} placeholder="Break it down: one piece of work…" value={form.title} onChange={set('title')} maxLength={300}
        onKeyDown={(e) => e.key === 'Enter' && form.title.trim() && submit()} />
      <Select size="sm" flex={1} placeholder="Give to…" value={form.assignee} onChange={set('assignee')}>
        {team.map((m) => <option key={m._id} value={m._id}>{m.name}{m.jobTitle ? ` — ${m.jobTitle}` : ''}</option>)}
      </Select>
      <Input size="sm" type="date" w={{ md: '150px' }} value={form.dueDate} onChange={set('dueDate')} />
      <Button size="sm" colorScheme="green" leftIcon={<FiPlus />} onClick={submit} isLoading={busy} isDisabled={!form.title.trim()}>
        Add
      </Button>
    </Flex>
  );
};

const DirectiveCard = ({ directive, viewer, myId, teams, loadTeam, onReplace, defaultOpen }) => {
  const c = useCommandColors();
  const toast = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState('');
  const access = directive.access || viewer;
  const isExec = access === 'executive';
  const isLeader = access === 'leader';
  const canManage = (isExec || isLeader) && directive.status !== 'cancelled';
  const late = directive.overdue;
  const team = teams[directive.department] || [];

  useEffect(() => { if (open && canManage) loadTeam(directive.department); }, [open, canManage, directive.department, loadTeam]);

  const run = async (fn, success) => {
    setBusy(true);
    try {
      const { directive: next } = await fn();
      onReplace(next);
      if (success) toast({ status: 'success', title: success, duration: 2500 });
      return true;
    } catch (e) {
      toast({ status: 'error', title: api.errorText(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const changeItem = (d, item, body) => (body === null
    ? run(() => api.removeItem(d._id, item._id), 'Removed')
    : run(() => api.updateItem(d._id, item._id, body)));
  const addItem = (d, form) => run(() => api.addItem(d._id, form), form.assignee ? 'Given to the person — they were notified' : 'Added');
  const mine = directive.items.filter((i) => i.assignee === myId);
  const items = access === 'assignee' ? [...mine, ...directive.items.filter((i) => i.assignee !== myId)] : directive.items;
  const blocked = directive.items.filter((i) => i.status === 'blocked').length;

  return (
    <Box bg={c.surface} border="1px solid" borderColor={late ? 'red.200' : c.border} borderRadius="xl" boxShadow={c.shadow} overflow="hidden">
      <Flex as="button" type="button" w="100%" textAlign="left" p={4} gap={4} align="center" onClick={() => setOpen((o) => !o)}
        _hover={{ bg: c.raised }}>
        <Box w="4px" alignSelf="stretch" borderRadius="full" bg={`${PRIORITY[directive.priority]?.color || 'gray'}.400`} />
        <Box flex={1} minW={0}>
          <HStack spacing={2} flexWrap="wrap" mb={1}>
            <Badge variant="subtle" colorScheme={directive.kind === 'plan' ? 'teal' : 'green'} textTransform="uppercase" fontSize="9px">
              {directive.kind}
            </Badge>
            <Text fontSize="xs" fontWeight="700" color={c.accent}>{directive.department}</Text>
            <StatusBadge map={DIRECTIVE_STATUS} value={directive.status} />
            {directive.priority !== 'normal' && <StatusBadge map={PRIORITY} value={directive.priority} />}
            {blocked > 0 && <Badge colorScheme="red" borderRadius="full">{blocked} blocked</Badge>}
          </HStack>
          <Text fontWeight="700" color={c.ink} noOfLines={2}>{directive.title}</Text>
          <HStack spacing={3} fontSize="xs" color={c.muted} mt={1} flexWrap="wrap">
            <HStack spacing={1} color={late ? 'red.500' : undefined} fontWeight={late ? '700' : undefined}>
              <Icon as={FiClock} />
              <Text>{directive.dueDate ? `Due ${shortDate(directive.dueDate)}${late ? ` · ${daysLate(directive.dueDate)}d late` : ''}` : 'No due date'}</Text>
            </HStack>
            <Text>From {directive.issuedByName || 'COO'} · {shortDate(directive.createdAt)}</Text>
            {directive.acknowledgedByName && <Text>Taken on by {directive.acknowledgedByName}</Text>}
            {access === 'assignee' && <Text fontWeight="700" color={c.accent}>{mine.length} piece{mine.length === 1 ? '' : 's'} for you</Text>}
          </HStack>
        </Box>
        <Box w={{ base: '90px', md: '160px' }} flexShrink={0}>
          <ProgressLine value={directive.progress} label={`${directive.items.filter((i) => i.status === 'done').length}/${directive.items.length} done`} />
        </Box>
        <Icon as={open ? FiChevronUp : FiChevronDown} color={c.muted} />
      </Flex>

      <Collapse in={open} animateOpacity>
        <Box px={5} pb={5} pt={1} borderTop="1px solid" borderColor={c.border}>
          {directive.description && (
            <Text fontSize="sm" whiteSpace="pre-wrap" color={c.ink} bg={c.raised} p={3} borderRadius="lg" mt={3}>{directive.description}</Text>
          )}

          <HStack mt={4} spacing={2} flexWrap="wrap">
            {isLeader && directive.status === 'issued' && (
              <Button size="sm" colorScheme="green" leftIcon={<FiCheck />} isLoading={busy}
                onClick={() => run(() => api.acknowledgeDirective(directive._id), 'The COO can see you took it on')}>
                Take it on
              </Button>
            )}
            {isExec && !['done', 'cancelled'].includes(directive.status) && (
              <>
                <Button size="sm" variant="outline" colorScheme="green" leftIcon={<FiCheck />} isDisabled={busy}
                  onClick={() => run(() => api.updateDirective(directive._id, { status: 'done' }), 'Marked done')}>
                  Mark done
                </Button>
                <Button size="sm" variant="ghost" colorScheme="red" leftIcon={<FiX />} isDisabled={busy}
                  onClick={() => window.confirm('Cancel this order? The managers will be told.') && run(() => api.updateDirective(directive._id, { status: 'cancelled' }), 'Cancelled')}>
                  Cancel order
                </Button>
              </>
            )}
            {isExec && ['done', 'cancelled'].includes(directive.status) && (
              <Button size="sm" variant="outline" leftIcon={<FiRotateCcw />} isDisabled={busy}
                onClick={() => run(() => api.updateDirective(directive._id, { status: 'reopen' }), 'Reopened')}>
                Reopen
              </Button>
            )}
          </HStack>

          <Text fontSize="xs" fontWeight="800" textTransform="uppercase" letterSpacing="0.08em" color={c.muted} mt={5} mb={2}>
            Breakdown
          </Text>
          <VStack align="stretch" spacing={2}>
            {items.length ? items.map((item) => (
              <ItemRow key={item._id} item={item} directive={directive} canManage={canManage}
                isMine={item.assignee === myId} onChange={changeItem} busy={busy} />
            )) : (
              <Text fontSize="sm" color={c.muted}>
                {isLeader ? 'Break this down into pieces of work and give each one to someone in your team.' : 'The manager has not broken this down yet.'}
              </Text>
            )}
            {canManage && <AddItem directive={directive} team={team} onAdd={addItem} busy={busy} />}
          </VStack>

          <Text fontSize="xs" fontWeight="800" textTransform="uppercase" letterSpacing="0.08em" color={c.muted} mt={5} mb={2}>
            Updates
          </Text>
          <VStack align="stretch" spacing={2}>
            {directive.updates.map((u) => (
              <Box key={u._id} borderLeft="2px solid" borderColor={c.accent} pl={3} py={0.5}>
                <Text fontSize="xs" color={c.muted}><b>{u.byName}</b> · {new Date(u.at).toLocaleString('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
                <Text fontSize="sm" whiteSpace="pre-wrap">{u.text}</Text>
              </Box>
            ))}
            <HStack>
              <Input size="sm" placeholder="Write an update for everyone on this order…" value={comment} maxLength={2000}
                onChange={(e) => setComment(e.target.value)}
                onKeyDown={async (e) => { if (e.key === 'Enter' && comment.trim() && await run(() => api.addUpdate(directive._id, comment))) setComment(''); }} />
              <IconButton size="sm" colorScheme="green" icon={<FiMessageSquare />} aria-label="Post update" isDisabled={!comment.trim() || busy}
                onClick={async () => { if (await run(() => api.addUpdate(directive._id, comment))) setComment(''); }} />
            </HStack>
          </VStack>
        </Box>
      </Collapse>
    </Box>
  );
};

const FILTERS = [
  { key: 'open', label: 'Open' },
  { key: 'done', label: 'Done' },
  { key: 'all', label: 'All' },
];

// Plans and orders: the COO gives them, managers break them down, staff do their piece.
const OrdersBoard = ({ department: fixedDepartment, composeOnOpen = false, onComposeHandled, myId, focusId }) => {
  const c = useCommandColors();
  const [rows, setRows] = useState(null);
  const [viewer, setViewer] = useState('member');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('open');
  const [department, setDepartment] = useState(fixedDepartment || '');
  const [composing, setComposing] = useState(false);
  const [teams, setTeams] = useState({});

  const load = useCallback(async () => {
    setError('');
    try {
      const params = {};
      if (filter !== 'all') params.status = filter;
      if (fixedDepartment || department) params.department = fixedDepartment || department;
      const res = await api.getDirectives(params);
      setViewer(res.role);
      setRows(res.directives);
    } catch (e) {
      setError(api.errorText(e, 'Could not load the orders'));
      setRows((r) => r || []);
    }
  }, [filter, department, fixedDepartment]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (composeOnOpen) { setComposing(true); onComposeHandled?.(); }
  }, [composeOnOpen, onComposeHandled]);

  const askedTeams = useRef(new Set());
  const loadTeam = useCallback((name) => {
    if (askedTeams.current.has(name)) return;
    askedTeams.current.add(name);
    api.getTeam(viewer === 'executive' ? name : undefined)
      .then((res) => setTeams((cur) => ({ ...cur, [name]: res.members })))
      .catch(() => setTeams((cur) => ({ ...cur, [name]: [] })));
  }, [viewer]);

  const replace = (next) => setRows((list) => {
    const found = list.some((d) => d._id === next._id);
    const merged = { ...next, access: list.find((d) => d._id === next._id)?.access || viewer };
    return found ? list.map((d) => (d._id === next._id ? merged : d)) : [merged, ...list];
  });

  const counts = useMemo(() => {
    const list = rows || [];
    return {
      waiting: list.filter((d) => d.status === 'issued').length,
      late: list.filter((d) => d.overdue).length,
      blocked: list.filter((d) => d.items.some((i) => i.status === 'blocked')).length,
    };
  }, [rows]);

  return (
    <VStack align="stretch" spacing={4}>
      <Flex gap={3} align="center" flexWrap="wrap">
        <ButtonGroup size="sm" isAttached variant="outline">
          {FILTERS.map((f) => (
            <Button key={f.key} onClick={() => setFilter(f.key)} colorScheme={filter === f.key ? 'green' : 'gray'}
              variant={filter === f.key ? 'solid' : 'outline'}>
              {f.label}
            </Button>
          ))}
        </ButtonGroup>
        {viewer === 'executive' && !fixedDepartment && (
          <Select size="sm" w="200px" value={department} onChange={(e) => setDepartment(e.target.value)} bg={c.surface}>
            <option value="">All departments</option>
            {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
        )}
        <HStack spacing={2} fontSize="xs">
          {counts.waiting > 0 && <Badge colorScheme="purple" borderRadius="full" px={2}>{counts.waiting} waiting for manager</Badge>}
          {counts.late > 0 && <Badge colorScheme="red" borderRadius="full" px={2}>{counts.late} late</Badge>}
          {counts.blocked > 0 && <Badge colorScheme="orange" borderRadius="full" px={2}>{counts.blocked} with blocked work</Badge>}
        </HStack>
        {viewer === 'executive' && (
          <Button ml="auto" size="sm" colorScheme="green" leftIcon={<FiSend />} onClick={() => setComposing(true)}>
            New order or plan
          </Button>
        )}
      </Flex>

      {error && <Alert status="error" borderRadius="lg"><AlertIcon />{error}</Alert>}
      {rows === null ? (
        <VStack align="stretch">{[1, 2, 3].map((i) => <Skeleton key={i} h="84px" borderRadius="xl" />)}</VStack>
      ) : rows.length ? (
        <VStack align="stretch" spacing={3}>
          {rows.map((d) => (
            <DirectiveCard key={d._id} directive={d} viewer={viewer} myId={myId} teams={teams} loadTeam={loadTeam}
              onReplace={replace} defaultOpen={d._id === focusId || (rows.length === 1)} />
          ))}
        </VStack>
      ) : (
        <Box bg={c.surface} borderRadius="xl" border="1px dashed" borderColor={c.border}>
          <Empty>
            {viewer === 'executive' ? 'No orders here yet. Give a department an order or a plan to start tracking it.'
              : filter === 'open' ? 'Nothing open for you right now.' : 'No orders yet.'}
          </Empty>
        </Box>
      )}

      {viewer === 'executive' && (
        <Composer isOpen={composing} onClose={() => setComposing(false)} department={fixedDepartment || department}
          onCreated={(d) => { if (filter !== 'done') replace({ ...d, access: 'executive' }); }} />
      )}
    </VStack>
  );
};

export default OrdersBoard;
