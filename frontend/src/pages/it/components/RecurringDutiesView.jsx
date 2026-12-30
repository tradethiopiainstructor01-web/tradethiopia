import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  HStack,
  Icon,
  IconButton,
  Input,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  NumberInput,
  NumberInputField,
  Select,
  SimpleGrid,
  Spinner,
  Switch,
  Text,
  Textarea,
  Tooltip,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiChevronDown, FiEdit2, FiPlus, FiRepeat, FiTrash2 } from 'react-icons/fi';
import { useItApi } from './ProjectCodePanel';
import { useITWorkspace } from '../ITWorkspaceContext';
import { displayNameForUser } from '../utils/itProject';
import { WORK_CATEGORIES } from '../utils/itCategories';

import { useCanAssign } from '../utils/useCanAssign';
const BRAND = '#2d6a4f';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const RESULT_COLOR = { on_time: 'green.400', late: 'orange.400', overdue: 'red.400', open: 'gray.300' };
const RESULT_LABEL = { on_time: 'Done on time', late: 'Done late', overdue: 'Overdue', open: 'Open' };
const today = () => new Date().toISOString().slice(0, 10);

const TEMPLATES = [
  { title: 'Server backup check', frequency: 'weekly', weekday: 1, priority: 'high', checklist: 'Confirm last night’s backup finished\nTest-restore one file\nCheck free disk space' },
  { title: 'OS & security updates', frequency: 'monthly', dayOfMonth: 1, priority: 'high', checklist: 'Apply server updates\nUpdate staff computers\nReboot where needed and confirm services are up' },
  { title: 'SSL certificate renewal', frequency: 'yearly', month: 1, dayOfMonth: 1, leadDays: 14, priority: 'urgent', checklist: 'Renew certificate\nInstall on all servers\nVerify in the browser' },
  { title: 'Domain renewal', frequency: 'yearly', month: 1, dayOfMonth: 1, leadDays: 30, priority: 'urgent', checklist: 'Renew domain(s)\nCheck auto-renew and payment card\nConfirm DNS records' },
  { title: 'Software license review', frequency: 'quarterly', dayOfMonth: 1, leadDays: 7, checklist: 'List active licenses and seats\nRemove unused seats\nNote renewals coming up' },
  { title: 'Antivirus & device check', frequency: 'monthly', dayOfMonth: 15, checklist: 'Check antivirus is active on all devices\nReview alerts\nUpdate the device inventory' },
  { title: 'Access review (leavers & roles)', frequency: 'quarterly', dayOfMonth: 1, priority: 'high', checklist: 'Remove access for people who left\nCheck admin accounts\nRotate shared passwords' },
];

const describe = (d) => {
  const n = Number(d.interval) || 1;
  const every = (u) => (n > 1 ? `Every ${n} ${u}s` : `Every ${u}`);
  const dom = Number(d.dayOfMonth) === 31 ? 'the last day' : `day ${d.dayOfMonth}`;
  if (d.frequency === 'daily') return every('day');
  if (d.frequency === 'weekly') return `${every('week')} on ${WEEKDAYS[d.weekday ?? 1]}`;
  if (d.frequency === 'quarterly') return `${n > 1 ? `Every ${n} quarters` : 'Every quarter'} on ${dom}`;
  if (d.frequency === 'yearly') return `${every('year')} on ${MONTHS[(d.month || 1) - 1]} ${Number(d.dayOfMonth) === 31 ? '(last day)' : d.dayOfMonth}`;
  return `${every('month')} on ${dom}`;
};

const daysUntil = (dateStr) => {
  if (!dateStr) return null;
  const t = new Date(`${dateStr}T00:00:00`).getTime();
  const now = new Date(); now.setHours(0, 0, 0, 0);
  return Math.round((t - now.getTime()) / 86400000);
};

const EMPTY = { title: '', description: '', owner: '', frequency: 'monthly', interval: 1, weekday: 1, dayOfMonth: 1, month: 1, startDate: today(), leadDays: 0, priority: 'normal', workCategory: 'it_support', checklist: '' };

