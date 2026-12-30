import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StarIcon } from './BadgeMedallion';
import EvaluationCard from './EvaluationCard';
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  Select,
  SimpleGrid,
  Spinner,
  Text,
  Textarea,
  Tooltip,
  VStack,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiAlertCircle, FiCheckCircle, FiChevronLeft, FiChevronRight, FiCircle, FiGithub, FiPlus, FiStar, FiTrash2 } from 'react-icons/fi';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { displayNameForUser, isActiveTeamMember } from '../utils/itProject';
import { itRoleLabel } from '../utils/itSpecialties';

const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const shiftMonth = (key, n) => { const [y, m] = key.split('-').map(Number); return monthKey(new Date(y, m - 1 + n, 1)); };
const monthLabel = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' }); };

function Metric({ label, value, hint, tone }) {
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  return (
    <Tooltip label={hint} isDisabled={!hint} hasArrow>
      <Box border="1px solid" borderColor={border} borderRadius="lg" px={3} py={2}>
        <Text fontSize="xl" fontWeight="800" color={tone}>{value}</Text>
        <Text fontSize="11px" color={muted}>{label}</Text>
      </Box>
    </Tooltip>
  );
}

// Monthly review of one person: delivery, quality, code in their projects, notes and agreed actions.
// IT Manager: anyone. Team Leader: anyone but the Manager. IT Officer: their own, read-only.
export default function MonthlyReview() {
  const toast = useToast();
  const { currentUser, users } = useUserStore();
  const token = currentUser?.token;
  const viewerRole = itRoleLabel(currentUser?.role);
  const isLead = viewerRole === 'IT Manager' || viewerRole === 'IT Team Leader';
  const people = useMemo(() => (users || [])
    .filter(isActiveTeamMember)
    .filter((u) => viewerRole === 'IT Manager' || itRoleLabel(u.role) !== 'IT Manager')
    .filter((u) => String(u._id) !== String(currentUser?._id)) // nobody reviews themselves
    .sort((a, b) => displayNameForUser(a).localeCompare(displayNameForUser(b))), [users, viewerRole, currentUser?._id, isLead]);

  const [userId, setUserId] = useState('');
  const [month, setMonth] = useState(monthKey(new Date()));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ ratings: {}, ratingNotes: {}, wentWell: '', toImprove: '', actions: [] });
  const [newAction, setNewAction] = useState('');
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const cardBg = useColorModeValue('white', 'gray.800');

  useEffect(() => {
    if (userId) return;
    if (!isLead) setUserId(String(currentUser?._id || ''));
    else if (people[0]) setUserId(String(people[0]._id));
  }, [people, isLead, currentUser?._id, userId]);

  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const base = `${import.meta.env.VITE_API_URL}/api/it-projects/reviews`;

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const [{ data: r }, { data: h }] = await Promise.all([
        axios.get(`${base}/${userId}/${month}`, { headers }),
        axios.get(`${base}/${userId}`, { headers }).catch(() => ({ data: { data: [] } })),
      ]);
      if (!r?.data?.tasks) throw new Error('Unexpected answer from the server');
      setData(r.data);
      const rev = r.data.review;
      setForm({ ratings: rev?.evaluation?.ratings || {}, ratingNotes: rev?.evaluation?.notes || {}, wentWell: rev?.wentWell || '', toImprove: rev?.toImprove || '', actions: rev?.actions || [] });
      setHistory(h.data || []);
    } catch (e) {
      setData(null);
      toast({ status: 'error', title: e?.response?.data?.message || 'Could not load the review' });
    } finally {
      setLoading(false);
    }
  }, [userId, month, base, headers, toast]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const snapshot = { tasks: { ...data.tasks, completedList: undefined }, code: data.code };
      await axios.put(`${base}/${userId}/${month}`, { ...form, snapshot }, { headers });
      toast({ status: 'success', title: 'Review saved', duration: 2000 });
      load();
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || 'Could not save' });
    } finally {
      setSaving(false);
    }
  };

  const addAction = () => {
    const text = newAction.trim();
    if (!text) return;
    setForm((f) => ({ ...f, actions: [...f.actions, { text, done: false }] }));
    setNewAction('');
  };

  const t = data?.tasks;
  const c = data?.code;
  const canEdit = Boolean(data?.canEdit);
  const isFuture = month > monthKey(new Date());

  return (
    <VStack align="stretch" spacing={4}>
      <Flex gap={3} align="center" flexWrap="wrap">
        {isLead && (
          <Select size="sm" maxW="260px" value={userId} onChange={(e) => setUserId(e.target.value)} borderRadius="lg">
            {people.map((u) => <option key={u._id} value={u._id}>{displayNameForUser(u)} · {itRoleLabel(u.role)}</option>)}
          </Select>
        )}
        <HStack spacing={1}>
          <IconButton size="sm" variant="ghost" icon={<FiChevronLeft />} aria-label="Previous month" onClick={() => setMonth((m) => shiftMonth(m, -1))} />
          <Text fontWeight="800" fontSize="sm" minW="130px" textAlign="center">{monthLabel(month)}</Text>
          <IconButton size="sm" variant="ghost" icon={<FiChevronRight />} aria-label="Next month" isDisabled={isFuture || month === monthKey(new Date())} onClick={() => setMonth((m) => shiftMonth(m, 1))} />
        </HStack>
        {history.length > 0 && (
          <HStack spacing={1} flexWrap="wrap">
            {history.slice(0, 6).map((h) => (
              <Badge key={h.month} cursor="pointer" onClick={() => setMonth(h.month)} colorScheme={h.month === month ? 'green' : 'gray'} variant={h.month === month ? 'solid' : 'subtle'} borderRadius="full" px={2}>
                {monthLabel(h.month).split(' ')[0].slice(0, 3)} {h.evaluation?.total ?? (h.rating ? `★${h.rating}` : '')}
              </Badge>
            ))}
          </HStack>
        )}
        {loading && <Spinner size="sm" />}
      </Flex>

      {data && (
        <>
          {data.evaluation && (
            <EvaluationCard
              live={data.evaluation}
              saved={data.review?.evaluation}
              facts={{ standups: data.evaluation.standups, dutiesDue: t.dutiesDue, dutiesOnTime: t.dutiesOnTime }}
              ratings={form.ratings}
              notes={form.ratingNotes}
              canEdit={canEdit}
              onRate={(id, n) => setForm((f) => ({ ...f, ratings: { ...f.ratings, [id]: n } }))}
              onNote={(id, text) => setForm((f) => ({ ...f, ratingNotes: { ...f.ratingNotes, [id]: text } }))}
            />
          )}

          <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
            <Text fontWeight="800" fontSize="sm" mb={3}>Delivery &amp; quality</Text>
            <SimpleGrid columns={{ base: 2, md: 4 }} spacing={2}>
              <Metric label="Tasks completed" value={t.completed} hint={`${t.assigned} new tasks were assigned this month`} />
              <Metric label="On time" value={t.onTimeRate === null ? '—' : `${t.onTimeRate}%`} hint="Submitted by their due date (tasks with a due date). Waiting for approval does not count." tone={t.onTimeRate !== null && t.onTimeRate < 70 ? 'orange.400' : undefined} />
              <Metric label="Sent back" value={t.returned} hint="Work returned or rejected in review" tone={t.returned ? 'orange.400' : undefined} />
              <Metric label="Overdue, still open" value={t.overdueOpen} tone={t.overdueOpen ? 'red.400' : undefined} />
              <Metric label="Story points done" value={t.storyPoints} />
              <Metric label="Support requests handled" value={t.supportHandled} />
              <Metric label="Tasks linked to code" value={t.linkedToCode} hint="Completed tasks with commits or pull requests" />
              <Metric label="New tasks this month" value={t.assigned} />
            </SimpleGrid>
          </Box>

          {data.awards && (
            <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
              <HStack mb={2} spacing={2}>
                <StarIcon size={16} />
                <Text fontWeight="800" fontSize="sm">Recognition this month</Text>
                <Text fontSize="12px" color={muted}>
                  {data.awards.stars} star{data.awards.stars === 1 ? '' : 's'}
                  {data.awards.badges.length ? ` · ${data.awards.badges.join(', ')}` : ''}
                </Text>
              </HStack>
              {data.awards.list.length === 0 ? (
                <Text fontSize="13px" color={muted}>No stars or badges given this month.</Text>
              ) : (
                <VStack align="stretch" spacing={1}>
                  {data.awards.list.slice(0, 10).map((a) => (
                    <Text key={a._id} fontSize="12.5px">
                      {a.kind === 'star' ? 'Star' : 'Badge'}: “{a.reason}” <Text as="span" color={muted}>· {a.givenByName}</Text>
                    </Text>
                  ))}
                </VStack>
              )}
            </Box>
          )}

          <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
            <HStack mb={3}><Icon as={FiGithub} /><Text fontWeight="800" fontSize="sm">Code in their projects</Text>{c?.login && <Text fontSize="12px" color={muted}>@{c.login}</Text>}</HStack>
            {!c?.linked && <Text fontSize="13px" color={muted}>No GitHub username on their profile yet.</Text>}
            {c?.linked && c.connected === false && <Text fontSize="13px" color={muted}>GitHub isn&apos;t connected.</Text>}
            {c?.error && <Text fontSize="13px" color="orange.400">Couldn&apos;t reach GitHub: {c.error}</Text>}
            {c?.linked && c.connected && (
              <>
                <SimpleGrid columns={{ base: 2, md: 4 }} spacing={2}>
                  <Metric label="Commits" value={c.commits} />
                  <Metric label="Active days" value={c.activeDays} hint="Days with at least one commit" />
                  <Metric label="Pull requests opened" value={c.prsOpened} />
                  <Metric label="Pull requests merged" value={c.prsMerged} />
                </SimpleGrid>
                <VStack align="stretch" spacing={0.5} mt={3}>
                  {(c.projects || []).map((p) => (
                    <HStack key={p.repo} fontSize="12px" justify="space-between">
                      <Text noOfLines={1}>{p.project} <Text as="span" color={muted}>· {p.repo.split('/').pop()}</Text></Text>
                      <Text color={muted}>{p.commits} commits · {p.prsMerged} merged</Text>
                    </HStack>
                  ))}
                  {!(c.projects || []).length && <Text fontSize="12px" color={muted}>Not on any project with a linked repository.</Text>}
                  {c.partial && <HStack fontSize="11px" color="orange.400"><Icon as={FiAlertCircle} /><Text>Some repositories didn&apos;t answer; numbers may be low. Reload to retry.</Text></HStack>}
                </VStack>
                <Text fontSize="10px" color={muted} mt={2}>Only commits and pull requests in the repositories of their projects count. Use this as one signal, next to delivery.</Text>
              </>
            )}
          </Box>

          {t.completedList?.length > 0 && (
            <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
              <Text fontWeight="800" fontSize="sm" mb={2}>Completed this month</Text>
              <VStack align="stretch" spacing={0.5} maxH="220px" overflowY="auto">
                {t.completedList.map((x) => (
                  <HStack key={x._id} fontSize="12px">
                    <Text fontFamily="mono" color={muted} minW="64px">{x.key}</Text>
                    <Text flex="1" noOfLines={1}>{x.title}</Text>
                    {x.late && <Badge colorScheme="orange" fontSize="9px">late</Badge>}
                    <Text color={muted} fontSize="11px">{new Date(x.resolvedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}</Text>
                  </HStack>
                ))}
              </VStack>
            </Box>
          )}

          {!canEdit && !data.review && (
            <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
              <Text fontWeight="800" fontSize="sm" mb={1}>Review &amp; agreed actions</Text>
              <Text fontSize="13px" color={muted}>Your lead has not written the review for this month yet.</Text>
            </Box>
          )}
          {!canEdit && data.review && (
            <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
              <Flex justify="space-between" align="center" mb={3} flexWrap="wrap" gap={2}>
                <Text fontWeight="800" fontSize="sm">Review &amp; agreed actions</Text>
                {!data.review.evaluation && data.review.rating > 0 && (
                  <HStack spacing={0.5} aria-label={`${data.review.rating} of 5 stars`}>
                    {[1, 2, 3, 4, 5].map((n) => <Icon key={n} as={FiStar} boxSize={3.5} fill={data.review.rating >= n ? 'currentColor' : 'none'} color={data.review.rating >= n ? 'yellow.400' : muted} />)}
                  </HStack>
                )}
              </Flex>
              <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                <Box>
                  <Text fontSize="12px" fontWeight="700" mb={1}>What went well</Text>
                  <Text fontSize="13px" whiteSpace="pre-wrap" color={form.wentWell ? undefined : muted}>{form.wentWell || 'Nothing written.'}</Text>
                </Box>
                <Box>
                  <Text fontSize="12px" fontWeight="700" mb={1}>To improve</Text>
                  <Text fontSize="13px" whiteSpace="pre-wrap" color={form.toImprove ? undefined : muted}>{form.toImprove || 'Nothing written.'}</Text>
                </Box>
              </SimpleGrid>
              <Text fontSize="12px" fontWeight="700" mt={3} mb={1}>Agreed actions</Text>
              <VStack align="stretch" spacing={1}>
                {form.actions.map((a, i) => (
                  <HStack key={`${a.text}${i}`} spacing={2}>
                    <Icon as={a.done ? FiCheckCircle : FiCircle} color={a.done ? 'green.500' : muted} boxSize={3.5} />
                    <Text fontSize="13px" flex="1" textDecoration={a.done ? 'line-through' : 'none'}>{a.text}</Text>
                  </HStack>
                ))}
                {!form.actions.length && <Text fontSize="12px" color={muted}>No actions.</Text>}
              </VStack>
              <Text fontSize="11px" color={muted} mt={3}>
                Written by {data.review.updatedByName || data.review.createdByName} · {new Date(data.review.updatedAt).toLocaleDateString()}
              </Text>
            </Box>
          )}
          {canEdit && (
          <Box bg={cardBg} border="1px solid" borderColor={border} borderRadius="xl" p={4}>
            <Flex justify="space-between" align="center" mb={3} flexWrap="wrap" gap={2}>
              <Text fontWeight="800" fontSize="sm">Review &amp; agreed actions</Text>
            </Flex>
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
              <Box>
                <Text fontSize="12px" fontWeight="700" mb={1}>What went well</Text>
                <Textarea size="sm" rows={4} isReadOnly={!canEdit} value={form.wentWell} onChange={(e) => setForm((f) => ({ ...f, wentWell: e.target.value }))} placeholder={canEdit ? 'Wins, good work, help to others…' : ''} />
              </Box>
              <Box>
                <Text fontSize="12px" fontWeight="700" mb={1}>To improve</Text>
                <Textarea size="sm" rows={4} isReadOnly={!canEdit} value={form.toImprove} onChange={(e) => setForm((f) => ({ ...f, toImprove: e.target.value }))} placeholder={canEdit ? 'What to do differently next month…' : ''} />
              </Box>
            </SimpleGrid>
            <Text fontSize="12px" fontWeight="700" mt={3} mb={1}>Agreed actions</Text>
            <VStack align="stretch" spacing={1}>
              {form.actions.map((a, i) => (
                <HStack key={`${a.text}${i}`} spacing={2}>
                  <Checkbox isChecked={a.done} isDisabled={!canEdit} onChange={(e) => setForm((f) => ({ ...f, actions: f.actions.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)) }))} />
                  <Text fontSize="13px" flex="1" textDecoration={a.done ? 'line-through' : 'none'}>{a.text}</Text>
                  {canEdit && <IconButton size="xs" variant="ghost" icon={<FiTrash2 />} aria-label="Remove" onClick={() => setForm((f) => ({ ...f, actions: f.actions.filter((_, j) => j !== i) }))} />}
                </HStack>
              ))}
              {!form.actions.length && !canEdit && <Text fontSize="12px" color={muted}>No actions yet.</Text>}
              {canEdit && (
                <HStack>
                  <Input size="sm" value={newAction} placeholder="e.g. Put the task key in every branch" onChange={(e) => setNewAction(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addAction(); }} />
                  <IconButton size="sm" icon={<FiPlus />} aria-label="Add action" onClick={addAction} />
                </HStack>
              )}
            </VStack>
            <Flex justify="space-between" align="center" mt={3}>
              <Text fontSize="11px" color={muted}>
                {data.review ? `Saved by ${data.review.updatedByName || data.review.createdByName} · ${new Date(data.review.updatedAt).toLocaleDateString()}` : 'Not reviewed yet'}
              </Text>
              {canEdit && <Button size="sm" colorScheme="green" isLoading={saving} onClick={save}>Save review</Button>}
            </Flex>
          </Box>
          )}
        </>
      )}
      {!data && !loading && userId && <Text fontSize="sm" color={muted}>No data.</Text>}
    </VStack>
  );
}
