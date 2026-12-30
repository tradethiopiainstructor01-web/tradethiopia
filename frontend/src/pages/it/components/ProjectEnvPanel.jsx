import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Code,
  Collapse,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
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
import {
  FiAlertTriangle,
  FiCopy,
  FiDownload,
  FiEdit2,
  FiEye,
  FiEyeOff,
  FiKey,
  FiLock,
  FiPackage,
  FiPlus,
  FiRefreshCw,
  FiTrash2,
  FiUpload,
} from 'react-icons/fi';
import { useItApi } from './ProjectCodePanel';
import { timeAgo } from '../utils/itIssue';

const BRAND = '#2d6a4f';
const ENVS = ['development', 'staging', 'production'];
const ENV_COLOR = { development: 'blue', staging: 'orange', production: 'red' };
const errMsg = (e) => e?.response?.data?.message || e.message || 'Request failed';

function Dependencies({ project }) {
  const api = useItApi();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState({});
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');

  const load = useCallback(async (refresh) => {
    if (!project.repo?.fullName) return;
    setLoading(true);
    setError('');
    try {
      const r = await api('get', `/${project._id}/repo/dependencies${refresh ? '?refresh=1' : ''}`);
      setData(r.data);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [api, project._id, project.repo?.fullName]);
  useEffect(() => { load(false); }, [load]);

  if (!project.repo?.fullName) {
    return <Text fontSize="sm" color={muted}>Link a GitHub repository (Code tab) to see its dependencies and required environment variables.</Text>;
  }

  return (
    <Box>
      <HStack mb={2}>
        <Text fontWeight="800" fontSize="sm" flex="1">Dependencies</Text>
        <IconButton size="xs" variant="ghost" icon={<FiRefreshCw />} aria-label="Refresh" isLoading={loading} onClick={() => load(true)} />
      </HStack>
      {error && <Text fontSize="sm" color="red.400">{error}</Text>}
      {!data && loading && <Spinner size="sm" />}
      {data && !data.manifests.length && <Text fontSize="sm" color={muted}>No package.json, requirements.txt or composer.json found in the repo root, backend/ or frontend/.</Text>}
      <VStack align="stretch" spacing={2}>
        {data?.manifests.map((m) => {
          const deps = Object.entries(m.dependencies || {});
          const dev = Object.entries(m.devDependencies || {});
          const isOpen = open[m.path];
          return (
            <Box key={m.path} border="1px solid" borderColor={border} borderRadius="lg" p={3}>
              <HStack cursor="pointer" onClick={() => setOpen((o) => ({ ...o, [m.path]: !o[m.path] }))}>
                <Icon as={FiPackage} color={muted} />
                <Code fontSize="12px">{m.path}</Code>
                <Badge fontSize="9px">{m.type}</Badge>
                <Text fontSize="12px" color={muted} flex="1" textAlign="right">{deps.length} deps · {dev.length} dev</Text>
              </HStack>
              {m.engines && <Text fontSize="11px" color={muted} mt={1}>Engines: {Object.entries(m.engines).map(([k, v]) => `${k} ${v}`).join(', ')}</Text>}
              {m.scripts && Object.keys(m.scripts).length > 0 && (
                <HStack mt={1.5} spacing={1} flexWrap="wrap">
                  {Object.keys(m.scripts).slice(0, 10).map((s) => <Tooltip key={s} label={m.scripts[s]}><Badge fontSize="9px" variant="outline">npm run {s}</Badge></Tooltip>)}
                </HStack>
              )}
              <Collapse in={isOpen} animateOpacity>
                <SimpleGrid columns={2} spacingX={4} spacingY={0.5} mt={2} fontSize="12px">
                  {deps.map(([n, v]) => <HStack key={n} justify="space-between"><Text noOfLines={1}>{n}</Text><Text color={muted} fontFamily="mono">{v}</Text></HStack>)}
                  {dev.map(([n, v]) => <HStack key={`d-${n}`} justify="space-between" opacity={0.7}><Text noOfLines={1}>{n} <Text as="span" fontSize="10px">(dev)</Text></Text><Text color={muted} fontFamily="mono">{v}</Text></HStack>)}
                </SimpleGrid>
              </Collapse>
            </Box>
          );
        })}
      </VStack>
      {data?.envExamples?.length > 0 && (
        <Box mt={3}>
          <Text fontSize="12px" fontWeight="700" mb={1}>Required by .env.example</Text>
          {data.envExamples.map((e) => (
            <Text key={e.path} fontSize="11px" color={muted} mb={1}><Code fontSize="10px">{e.path}</Code> {e.keys.join(', ') || 'no keys'}</Text>
          ))}
        </Box>
      )}
      {data && <Text fontSize="10px" color={muted} mt={2}>Read from GitHub {timeAgo(data.fetchedAt)}</Text>}
    </Box>
  );
}

function VarForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState({ key: '', description: '', environment: 'development', ...initial, value: '' });
  const [changeValue, setChangeValue] = useState(!initial);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const body = { key: form.key.trim(), description: form.description, environment: form.environment };
      if (changeValue) body.value = form.value;
      await onSave(body);
    } finally {
      setBusy(false);
    }
  };
  return (
    <VStack align="stretch" spacing={2} p={3} borderRadius="lg" border="1px dashed" borderColor="gray.400">
      <HStack>
        <Input size="sm" fontFamily="mono" placeholder="KEY_NAME" value={form.key} onChange={(e) => setForm((f) => ({ ...f, key: e.target.value.toUpperCase() }))} />
        <Select size="sm" w="150px" value={form.environment} onChange={(e) => setForm((f) => ({ ...f, environment: e.target.value }))}>
          {ENVS.map((env) => <option key={env} value={env}>{env}</option>)}
        </Select>
      </HStack>
      {initial && (
        <HStack fontSize="12px"><Switch size="sm" isChecked={changeValue} onChange={(e) => setChangeValue(e.target.checked)} /><Text>Change the value</Text></HStack>
      )}
      {changeValue && <Input size="sm" type="password" autoComplete="new-password" fontFamily="mono" placeholder="value (stored encrypted)" value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} />}
      <Input size="sm" placeholder="What is it for? (optional)" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      <HStack justify="flex-end">
        <Button size="xs" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button size="xs" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={busy} isDisabled={!form.key.trim()} onClick={submit}>Save</Button>
      </HStack>
    </VStack>
  );
}

