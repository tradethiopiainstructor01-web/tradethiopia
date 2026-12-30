import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  Heading,
  HStack,
  IconButton,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  NumberInput,
  NumberInputField,
  Progress,
  Select,
  SimpleGrid,
  Spinner,
  Switch,
  Text,
  Tooltip,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiCheckSquare, FiEdit2, FiPlay, FiPlus } from 'react-icons/fi';
import { useItApi } from './ProjectCodePanel';
import ChecklistBuilder from './ChecklistBuilder';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import { displayNameForUser } from '../utils/itProject';
import { useCanAssign } from '../utils/useCanAssign';
import { WORK_CATEGORIES } from '../utils/itCategories';

const BRAND = '#2d6a4f';
const DAY = 86400000;
const KIND_META = {
  offboarding: { label: 'Offboarding', color: 'red' },
  general: { label: 'Checklist', color: 'blue' },
};
const isoDay = (d) => new Date(d).toISOString().slice(0, 10);
const errMsg = (e) => e?.response?.data?.message || e.message || 'Something went wrong';

function UseTemplateModal({ template, onClose, onDone }) {
  const api = useItApi();
  const ws = useITWorkspace();
  const toast = useToast();
  const canAssign = useCanAssign();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const peopleKind = template.kind === 'offboarding';
  const [subject, setSubject] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [query, setQuery] = useState('');
  const [assignee, setAssignee] = useState(template.defaultAssignee || '');
  const [dueDate, setDueDate] = useState(isoDay(Date.now() + (template.dueInDays || 0) * DAY));
  const [projectId, setProjectId] = useState('');
  const [saving, setSaving] = useState(false);

  const members = useMemo(() => (ws.users || []).filter(canAssign).map(displayNameForUser).filter(Boolean).sort(), [ws.users, canAssign]);
  // People who are leaving or left recently come first.
  const employees = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (ws.users || [])
      .filter((u) => !q || [u.fullName, u.username, u.email].some((v) => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => (b.resignedAt ? 1 : 0) - (a.resignedAt ? 1 : 0) || displayNameForUser(a).localeCompare(displayNameForUser(b)))
      .slice(0, 200);
  }, [ws.users, query]);

  const start = async () => {
    setSaving(true);
    try {
      const r = await api('post', `/templates/${template._id}/run`, { subject, employeeId, assignee, dueDate, projectId });
      toast({ status: 'success', title: 'Checklist started', description: r.data?.title, duration: 2500 });
      onDone(r.data?._id);
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
      if (e?.response?.data?.taskId) onDone(e.response.data.taskId);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} size="lg">
      <ModalOverlay />
      <ModalContent borderRadius="16px">
        <ModalHeader>{template.emoji} {template.name}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack align="stretch" spacing={3}>
            {peopleKind ? (
              <FormControl isRequired>
                <FormLabel fontSize="12px">Employee</FormLabel>
                <Input size="sm" mb={1} placeholder="Search name or email…" value={query} onChange={(e) => setQuery(e.target.value)} />
                <Select size="sm" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} placeholder="Choose the employee">
                  {employees.map((u) => (
                    <option key={u._id} value={u._id}>
                      {displayNameForUser(u)}{u.role ? ` · ${u.role}` : ''}{u.resignedAt ? ` · left ${isoDay(u.resignedAt)}` : ''}
                    </option>
                  ))}
                </Select>
              </FormControl>
            ) : (
              <FormControl>
                <FormLabel fontSize="12px">What is it for? (optional)</FormLabel>
                <Input size="sm" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. v2.4 release, Finance laptop" />
              </FormControl>
            )}
            <SimpleGrid columns={2} spacing={3}>
              <FormControl>
                <FormLabel fontSize="12px">Owner</FormLabel>
                <Select size="sm" value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="Nobody yet">
                  {members.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px">Due</FormLabel>
                <Input size="sm" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </FormControl>
            </SimpleGrid>
            {!peopleKind && (
              <FormControl>
                <FormLabel fontSize="12px">Project (optional)</FormLabel>
                <Select size="sm" value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="No project (side task)">
                  {(ws.projects || []).filter((p) => p.status !== 'archived').map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </Select>
              </FormControl>
            )}
            <Box>
              <Text fontSize="12px" fontWeight="700" mb={1}>{template.steps.length} steps</Text>
              <VStack align="stretch" spacing={0.5} maxH="180px" overflowY="auto">
                {template.steps.map((s, i) => <Text key={i} fontSize="12px" color={muted}>☐ {s}</Text>)}
              </VStack>
            </Box>
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" mr={2} onClick={onClose}>Cancel</Button>
          <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} leftIcon={<FiPlay />} isLoading={saving} isDisabled={peopleKind && !employeeId} onClick={start}>
            Start checklist
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

const EMPTY = { name: '', emoji: '📋', kind: 'general', description: '', steps: [], priority: 'normal', dueInDays: 3, defaultAssignee: '', workCategory: 'it_support', active: true };

function TemplateForm({ initial, onClose, onSaved }) {
  const api = useItApi();
  const ws = useITWorkspace();
  const toast = useToast();
  const canAssign = useCanAssign();
  const [f, setF] = useState(() => ({ ...EMPTY, ...initial, steps: Array.isArray(initial?.steps) ? [...initial.steps] : [] }));
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const members = useMemo(() => (ws.users || []).filter(canAssign).map(displayNameForUser).filter(Boolean).sort(), [ws.users, canAssign]);
  const stepCount = f.steps.filter((s) => s.trim()).length;

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...f, steps: f.steps.map((s) => s.trim()).filter(Boolean), dueInDays: Number(f.dueInDays) };
      if (initial?._id) await api('put', `/templates/${initial._id}`, body);
      else await api('post', '/templates', body);
      toast({ status: 'success', title: 'Template saved', duration: 2000 });
      onSaved();
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} size="xl">
      <ModalOverlay />
      <ModalContent borderRadius="16px">
        <ModalHeader>{initial?._id ? 'Edit template' : 'New template'}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack align="stretch" spacing={3}>
            <HStack align="flex-end">
              <FormControl w="80px">
                <FormLabel fontSize="12px">Icon</FormLabel>
                <Input size="sm" value={f.emoji} onChange={set('emoji')} maxLength={4} textAlign="center" />
              </FormControl>
              <FormControl isRequired>
                <FormLabel fontSize="12px">Name</FormLabel>
                <Input size="sm" value={f.name} onChange={set('name')} placeholder="e.g. Printer setup" />
              </FormControl>
              <FormControl w="160px">
                <FormLabel fontSize="12px">Type</FormLabel>
                <Select size="sm" value={f.kind} onChange={set('kind')} isDisabled={initial?.builtInKey === 'offboarding'}>
                  <option value="general">Checklist</option>
                  <option value="offboarding">Offboarding</option>
                </Select>
              </FormControl>
            </HStack>
            <FormControl>
              <FormLabel fontSize="12px">Description</FormLabel>
              <Input size="sm" value={f.description} onChange={set('description')} placeholder="When to use it" />
            </FormControl>
            <FormControl isRequired>
              <FormLabel fontSize="12px">Checklist</FormLabel>
              <ChecklistBuilder steps={f.steps} onChange={(steps) => setF((x) => ({ ...x, steps }))} />
              <FormHelperText fontSize="11px">{stepCount} step{stepCount === 1 ? '' : 's'}. Each becomes a tick box on the task.</FormHelperText>
            </FormControl>
            <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
              <FormControl>
                <FormLabel fontSize="12px">Priority</FormLabel>
                <Select size="sm" value={f.priority} onChange={set('priority')}>
                  {['low', 'normal', 'high', 'urgent'].map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px">Due after (days)</FormLabel>
                <NumberInput size="sm" min={0} max={90} value={f.dueInDays} onChange={(v) => setF((x) => ({ ...x, dueInDays: v }))}><NumberInputField /></NumberInput>
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px">Default owner</FormLabel>
                <Select size="sm" value={f.defaultAssignee} onChange={set('defaultAssignee')} placeholder="Choose each time">
                  {members.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel fontSize="12px">Area</FormLabel>
                <Select size="sm" value={f.workCategory} onChange={set('workCategory')} placeholder="Not set">
                  {WORK_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
              </FormControl>
            </SimpleGrid>
            {initial?._id && (
              <HStack>
                <Switch size="sm" colorScheme="green" isChecked={f.active} onChange={(e) => setF((x) => ({ ...x, active: e.target.checked }))} />
                <Text fontSize="12px">Available to use</Text>
              </HStack>
            )}
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" mr={2} onClick={onClose}>Cancel</Button>
          <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={saving} isDisabled={!f.name.trim() || !stepCount} onClick={save}>Save</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

// Change the steps of a checklist that is already running; ticked steps stay ticked.
function EditRunningChecklist({ checklist, onClose, onSaved }) {
  const toast = useToast();
  const { currentUser } = useUserStore();
  const [steps, setSteps] = useState(() => (checklist.steps || []).map((s) => s.title));
  const [saving, setSaving] = useState(false);
  const doneByTitle = new Map((checklist.steps || []).map((s) => [s.title, s.done]));
  const save = async () => {
    setSaving(true);
    try {
      const subtasks = steps.map((t) => t.trim()).filter(Boolean).map((title) => ({ title, done: Boolean(doneByTitle.get(title)) }));
      await axios.put(`${import.meta.env.VITE_API_URL}/api/it/${checklist._id}`, { subtasks }, { headers: { Authorization: `Bearer ${currentUser?.token}` } });
      toast({ status: 'success', title: 'Checklist updated', duration: 2000 });
      onSaved();
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal isOpen onClose={onClose} size="xl">
      <ModalOverlay />
      <ModalContent borderRadius="16px">
        <ModalHeader>{checklist.emoji} Edit checklist<Text fontSize="12px" fontWeight="400" mt={1}>{checklist.title}</Text></ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <ChecklistBuilder steps={steps} onChange={setSteps} />
          <Text fontSize="11px" mt={2} color="gray.500">Only this running checklist changes; the template stays as it is. Steps already ticked stay ticked.</Text>
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" mr={2} onClick={onClose}>Cancel</Button>
          <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={saving} isDisabled={!steps.some((s) => s.trim())} onClick={save}>Save</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

function ChecklistRow({ c, onOpen, onEdit }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
  const owner = c.assignedTo?.[0];
  return (
    <Flex bg={bg} border="1px solid" borderColor={border} borderRadius="xl" p={3} gap={3} align="center" cursor="pointer" _hover={{ borderColor: 'green.300' }} onClick={() => onOpen(c._id)} flexWrap="wrap">
      <Text fontSize="xl">{c.emoji}</Text>
      <Box flex="1" minW="200px">
        <HStack spacing={2}>
          <Text fontWeight="700" fontSize="13px" noOfLines={1}>{c.title}</Text>
          <Badge colorScheme={KIND_META[c.kind]?.color || 'gray'} fontSize="9px">{KIND_META[c.kind]?.label}</Badge>
          {c.clearance === 'requested' && <Badge colorScheme="purple" fontSize="9px">waiting for IT Manager clearance</Badge>}
          {c.clearance === 'returned' && <Badge colorScheme="orange" fontSize="9px">sent back</Badge>}
          {c.clearance === 'granted' && <Badge colorScheme="green" fontSize="9px">✓ cleared by {c.clearanceBy}</Badge>}
          {c.finished && c.clearance !== 'granted' && <Badge colorScheme="green" fontSize="9px">done</Badge>}
          {c.overdue && <Badge colorScheme="red" fontSize="9px">overdue</Badge>}
        </HStack>
        <Progress mt={1.5} value={pct} size="xs" borderRadius="full" colorScheme={c.finished ? 'green' : c.overdue ? 'red' : 'blue'} />
      </Box>
      <Box minW="90px" textAlign="right">
        <Text fontSize="13px" fontWeight="800">{c.done}/{c.total}</Text>
        <Text fontSize="10px" color={muted}>{c.dueDate ? `due ${isoDay(c.dueDate)}` : 'no due date'}</Text>
      </Box>
      {owner ? <Tooltip label={owner}><Avatar size="xs" name={owner} /></Tooltip> : <Badge colorScheme="orange" fontSize="9px">no owner</Badge>}
      {onEdit && !c.finished && (
        <Tooltip label="Edit checklist"><IconButton size="xs" variant="ghost" icon={<FiEdit2 />} aria-label="Edit checklist" onClick={(e) => { e.stopPropagation(); onEdit(c); }} /></Tooltip>
      )}
    </Flex>
  );
}

// Reusable checklists (offboarding, releases…) and the ones in progress. Onboarding is HR's.
export default function TemplatesView() {
  const api = useItApi();
  const ws = useITWorkspace();
  const toast = useToast();
  const muted = useColorModeValue('gray.500', 'gray.400');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  const [data, setData] = useState(null);
  const [canManage, setCanManage] = useState(false);
  const [using, setUsing] = useState(null);
  const [editing, setEditing] = useState(null);
  const [showFinished, setShowFinished] = useState(false);
  const [ownerFilter, setOwnerFilter] = useState('');
  const [editingRun, setEditingRun] = useState(null);

  const load = useCallback(() => {
    api('get', '/templates')
      .then((r) => { setData(r.data); setCanManage(Boolean(r.canManage)); })
      .catch((e) => { setData({ templates: [], checklists: [] }); toast({ status: 'error', title: errMsg(e) }); });
  }, [api, toast]);
  useEffect(load, [load, ws.live?.templates, ws.live?.tasks]);

  const visibleTemplates = (data?.templates || []).filter((t) => t.active || canManage);
  const peopleKind = (t) => t.kind === 'offboarding';
  const owners = [...new Set((data?.checklists || []).map((c) => c.assignedTo?.[0]).filter(Boolean))].sort();
  const checklists = (data?.checklists || [])
    .filter((c) => showFinished || !c.finished)
    .filter((c) => !ownerFilter || (ownerFilter === '__none' ? !c.assignedTo?.length : c.assignedTo?.[0] === ownerFilter));
  const openCount = (data?.checklists || []).filter((c) => !c.finished).length;

  const started = (taskId) => {
    setUsing(null);
    load();
    ws.fetchTasks?.();
    if (taskId) setTimeout(() => ws.openIssue?.(taskId), 600);
  };

  return (
    <VStack align="stretch" spacing={5}>
      <Flex justify="space-between" align="flex-end" flexWrap="wrap" gap={2}>
        <Box>
          <Heading size="md">Templates &amp; checklists</Heading>
          <Text fontSize="13px" color={muted}>Repeatable work done the same way every time. Using a template creates one task with a tick box for each step.</Text>
        </Box>
        {canManage && (
          <Button size="sm" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} leftIcon={<FiPlus />} onClick={() => setEditing({})}>New template</Button>
        )}
      </Flex>

      {data === null ? <Flex justify="center" py={8}><Spinner /></Flex> : (
        <>
          <Box>
            <Flex justify="space-between" align="center" mb={2}>
              <HStack><FiCheckSquare /><Text fontWeight="800" fontSize="sm">In progress ({openCount})</Text></HStack>
              <HStack>
                {owners.length > 0 && (
                  <Select size="xs" w="170px" borderRadius="md" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)}>
                    <option value="">Everyone&apos;s checklists</option>
                    {owners.map((o) => <option key={o} value={o}>{o}</option>)}
                    <option value="__none">No owner yet</option>
                  </Select>
                )}
                <Button size="xs" variant="ghost" onClick={() => setShowFinished((v) => !v)}>{showFinished ? 'Hide finished' : 'Show finished'}</Button>
              </HStack>
            </Flex>
            {checklists.length ? (
              <VStack align="stretch" spacing={2}>
                {checklists.map((c) => <ChecklistRow key={c._id} c={c} onOpen={(id) => ws.openIssue?.(id)} onEdit={canManage ? setEditingRun : undefined} />)}
              </VStack>
            ) : <Text fontSize="sm" color={muted}>No checklists running. Pick a template below to start one.</Text>}
          </Box>

          <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={3}>
            {visibleTemplates.map((t) => {
              const meta = KIND_META[t.kind] || KIND_META.general;
              const mayUse = t.active && (!peopleKind(t) || canManage);
              return (
                <Flex key={t._id} direction="column" bg={cardBg} border="1px solid" borderColor={border} borderRadius="2xl" p={4} boxShadow="xs" opacity={t.active ? 1 : 0.55}>
                  <HStack justify="space-between" align="flex-start">
                    <HStack spacing={2.5} align="flex-start">
                      <Text fontSize="2xl" lineHeight="1">{t.emoji}</Text>
                      <Box>
                        <Text fontWeight="800" fontSize="14px">{t.name}</Text>
                        <HStack spacing={1.5} mt={0.5}>
                          <Badge colorScheme={meta.color} fontSize="9px">{meta.label}</Badge>
                          <Text fontSize="11px" color={muted}>{t.steps.length} steps · used {t.timesUsed || 0}×</Text>
                          {!t.active && <Badge fontSize="9px">off</Badge>}
                        </HStack>
                      </Box>
                    </HStack>
                    {canManage && <IconButton size="xs" variant="ghost" icon={<FiEdit2 />} aria-label="Edit template" onClick={() => setEditing(t)} />}
                  </HStack>
                  <Text fontSize="12px" color={muted} mt={2} flex="1">{t.description}</Text>
                  <Text fontSize="10px" color={muted} mt={1}>
                    By {t.createdByName || 'IT'}{t.updatedByName ? ` · last edited by ${t.updatedByName}` : ''}
                  </Text>
                  <Button
                    mt={3}
                    size="sm"
                    leftIcon={<FiPlay />}
                    variant={mayUse ? 'solid' : 'outline'}
                    bg={mayUse ? BRAND : undefined}
                    color={mayUse ? 'white' : undefined}
                    _hover={mayUse ? { bg: '#3a7d5c' } : undefined}
                    isDisabled={!mayUse}
                    title={!t.active ? 'Switched off' : (!mayUse ? 'Only the IT Manager or Team Leader can start this' : undefined)}
                    onClick={() => setUsing(t)}
                  >
                    Use template
                  </Button>
                </Flex>
              );
            })}
          </SimpleGrid>
        </>
      )}

      {using && <UseTemplateModal template={using} onClose={() => setUsing(null)} onDone={started} />}
      {editingRun && <EditRunningChecklist checklist={editingRun} onClose={() => setEditingRun(null)} onSaved={() => { setEditingRun(null); load(); ws.fetchTasks?.(); }} />}
      {editing && <TemplateForm initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </VStack>
  );
}
