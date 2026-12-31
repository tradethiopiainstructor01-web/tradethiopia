// A change the assistant prepared. Nothing happens until the person presses
// Confirm on exactly what is shown here (low-risk ones run at once and offer Undo).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Badge, Box, Button, Checkbox, Flex, HStack, Input, Select, Spinner, Stack, Table, Tbody, Td, Text, Textarea, Th, Thead, Tr,
  VisuallyHidden, useColorModeValue,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiCheckCircle, FiExternalLink, FiRotateCcw, FiXCircle, FiClock } from 'react-icons/fi';
import { aiApi, errorMessage } from './assistantApi';
import { useAssistantStore } from './assistantStore';

const RISK = {
  low: { label: 'Done at once', scheme: 'gray' },
  medium: { label: 'Needs your OK', scheme: 'blue' },
  high: { label: 'Big change', scheme: 'red' },
};

const STATE = {
  running: { icon: null, color: 'gray.600', text: 'Saving…' },
  done: { icon: FiCheckCircle, color: 'green.600' },
  partial: { icon: FiAlertTriangle, color: 'orange.500' },
  failed: { icon: FiXCircle, color: 'red.500' },
  cancelled: { icon: FiXCircle, color: 'gray.500', text: 'Cancelled. Nothing was changed.' },
  stale: { icon: FiAlertTriangle, color: 'orange.500' },
  expired: { icon: FiClock, color: 'gray.500', text: 'This preview expired. Nothing was changed. Ask again to see the current details.' },
  undoing: { icon: null, color: 'gray.600', text: 'Undoing…' },
  undone: { icon: FiRotateCcw, color: 'gray.600' },
};

function FieldTable({ fields, pending }) {
  const muted = useColorModeValue('gray.500', 'gray.400');
  const hasBefore = fields.some((f) => f.before);
  if (!fields.length) return null;
  return (
    <Box as="dl" fontSize="sm" mt={2}>
      {fields.map((f, i) => (
        <Flex key={`${f.label}-${i}`} gap={2} py="3px" borderTopWidth={i ? '1px' : 0} align="start">
          <Text as="dt" color={muted} minW="88px" flexShrink={0}>{f.label}</Text>
          <Box as="dd" m={0} flex="1" whiteSpace="pre-wrap" wordBreak="break-word">
            {hasBefore && f.before && f.before !== 'see table' ? (
              <>
                <Text as="span" textDecoration={pending ? 'line-through' : 'none'} color={muted}>{f.before}</Text>
                <Text as="span" color={muted}>{' → '}</Text>
                <Text as="span" fontWeight="semibold">{f.after}</Text>
              </>
            ) : <Text as="span" fontWeight={f.label === 'Comment' ? 'normal' : 'semibold'}>{f.after}</Text>}
          </Box>
        </Flex>
      ))}
    </Box>
  );
}

function RowsTable({ rows, skipped, onToggle, editable, results }) {
  const head = useColorModeValue('gray.50', 'whiteAlpha.100');
  const resultOf = (id) => (results || []).find((r) => r.rowId === id);
  return (
    <Box mt={2} borderWidth="1px" borderRadius="md" maxH="260px" overflowY="auto">
      <Table size="sm">
        <Thead position="sticky" top={0} bg={head} zIndex={1}>
          <Tr>
            {editable && <Th px={2} w="28px"><VisuallyHidden>Include</VisuallyHidden></Th>}
            <Th px={2}>Task</Th>
            <Th px={2}>Now</Th>
            <Th px={2}>New</Th>
            {!editable && results?.length > 0 && <Th px={2}>Result</Th>}
          </Tr>
        </Thead>
        <Tbody>
          {rows.map((r) => {
            const off = skipped.includes(r.id);
            const res = resultOf(r.id);
            return (
              <Tr key={r.id} opacity={off ? 0.45 : 1}>
                {editable && (
                  <Td px={2}>
                    <Checkbox size="sm" isChecked={!off} onChange={() => onToggle(r.id)} aria-label={`Include ${r.label}`} />
                  </Td>
                )}
                <Td px={2} maxW="180px">
                  <Text as={RouterLink} to={r.link} fontWeight="medium" color="blue.600" noOfLines={1} title={r.title}>{r.label}</Text>
                </Td>
                <Td px={2} color="gray.500" whiteSpace="nowrap">{r.before}</Td>
                <Td px={2} whiteSpace="nowrap" textDecoration={off ? 'line-through' : 'none'}>{r.after}</Td>
                {!editable && results?.length > 0 && (
                  <Td px={2} fontSize="xs" color={!res ? 'gray.400' : res.ok ? 'green.600' : 'red.500'}>
                    {!res ? 'Skipped' : res.ok ? 'Saved' : res.error}
                  </Td>
                )}
              </Tr>
            );
          })}
        </Tbody>
      </Table>
    </Box>
  );
}