function EnvVault({ project, requiredKeys }) {
  const api = useItApi();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [envFilter, setEnvFilter] = useState('all');
  const [revealed, setRevealed] = useState({});
  const [editing, setEditing] = useState(null); // 'new' | var id
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importEnv, setImportEnv] = useState('development');
  const [log, setLog] = useState(null);
  const timers = useRef({});
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const rowHover = useColorModeValue('gray.50', 'whiteAlpha.50');

  const load = useCallback(() => {
    api('get', `/${project._id}/env`).then((r) => setData(r.data)).catch((e) => toast({ status: 'error', title: errMsg(e) }));
  }, [api, project._id, toast]);
  useEffect(load, [load]);
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  const canManage = Boolean(data?.canManage);
  const vars = useMemo(() => (data?.vars || []).filter((v) => envFilter === 'all' || v.environment === envFilter), [data, envFilter]);
  const missing = useMemo(() => {
    if (!requiredKeys?.length || !data) return [];
    const have = new Set(data.vars.map((v) => v.key));
    return requiredKeys.filter((k) => !have.has(k));
  }, [requiredKeys, data]);

  const fetchValue = async (v, action) => {
    const r = await api('post', `/${project._id}/env/${v._id}/reveal`, { action });
    return r.data.value;
  };

  const toggleReveal = async (v) => {
    if (revealed[v._id] !== undefined) {
      setRevealed((r) => { const n = { ...r }; delete n[v._id]; return n; });
      return;
    }
    try {
      const value = await fetchValue(v, 'revealed');
      setRevealed((r) => ({ ...r, [v._id]: value }));
      clearTimeout(timers.current[v._id]);
      timers.current[v._id] = setTimeout(() => setRevealed((r) => { const n = { ...r }; delete n[v._id]; return n; }), 20000);
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const copy = async (v) => {
    try {
      const value = await fetchValue(v, 'copied');
      await navigator.clipboard.writeText(value);
      toast({ status: 'success', title: `${v.key} copied (logged)`, duration: 1800 });
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const save = async (body, id) => {
    try {
      if (id) await api('put', `/${project._id}/env/${id}`, body);
      else await api('post', `/${project._id}/env`, body);
      setEditing(null);
      setRevealed({});
      load();
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const remove = async (v) => {
    if (!window.confirm(`Delete ${v.key} (${v.environment})? This cannot be undone.`)) return;
    try {
      await api('delete', `/${project._id}/env/${v._id}`);
      load();
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const doImport = async () => {
    try {
      const r = await api('post', `/${project._id}/env/import`, { content: importText, environment: importEnv });
      toast({ status: 'success', title: `Imported: ${r.data.added} added, ${r.data.updated} updated` });
      setImportText('');
      setImportOpen(false);
      load();
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const doExport = async (environment) => {
    try {
      const r = await api('get', `/${project._id}/env/export?environment=${environment}`);
      const blob = new Blob([r.data.content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = r.data.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  const loadLog = async () => {
    if (log) { setLog(null); return; }
    try {
      const r = await api('get', `/${project._id}/env/log`);
      setLog(r.data);
    } catch (e) {
      toast({ status: 'error', title: errMsg(e) });
    }
  };

  if (!data) return <Flex justify="center" py={4}><Spinner size="sm" /></Flex>;

  return (
    <Box>
      <HStack mb={2} flexWrap="wrap" spacing={2}>
        <Icon as={FiKey} />
        <Text fontWeight="800" fontSize="sm" flex="1">Environment variables</Text>
        <Select size="xs" w="130px" value={envFilter} onChange={(e) => setEnvFilter(e.target.value)}>
          <option value="all">All environments</option>
          {ENVS.map((env) => <option key={env} value={env}>{env}</option>)}
        </Select>
        {canManage && <Button size="xs" leftIcon={<FiPlus />} onClick={() => setEditing('new')}>Add</Button>}
        {canManage && <Button size="xs" variant="outline" leftIcon={<FiUpload />} onClick={() => setImportOpen((o) => !o)}>Import .env</Button>}
      </HStack>

      <HStack fontSize="11px" color={muted} mb={2} spacing={1}>
        <Icon as={FiLock} />
        <Text>
          {canManage
            ? 'Values are encrypted. Every reveal, copy and export is logged with your name.'
            : 'Values are encrypted and visible only to the IT Manager. Ask them when you need one.'}
        </Text>
      </HStack>

      {missing.length > 0 && (
        <HStack bg="orange.50" _dark={{ bg: 'orange.900' }} borderRadius="md" px={3} py={2} mb={2} align="flex-start">
          <Icon as={FiAlertTriangle} color="orange.400" mt={0.5} />
          <Text fontSize="12px">Not in the vault yet (from .env.example): <b>{missing.join(', ')}</b></Text>
        </HStack>
      )}

      <Collapse in={importOpen} animateOpacity>
        <Box border="1px dashed" borderColor={border} borderRadius="lg" p={3} mb={2}>
          <Textarea size="sm" fontFamily="mono" fontSize="12px" minH="120px" placeholder={'DATABASE_URL=...\nJWT_SECRET=...'} value={importText} onChange={(e) => setImportText(e.target.value)} />
          <HStack mt={2} justify="flex-end">
            <Select size="xs" w="140px" value={importEnv} onChange={(e) => setImportEnv(e.target.value)}>
              {ENVS.map((env) => <option key={env} value={env}>{env}</option>)}
            </Select>
            <Button size="xs" bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isDisabled={!importText.trim()} onClick={doImport}>Import (overwrites same keys)</Button>
          </HStack>
        </Box>
      </Collapse>

      {editing === 'new' && <Box mb={2}><VarForm onSave={(b) => save(b)} onCancel={() => setEditing(null)} /></Box>}

      <VStack align="stretch" spacing={0} border="1px solid" borderColor={border} borderRadius="lg" overflow="hidden">
        {vars.map((v) => (
          editing === v._id ? (
            <Box key={v._id} p={2}><VarForm initial={v} onSave={(b) => save(b, v._id)} onCancel={() => setEditing(null)} /></Box>
          ) : (
            <HStack key={v._id} px={3} py={2} borderBottom="1px solid" borderColor={border} _last={{ borderBottom: 'none' }} _hover={{ bg: rowHover }} spacing={2}>
              <Box flex="1" minW={0}>
                <HStack spacing={1.5}>
                  <Code fontSize="12px" fontWeight="700" bg="transparent" px={0}>{v.key}</Code>
                  <Badge fontSize="9px" colorScheme={ENV_COLOR[v.environment]}>{v.environment}</Badge>
                  {!v.hasValue && <Badge fontSize="9px" colorScheme="gray">empty</Badge>}
                </HStack>
                {v.description && <Text fontSize="11px" color={muted} noOfLines={1}>{v.description}</Text>}
                {canManage && (
                  <Text fontSize="12px" fontFamily="mono" noOfLines={1} wordBreak="break-all">
                    {revealed[v._id] !== undefined ? (revealed[v._id] || '(empty)') : (v.hasValue ? '••••••••••••' : '')}
                  </Text>
                )}
              </Box>
              {canManage && v.hasValue && (
                <>
                  <Tooltip label={revealed[v._id] !== undefined ? 'Hide' : 'Reveal for 20 seconds (logged)'}>
                    <IconButton size="xs" variant="ghost" icon={revealed[v._id] !== undefined ? <FiEyeOff /> : <FiEye />} aria-label="Reveal" onClick={() => toggleReveal(v)} />
                  </Tooltip>
                  <Tooltip label="Copy (logged)"><IconButton size="xs" variant="ghost" icon={<FiCopy />} aria-label="Copy" onClick={() => copy(v)} /></Tooltip>
                </>
              )}
              {canManage && <IconButton size="xs" variant="ghost" icon={<FiEdit2 />} aria-label="Edit" onClick={() => setEditing(v._id)} />}
              {canManage && <IconButton size="xs" variant="ghost" colorScheme="red" icon={<FiTrash2 />} aria-label="Delete" onClick={() => remove(v)} />}
            </HStack>
          )
        ))}
        {!vars.length && <Text fontSize="sm" color={muted} p={3}>No variables yet.</Text>}
      </VStack>

      {canManage && (
        <HStack mt={2} spacing={2} flexWrap="wrap">
          {ENVS.map((env) => (
            <Button key={env} size="xs" variant="outline" leftIcon={<FiDownload />} onClick={() => doExport(env)}>.env.{env}</Button>
          ))}
          <Button size="xs" variant="ghost" onClick={loadLog}>{log ? 'Hide access log' : 'Access log'}</Button>
        </HStack>
      )}

      {log && (
        <VStack align="stretch" spacing={0.5} mt={2} maxH="220px" overflowY="auto" fontSize="12px">
          {log.map((l) => (
            <HStack key={l._id || `${l.at}${l.key}${l.action}`} spacing={2}>
              <Text color={muted} w="80px" flexShrink={0}>{timeAgo(l.at)}</Text>
              <Text><b>{l.userName}</b> {l.action}{l.key ? ` ${l.key}` : ''}{l.environment ? ` (${l.environment})` : ''}</Text>
            </HStack>
          ))}
          {!log.length && <Text color={muted}>No access yet.</Text>}
        </VStack>
      )}
    </Box>
  );
}

export default function ProjectEnvPanel({ project }) {
  const api = useItApi();
  const [requiredKeys, setRequiredKeys] = useState([]);

  // .env.example keys feed the "missing from vault" check.
  useEffect(() => {
    if (!project.repo?.fullName) return;
    api('get', `/${project._id}/repo/dependencies`)
      .then((r) => setRequiredKeys([...new Set((r.data.envExamples || []).flatMap((e) => e.keys))]))
      .catch(() => {});
  }, [api, project._id, project.repo?.fullName]);

  return (
    <VStack align="stretch" spacing={6}>
      <EnvVault project={project} requiredKeys={requiredKeys} />
      <Dependencies project={project} />
    </VStack>
  );
}