function DutyForm({ initial, members, onClose, onSaved }) {
  const api = useItApi();
  const toast = useToast();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const [f, setF] = useState(() => ({ ...EMPTY, ...initial, checklist: Array.isArray(initial?.checklist) ? initial.checklist.join('\n') : (initial?.checklist || '') }));
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...f, interval: Number(f.interval), weekday: Number(f.weekday), dayOfMonth: Number(f.dayOfMonth), month: Number(f.month), leadDays: Number(f.leadDays) };
      if (initial?._id) await api('put', `/duties/${initial._id}`, body);
      else await api('post', '/duties', body);
      toast({ status: 'success', title: initial?._id ? 'Duty updated' : 'Duty created', duration: 2000 });
      onSaved();
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} size="xl">
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>{initial?._id ? 'Edit recurring duty' : 'New recurring duty'}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack align="stretch" spacing={3}>
            <FormControl isRequired>
              <FormLabel fontSize="12px">Title</FormLabel>
              <Input size="sm" value={f.title} onChange={set('title')} placeholder="e.g. Server backup check" />
            </FormControl>
            <SimpleGrid columns={2} spacing={3}>
              <FormControl>
                <FormLabel fontSize="12px">Owner</FormLabel>
                <Select size="sm" value={f.owner} onChange={set('owner')} placeholder="Nobody yet">
                  {members.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px">Priority</FormLabel>
                <Select size="sm" value={f.priority} onChange={set('priority')}>
                  {['low', 'normal', 'high', 'urgent'].map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
                </Select>
              </FormControl>
            </SimpleGrid>
            <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
              <FormControl>
                <FormLabel fontSize="12px">Repeats</FormLabel>
                <Select size="sm" value={f.frequency} onChange={set('frequency')}>
                  {['daily', 'weekly', 'monthly', 'quarterly', 'yearly'].map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px">Every</FormLabel>
                <NumberInput size="sm" min={1} max={12} value={f.interval} onChange={(v) => setF((x) => ({ ...x, interval: v }))}><NumberInputField /></NumberInput>
              </FormControl>
              {f.frequency === 'weekly' && (
                <FormControl>
                  <FormLabel fontSize="12px">On</FormLabel>
                  <Select size="sm" value={f.weekday} onChange={set('weekday')}>{WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}</Select>
                </FormControl>
              )}
              {f.frequency === 'yearly' && (
                <FormControl>
                  <FormLabel fontSize="12px">Month</FormLabel>
                  <Select size="sm" value={f.month} onChange={set('month')}>{MONTHS.map((mo, i) => <option key={mo} value={i + 1}>{mo}</option>)}</Select>
                </FormControl>
              )}
              {['monthly', 'quarterly', 'yearly'].includes(f.frequency) && (
                <FormControl>
                  <FormLabel fontSize="12px">Day</FormLabel>
                  <Select size="sm" value={f.dayOfMonth} onChange={set('dayOfMonth')}>
                    {Array.from({ length: 30 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                    <option value={31}>Last day</option>
                  </Select>
                </FormControl>
              )}
            </SimpleGrid>
            <SimpleGrid columns={2} spacing={3}>
              <FormControl>
                <FormLabel fontSize="12px">Starting from</FormLabel>
                <Input size="sm" type="date" value={f.startDate} onChange={set('startDate')} />
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px">Create the task … days before it&apos;s due</FormLabel>
                <NumberInput size="sm" min={0} max={90} value={f.leadDays} onChange={(v) => setF((x) => ({ ...x, leadDays: v }))}><NumberInputField /></NumberInput>
              </FormControl>
            </SimpleGrid>
            <Text fontSize="12px" color={muted}>📅 {describe(f)}{Number(f.leadDays) > 0 ? ` · the task appears ${f.leadDays} day${Number(f.leadDays) === 1 ? '' : 's'} early` : ' · the task appears on the day'}</Text>
            <FormControl>
              <FormLabel fontSize="12px">Checklist (one step per line)</FormLabel>
              <Textarea size="sm" rows={4} value={f.checklist} onChange={set('checklist')} placeholder={'Check the backup log\nTest-restore one file'} />
            </FormControl>
            <SimpleGrid columns={2} spacing={3}>
              <FormControl>
                <FormLabel fontSize="12px">Business area</FormLabel>
                <Select size="sm" value={f.workCategory} onChange={set('workCategory')} placeholder="Not set">
                  {WORK_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px">Notes (optional)</FormLabel>
                <Input size="sm" value={f.description} onChange={set('description')} placeholder="Where to find credentials, links…" />
              </FormControl>
            </SimpleGrid>
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" mr={2} onClick={onClose}>Cancel</Button>
          <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={saving} isDisabled={!f.title.trim()} onClick={save}>Save</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

export default function RecurringDutiesView() {
  const api = useItApi();
  const ws = useITWorkspace();
  const toast = useToast();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  const [duties, setDuties] = useState(null);
  const [canManage, setCanManage] = useState(false);
  const [editing, setEditing] = useState(null); // duty object, template, or {}

  const canAssign = useCanAssign();
  const members = useMemo(() => (ws.users || []).filter(canAssign).map(displayNameForUser).filter(Boolean).sort(), [ws.users, canAssign]);

  const load = useCallback(() => {
    api('get', '/duties').then((r) => { setDuties(r.data || []); setCanManage(Boolean(r.canManage)); }).catch((e) => {
      setDuties([]);
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    });
  }, [api, toast]);
  useEffect(load, [load, ws.live?.duties, ws.live?.tasks]);

  const saved = () => { setEditing(null); load(); ws.fetchTasks?.(); };

  const setActive = async (d, active) => {
    try { await api('put', `/duties/${d._id}`, { active }); load(); } catch (e) { toast({ status: 'error', title: e?.response?.data?.message || e.message }); }
  };
  const remove = async (d) => {
    if (!window.confirm(`Delete "${d.title}"? Tasks it already created stay.`)) return;
    try { await api('delete', `/duties/${d._id}`); load(); } catch (e) { toast({ status: 'error', title: e?.response?.data?.message || e.message }); }
  };

  const stats = useMemo(() => {
    const list = duties || [];
    const active = list.filter((d) => d.active);
    const soon = active.filter((d) => { const n = daysUntil(d.nextDueDate); return n !== null && n <= 7; }).length;
    const judged = list.flatMap((d) => d.history).filter((h) => ['on_time', 'late', 'overdue'].includes(h.result));
    const onTime = judged.filter((h) => h.result === 'on_time').length;
    const overdue = list.flatMap((d) => d.history).filter((h) => h.result === 'overdue').length;
    return { active: active.length, soon, onTimePct: judged.length ? Math.round((onTime / judged.length) * 100) : null, overdue };
  }, [duties]);

  return (
    <VStack align="stretch" spacing={4}>
      <Flex justify="space-between" align="flex-end" flexWrap="wrap" gap={2}>
        <Box>
          <Heading size="md">Recurring duties</Heading>
          <Text fontSize="13px" color={muted}>Backups, renewals and checks that must never be forgotten. Each one becomes a task for its owner automatically.</Text>
        </Box>
        {canManage && (
          <HStack>
            <Menu>
              <MenuButton as={Button} size="sm" variant="outline" rightIcon={<FiChevronDown />}>From a template</MenuButton>
              <MenuList fontSize="13px">
                {TEMPLATES.map((t) => <MenuItem key={t.title} onClick={() => setEditing({ ...t })}>{t.title} <Text as="span" color={muted} ml={2} fontSize="11px">{describe({ ...EMPTY, ...t })}</Text></MenuItem>)}
              </MenuList>
            </Menu>
            <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} leftIcon={<FiPlus />} onClick={() => setEditing({})}>New duty</Button>
          </HStack>
        )}
      </Flex>

      <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
        {[
          ['Active duties', stats.active],
          ['Due in the next 7 days', stats.soon],
          ['Done on time', stats.onTimePct === null ? '—' : `${stats.onTimePct}%`],
          ['Overdue right now', stats.overdue],
        ].map(([label, value]) => (
          <Box key={label} bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={3} boxShadow="xs">
            <Text fontSize="11px" color={muted} fontWeight="600">{label}</Text>
            <Text fontSize="xl" fontWeight="800">{value}</Text>
          </Box>
        ))}
      </SimpleGrid>

      {duties === null ? <Flex justify="center" py={8}><Spinner /></Flex> : (
        <VStack align="stretch" spacing={2}>
          {duties.map((d) => {
            const n = daysUntil(d.nextDueDate);
            return (
              <Flex key={d._id} bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={3} gap={3} align="center" flexWrap="wrap" opacity={d.active ? 1 : 0.55}>
                <Icon as={FiRepeat} color={d.active ? BRAND : muted} boxSize={5} />
                <Box flex="1" minW="200px">
                  <HStack spacing={2}>
                    <Text fontWeight="700" fontSize="14px">{d.title}</Text>
                    {!d.active && <Badge fontSize="9px">paused</Badge>}
                    {d.streak >= 3 && <Badge colorScheme="green" fontSize="9px">🔥 {d.streak} on time in a row</Badge>}
                  </HStack>
                  <Text fontSize="12px" color={muted}>
                    {d.schedule}{d.leadDays ? ` · appears ${d.leadDays}d early` : ''}{d.checklist?.length ? ` · ${d.checklist.length}-step checklist` : ''}
                  </Text>
                </Box>
                <HStack spacing={1} minW="140px">
                  {d.history.slice(0, 8).reverse().map((h) => (
                    <Tooltip key={`${h.taskId}`} label={`${h.date}: ${RESULT_LABEL[h.result]}`}>
                      <Box w="12px" h="12px" borderRadius="3px" bg={RESULT_COLOR[h.result]} cursor="pointer" onClick={() => ws.openIssue?.(h.taskId)} />
                    </Tooltip>
                  ))}
                  {!d.history.length && <Text fontSize="11px" color={muted}>no runs yet</Text>}
                </HStack>
                <Box minW="110px" textAlign="right">
                  {d.active && d.nextDueDate ? (
                    <>
                      <Text fontSize="12px" fontWeight="700">{n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : n > 0 ? `Due in ${n} days` : `${-n} days ago`}</Text>
                      <Text fontSize="11px" color={muted}>{d.nextDueDate}</Text>
                    </>
                  ) : <Text fontSize="12px" color={muted}>—</Text>}
                </Box>
                <HStack minW="120px" justify="flex-end">
                  {d.owner ? <Tooltip label={d.owner}><Avatar size="xs" name={d.owner} /></Tooltip> : <Badge colorScheme="orange" fontSize="9px">no owner</Badge>}
                  {canManage && (
                    <>
                      <Tooltip label={d.active ? 'Pause' : 'Resume'}><span><Switch size="sm" colorScheme="green" isChecked={d.active} onChange={(e) => setActive(d, e.target.checked)} /></span></Tooltip>
                      <IconButton size="xs" variant="ghost" icon={<FiEdit2 />} aria-label="Edit" onClick={() => setEditing(d)} />
                      <IconButton size="xs" variant="ghost" colorScheme="red" icon={<FiTrash2 />} aria-label="Delete" onClick={() => remove(d)} />
                    </>
                  )}
                </HStack>
              </Flex>
            );
          })}
          {!duties.length && (
            <VStack py={10} color={muted} spacing={1} bg={cardBg} borderRadius="xl" border="1px dashed" borderColor={border}>
              <Icon as={FiRepeat} boxSize={7} />
              <Text fontSize="sm">No recurring duties yet.{canManage ? ' Start from a template: backups, renewals, updates.' : ''}</Text>
            </VStack>
          )}
        </VStack>
      )}

      {editing && <DutyForm initial={editing} members={members} onClose={() => setEditing(null)} onSaved={saved} />}
    </VStack>
  );
}