function EditForm({ fields, busy, onSave, onClose }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, f.value ?? ''])));
  const set = (name, v) => setValues((s) => ({ ...s, [name]: v }));
  const changed = () => Object.fromEntries(fields.filter((f) => String(values[f.name] ?? '') !== String(f.value ?? '')).map((f) => [f.name, values[f.name]]));
  return (
    <Stack spacing={2} mt={3}>
      {fields.map((f) => (
        <Box key={f.name}>
          <Text as="label" htmlFor={`ai-edit-${f.name}`} fontSize="xs" color="gray.500">{f.label}</Text>
          {f.type === 'textarea' ? (
            <Textarea id={`ai-edit-${f.name}`} size="sm" rows={3} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)} />
          ) : f.type === 'select' ? (
            <Select id={`ai-edit-${f.name}`} size="sm" value={values[f.name]} onChange={(e) => set(f.name, e.target.value)}>
              {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
            </Select>
          ) : (
            <Input id={`ai-edit-${f.name}`} size="sm" type={f.type === 'date' ? 'date' : 'text'} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)} />
          )}
        </Box>
      ))}
      <HStack justify="flex-end">
        <Button size="sm" variant="ghost" onClick={onClose} isDisabled={busy}>Back</Button>
        <Button size="sm" colorScheme="blue" variant="outline" isLoading={busy}
          onClick={() => { const c = changed(); if (Object.keys(c).length) onSave(c); else onClose(); }}>
          Update preview
        </Button>
      </HStack>
    </Stack>
  );
}

export default function ActionCard({ action }) {
  const updateAction = useAssistantStore((s) => s.updateAction);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [skipped, setSkipped] = useState(() => action.skippedRows || []);
  const border = useColorModeValue('gray.300', 'whiteAlpha.300');
  const bg = useColorModeValue('white', 'whiteAlpha.50');
  const polling = useRef(null);

  const pending = action.status === 'pending';
  const risk = RISK[action.risk] || RISK.medium;
  const rows = action.rows || [];
  const picked = rows.length ? rows.length - skipped.filter((id) => rows.some((r) => r.id === id)).length : 0;
  const state = STATE[action.status];

  // A confirm that is still running elsewhere (double click, slow network): check until it ends.
  useEffect(() => {
    if (!['running', 'undoing'].includes(action.status)) return undefined;
    let tries = 0;
    polling.current = setInterval(async () => {
      tries += 1;
      try {
        const fresh = await aiApi.action(action.id);
        if (!['running', 'undoing'].includes(fresh.status) || tries > 20) {
          clearInterval(polling.current);
          updateAction(fresh);
        }
      } catch { if (tries > 20) clearInterval(polling.current); }
    }, 1500);
    return () => clearInterval(polling.current);
  }, [action.id, action.status, updateAction]);

  const run = async (kind, fn) => {
    setBusy(kind);
    setError('');
    try {
      const card = await fn();
      updateAction(card);
      return card;
    } catch (e) {
      setError(errorMessage(e, 'That did not work. Please try again.'));
      if (e?.response?.status === 409 || e?.response?.status === 400) {
        try { updateAction(await aiApi.action(action.id)); } catch { /* keep the card */ }
      }
      return null;
    } finally {
      setBusy('');
    }
  };

  const confirmLabel = useMemo(() => {
    if (rows.length) return `Confirm ${picked} change${picked === 1 ? '' : 's'}`;
    return 'Confirm';
  }, [rows.length, picked]);

  return (
    <Box borderWidth="1px" borderColor={pending && action.risk === 'high' ? 'red.300' : border} borderRadius="md" bg={bg} p={3} mt={2}
      role="group" aria-label={`Proposed change: ${action.title}`}>
      <Flex justify="space-between" align="start" gap={2}>
        <Text fontWeight="semibold" fontSize="sm">{action.title}</Text>
        {pending && <Badge colorScheme={risk.scheme} variant="subtle" flexShrink={0} fontSize="10px">{risk.label}</Badge>}
      </Flex>
      {action.summary && <Text fontSize="sm" color="gray.600" _dark={{ color: 'gray.300' }} mt={1}>{action.summary}</Text>}

      {!editing && <FieldTable fields={(action.fields || []).filter((f) => !(rows.length && f.before === 'see table'))} pending={pending} />}
      {!editing && rows.length > 0 && (
        <RowsTable rows={rows} skipped={skipped} editable={pending} results={action.results}
          onToggle={(id) => setSkipped((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))} />
      )}

      {pending && !editing && (action.warnings || []).length > 0 && (
        <Stack spacing={1} mt={2}>
          {action.warnings.map((w) => (
            <HStack key={w} spacing={2} align="start" fontSize="xs" color="orange.600" _dark={{ color: 'orange.300' }}>
              <Box as={FiAlertTriangle} mt="2px" flexShrink={0} aria-hidden />
              <Text>{w}</Text>
            </HStack>
          ))}
        </Stack>
      )}

      {editing && (
        <EditForm fields={action.editable || []} busy={busy === 'edit'} onClose={() => setEditing(false)}
          onSave={async (changes) => { const card = await run('edit', () => aiApi.editAction(action.id, changes)); if (card) setEditing(false); }} />
      )}

      {error && <Text fontSize="sm" color="red.500" mt={2} role="alert">{error}</Text>}

      {pending && !editing && (
        <HStack mt={3} spacing={2} justify="flex-end">
          <Button size="sm" variant="ghost" isDisabled={!!busy} isLoading={busy === 'cancel'}
            onClick={() => run('cancel', () => aiApi.cancelAction(action.id))}>
            Cancel
          </Button>
          {(action.editable || []).length > 0 && (
            <Button size="sm" variant="outline" isDisabled={!!busy} onClick={() => setEditing(true)}>Edit</Button>
          )}
          <Button size="sm" colorScheme={action.risk === 'high' ? 'red' : 'blue'} isLoading={busy === 'confirm'} loadingText="Saving"
            isDisabled={!!busy || (rows.length > 0 && picked === 0)}
            onClick={() => run('confirm', () => aiApi.confirmAction(action.id, { hash: action.hash, skipRows: skipped }))}>
            {confirmLabel}
          </Button>
        </HStack>
      )}

      {!pending && state && (
        <Flex mt={2} gap={2} align="start" color={state.color} fontSize="sm" role="status">
          {state.icon ? <Box as={state.icon} mt="3px" flexShrink={0} aria-hidden /> : <Spinner size="xs" mt="4px" />}
          <Text>{action.resultMessage || state.text || ''}</Text>
        </Flex>
      )}

      {!pending && (action.canUndo || (action.link && ['done', 'partial'].includes(action.status))) && (
        <HStack mt={2} spacing={2}>
          {action.link && ['done', 'partial'].includes(action.status) && (
            <Button as={RouterLink} to={action.link} size="xs" variant="outline" rightIcon={<FiExternalLink />}>Open</Button>
          )}
          {action.canUndo && (
            <Button size="xs" variant="ghost" leftIcon={<FiRotateCcw />} isLoading={busy === 'undo'}
              onClick={() => run('undo', () => aiApi.undoAction(action.id))}>
              {action.undoLabel || 'Undo'}
            </Button>
          )}
        </HStack>
      )}
    </Box>
  );
}
