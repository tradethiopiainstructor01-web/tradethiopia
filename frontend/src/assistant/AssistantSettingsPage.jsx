// The IT Manager's place to run the assistant: on/off, who can use it, what it
// may change, the AI key and models, the knowledge base, usage and the actions
// log. Kept deliberately plain.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, AlertIcon, Badge, Box, Button, Checkbox, Flex, FormControl, FormHelperText, FormLabel, Heading,
  HStack, IconButton, Input, Modal, ModalBody, ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalOverlay,
  NumberInput, NumberInputField, Radio, RadioGroup, Select, SimpleGrid, Spinner, Stack, Switch, Tab, Table, TabList,
  TabPanel, TabPanels, Tabs, Tbody, Td, Text, Textarea, Th, Thead, Tooltip, Tr, useColorModeValue, useDisclosure, useToast, Wrap, WrapItem,
} from '@chakra-ui/react';
import { FiArrowLeft, FiEdit2, FiPlus, FiTrash2 } from 'react-icons/fi';
import { aiApi, errorMessage } from './assistantApi';
import { useAssistantStore } from './assistantStore';

const MODULE_LABELS = { hr: 'HR and staff records', finance: 'Finance and payroll', customers: 'Customers and sales', contracts: 'Contracts' };

const Section = ({ title, description, children }) => {
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');
  return (
    <Box border="1px solid" borderColor={border} borderRadius="lg" p={{ base: 4, md: 5 }}>
      <Heading as="h3" size="sm" mb={description ? 1 : 4}>{title}</Heading>
      {description && <Text fontSize="sm" color="gray.500" mb={4}>{description}</Text>}
      {children}
    </Box>
  );
};

const fmtDate = (d) => (d ? new Date(d).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

// ---------- Who can use it ----------
function OptionList({ title, options, selected, onChange }) {
  const [q, setQ] = useState('');
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');
  const shown = options.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()));
  const set = new Set(selected);
  return (
    <Box border="1px solid" borderColor={border} borderRadius="md" flex="1" minW={0}>
      <Flex align="center" justify="space-between" px={3} py={2} borderBottom="1px solid" borderColor={border} gap={2}>
        <Text fontSize="sm" fontWeight="600">{title} <Text as="span" color="gray.500" fontWeight="400">({selected.length} chosen)</Text></Text>
        {!!selected.length && <Button size="xs" variant="ghost" onClick={() => onChange([])}>Clear</Button>}
      </Flex>
      {options.length > 8 && (
        <Box px={3} pt={2}><Input size="xs" placeholder={`Search ${title.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${title.toLowerCase()}`} /></Box>
      )}
      <Stack spacing={1} px={3} py={2} maxH="260px" overflowY="auto">
        {!shown.length && <Text fontSize="xs" color="gray.500">Nothing found.</Text>}
        {shown.map((o) => (
          <Checkbox key={o.value} size="sm" isChecked={set.has(o.value)}
            onChange={(e) => onChange(e.target.checked ? [...selected, o.value] : selected.filter((x) => x !== o.value))}>
            {o.label} <Text as="span" color="gray.400" fontSize="xs">· {o.people} {o.people === 1 ? 'person' : 'people'}</Text>
          </Checkbox>
        ))}
      </Stack>
    </Box>
  );
}

function AccessSection({ settings, onSaved }) {
  const toast = useToast();
  const [mode, setMode] = useState(settings.accessMode);
  const [roles, setRoles] = useState(settings.allowedRoles);
  const [depts, setDepts] = useState(settings.allowedDepartments);
  const [preview, setPreview] = useState(null);
  const [showWho, setShowWho] = useState(false);
  const [saving, setSaving] = useState(false);
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');

  const dirty = mode !== settings.accessMode
    || [...roles].sort().join() !== [...settings.allowedRoles].sort().join()
    || [...depts].sort().join() !== [...settings.allowedDepartments].sort().join();

  // Who would have it with the choices on screen (not yet saved).
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      aiApi.admin.accessPreview({ accessMode: mode, allowedRoles: roles, allowedDepartments: depts })
        .then((p) => { if (live) setPreview(p); })
        .catch(() => { if (live) setPreview(null); });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [mode, roles, depts]);

  const save = async () => {
    const others = preview ? preview.people.filter((p) => !p.manager).length : null;
    if (others) {
      // eslint-disable-next-line no-alert
      if (!window.confirm(`The assistant will appear for ${others} ${others === 1 ? 'person' : 'people'} besides you. Continue?`)) return;
    }
    setSaving(true);
    try {
      onSaved(await aiApi.admin.saveSettings({ accessMode: mode, allowedRoles: roles, allowedDepartments: depts }));
      toast({ status: 'success', title: mode === 'manager' ? 'Only you can use the assistant' : 'Access saved' });
    } catch (e) {
      toast({ status: 'error', title: errorMessage(e, 'Could not save.') });
    } finally { setSaving(false); }
  };

  const others = preview ? preview.people.filter((p) => !p.manager).length : null;

  return (
    <Section title="Who can use the assistant" description="People without access do not see the assistant anywhere in the portal.">
      <RadioGroup value={mode} onChange={setMode}>
        <Stack spacing={3}>
          <Radio value="manager" alignItems="flex-start">
            <Text fontSize="sm" fontWeight="500">Only me, for testing</Text>
            <Text fontSize="xs" color="gray.500">Nobody else sees it. Use this while you check that it works well.</Text>
          </Radio>
          <Radio value="selected" alignItems="flex-start">
            <Text fontSize="sm" fontWeight="500">Me and selected departments or roles</Text>
            <Text fontSize="xs" color="gray.500">Someone gets it if their department or their role is ticked.</Text>
          </Radio>
          <Radio value="everyone" alignItems="flex-start">
            <Text fontSize="sm" fontWeight="500">Everyone in the portal</Text>
            <Text fontSize="xs" color="gray.500">All active staff.</Text>
          </Radio>
        </Stack>
      </RadioGroup>

      {mode === 'selected' && (
        <Flex mt={4} gap={3} direction={{ base: 'column', md: 'row' }}>
          <OptionList title="Departments" options={settings.departmentOptions || []} selected={depts} onChange={setDepts} />
          <OptionList title="Roles" options={settings.roleOptions || []} selected={roles} onChange={setRoles} />
        </Flex>
      )}

      <Box mt={4} border="1px solid" borderColor={border} borderRadius="md" px={3} py={2}>
        <Flex align="center" justify="space-between" gap={2} flexWrap="wrap">
          <Text fontSize="sm">
            {preview === null ? 'Counting…' : others === 0
              ? 'Only you will have the assistant.'
              : <>You and <strong>{others}</strong> {others === 1 ? 'other person' : 'other people'} will have the assistant.</>}
          </Text>
          {!!preview?.people.length && (
            <Button size="xs" variant="ghost" onClick={() => setShowWho((v) => !v)}>{showWho ? 'Hide list' : 'Show who'}</Button>
          )}
        </Flex>
        {showWho && preview && (
          <Box mt={2} maxH="240px" overflowY="auto">
            <Table size="sm">
              <Thead><Tr><Th>Name</Th><Th>Role</Th><Th>Department</Th></Tr></Thead>
              <Tbody>
                {preview.people.map((p, i) => (
                  <Tr key={i}><Td>{p.name}{p.manager ? ' (manager)' : ''}</Td><Td fontSize="xs">{p.role}</Td><Td fontSize="xs">{p.department || '—'}</Td></Tr>
                ))}
              </Tbody>
            </Table>
          </Box>
        )}
      </Box>

      <HStack mt={4}>
        <Button size="sm" colorScheme="blue" onClick={save} isLoading={saving} isDisabled={!dirty}>Save access</Button>
        {dirty && <Button size="sm" variant="ghost" onClick={() => { setMode(settings.accessMode); setRoles(settings.allowedRoles); setDepts(settings.allowedDepartments); }}>Undo changes</Button>}
      </HStack>
    </Section>
  );
}

// ---------- What it may change ----------
const RISK_TEXT = { low: 'runs at once, can be undone', medium: 'asks first', high: 'asks first, shows every record' };

function ActionsSection({ settings, onSaved }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const tools = settings.actionTools || [];
  const disabled = settings.disabledTools || [];
  const save = async (patch) => {
    setSaving(true);
    try {
      onSaved(await aiApi.admin.saveSettings(patch));
    } catch (e) {
      toast({ status: 'error', title: errorMessage(e, 'Could not save.') });
    } finally { setSaving(false); }
  };
  return (
    <Section title="What the assistant may change"
      description="Changes always run with the person's own portal permissions and follow the IT workflow. Most of them wait for the person to press Confirm. Every change is in the Actions log.">
      <FormControl display="flex" alignItems="center">
        <Switch id="ai-actions" isChecked={settings.actionsEnabled !== false} isDisabled={saving}
          onChange={(e) => save({ actionsEnabled: e.target.checked })} mr={3} />
        <FormLabel htmlFor="ai-actions" mb={0} fontSize="sm">
          {settings.actionsEnabled !== false ? 'Actions are on' : 'Actions are off: the assistant can only read and answer'}
        </FormLabel>
      </FormControl>
      {settings.actionsEnabled !== false && tools.length > 0 && (
        <Stack spacing={1} mt={4} pl={1}>
          {tools.map((t) => (
            <Checkbox key={t.name} size="sm" isChecked={!disabled.includes(t.name)} isDisabled={saving}
              onChange={(e) => save({ disabledTools: e.target.checked ? disabled.filter((n) => n !== t.name) : [...disabled, t.name] })}>
              <Text as="span" fontSize="sm">{t.title}</Text>
              <Text as="span" fontSize="xs" color="gray.500">{` — ${RISK_TEXT[t.risk] || t.risk}${t.leadsOnly ? ', Team Leader and IT Manager only' : ''}`}</Text>
            </Checkbox>
          ))}
        </Stack>
      )}
    </Section>
  );
}

// ---------- General ----------
function GeneralTab({ settings, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    enabled: settings.enabled, emergencyStop: settings.emergencyStop,
    dailyRequestLimit: settings.dailyRequestLimit, extraGuidance: settings.extraGuidance,
  }));
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async (patch) => {
    setSaving(true);
    try {
      const next = await aiApi.admin.saveSettings(patch);
      onSaved(next);
      toast({ status: 'success', title: 'Saved' });
    } catch (e) {
      toast({ status: 'error', title: errorMessage(e, 'Could not save.') });
    } finally { setSaving(false); }
  };

  return (
    <Stack spacing={5}>
      <AccessSection settings={settings} onSaved={onSaved} />

      <ActionsSection settings={settings} onSaved={onSaved} />

      <Section title="Pause and emergency stop">
        <Stack spacing={4}>
          <FormControl display="flex" alignItems="center">
            <Switch id="ai-enabled" isChecked={form.enabled} onChange={(e) => { set('enabled', e.target.checked); save({ enabled: e.target.checked }); }} mr={3} />
            <Box>
              <FormLabel htmlFor="ai-enabled" mb={0} fontSize="sm">{form.enabled ? 'Running for everyone with access' : 'Paused for others. Only you can use it'}</FormLabel>
            </Box>
          </FormControl>
          <HStack justify="space-between" flexWrap="wrap" gap={2}>
            <Box>
              <Text fontSize="sm" fontWeight="500" color={form.emergencyStop ? 'red.600' : undefined}>
                {form.emergencyStop ? 'Emergency stop is on: no answers for anyone' : 'Emergency stop'}
              </Text>
              <Text fontSize="xs" color="gray.500">Stops every answer at once, yours included. The rest of the portal keeps working.</Text>
            </Box>
            <Button size="sm" colorScheme={form.emergencyStop ? 'green' : 'red'} variant={form.emergencyStop ? 'solid' : 'outline'} isLoading={saving}
              onClick={() => { const v = !form.emergencyStop; set('emergencyStop', v); save({ emergencyStop: v }); }}>
              {form.emergencyStop ? 'Start it again' : 'Stop now'}
            </Button>
          </HStack>
        </Stack>
      </Section>

      <Section title="Daily limit and guidance">
        <FormControl maxW="260px">
          <FormLabel fontSize="sm">Questions per person per day</FormLabel>
          <NumberInput size="sm" min={1} max={5000} value={form.dailyRequestLimit} onChange={(_, n) => set('dailyRequestLimit', Number.isFinite(n) ? n : '')}>
            <NumberInputField />
          </NumberInput>
          <FormHelperText fontSize="xs">People are warned at 80%. The count resets at midnight, Addis Ababa time.</FormHelperText>
        </FormControl>
        <FormControl mt={5}>
          <FormLabel fontSize="sm">Extra guidance</FormLabel>
          <Textarea size="sm" rows={4} maxLength={2000} value={form.extraGuidance} onChange={(e) => set('extraGuidance', e.target.value)}
            placeholder="For example: When you list tasks, always show the issue key first." />
          <FormHelperText fontSize="xs">Added to every conversation. The assistant&rsquo;s safety rules always come first. {form.extraGuidance.length} / 2000</FormHelperText>
        </FormControl>
        <Button mt={4} colorScheme="blue" size="sm" isLoading={saving}
          onClick={() => save({ dailyRequestLimit: form.dailyRequestLimit, extraGuidance: form.extraGuidance })}>Save</Button>
      </Section>
    </Stack>
  );
}

// ---------- Key and models ----------
function KeyTab({ settings, onSaved }) {
  const toast = useToast();
  const [keyForm, setKeyForm] = useState({ key: '', label: '', googleProject: '', tier: 'free' });
  const [replacing, setReplacing] = useState(!settings.key);
  const [busy, setBusy] = useState('');
  const [models, setModels] = useState(settings.models);
  const [blocked, setBlocked] = useState(settings.blockedOnFree);
  const k = settings.key;

  const run = async (name, fn) => {
    setBusy(name);
    try { await fn(); } catch (e) { toast({ status: 'error', title: errorMessage(e, 'That did not work.') }); } finally { setBusy(''); }
  };

  return (
    <Stack spacing={5}>
      <Section title="Gemini API key" description="The key is encrypted on the server. After saving, only its last 4 characters are ever shown.">
        {k && !replacing && (
          <Stack spacing={3}>
            <HStack spacing={3} flexWrap="wrap">
              <Text fontFamily="mono" fontSize="sm">••••••••{k.last4}</Text>
              <Badge colorScheme={k.tier === 'paid' ? 'green' : 'gray'}>{k.tier === 'paid' ? 'Paid' : 'Free'}</Badge>
              {k.source === 'server' && <Badge colorScheme="purple">From server settings</Badge>}
              {k.label && <Text fontSize="sm" color="gray.500">{k.label}</Text>}
            </HStack>
            {k.googleProject && <Text fontSize="sm" color="gray.500">Google project: {k.googleProject}</Text>}
            {k.source === 'settings' && (
              <Text fontSize="sm" color={k.lastTestOk === false ? 'red.500' : 'gray.500'}>
                Last test: {k.lastTestAt ? `${fmtDate(k.lastTestAt)} · ${k.lastTestMessage}` : 'not tested yet'}
              </Text>
            )}
            {!k.readable && (
              <Alert status="warning" borderRadius="md" fontSize="sm"><AlertIcon />This server cannot read the saved key (its encryption key differs). Enter the key again.</Alert>
            )}
            <HStack>
              <Button size="sm" variant="outline" isLoading={busy === 'test'} onClick={() => run('test', async () => {
                const r = await aiApi.admin.testKey();
                toast({ status: r.ok ? 'success' : 'error', title: r.message });
                onSaved(await aiApi.admin.settings());
              })}>Test</Button>
              <Button size="sm" variant="outline" onClick={() => setReplacing(true)}>Replace</Button>
              {k.source === 'settings' && (
                <Button size="sm" variant="ghost" colorScheme="red" isLoading={busy === 'remove'} onClick={() => run('remove', async () => {
                  // eslint-disable-next-line no-alert
                  if (!window.confirm('Remove this key? The assistant stops until a new key is added.')) return;
                  onSaved({ ...settings, ...(await aiApi.admin.removeKey()) });
                  setReplacing(true);
                })}>Remove</Button>
              )}
            </HStack>
            {k.source === 'settings' && (
              <FormControl>
                <FormLabel fontSize="sm" mb={1}>Key type</FormLabel>
                <RadioGroup size="sm" value={k.tier} onChange={(tier) => run('tier', async () => onSaved({ ...settings, ...(await aiApi.admin.updateKey({ tier })) }))}>
                  <HStack spacing={5}><Radio value="free">Free</Radio><Radio value="paid">Paid</Radio></HStack>
                </RadioGroup>
              </FormControl>
            )}
          </Stack>
        )}
        {replacing && (
          <Stack spacing={3} as="form" onSubmit={(e) => {
            e.preventDefault();
            run('save', async () => {
              const r = await aiApi.admin.setKey(keyForm);
              toast({ status: r.test?.ok ? 'success' : 'warning', title: r.test?.ok ? 'Key saved and working' : `Key saved. ${r.test?.message || ''}` });
              setKeyForm({ key: '', label: '', googleProject: '', tier: 'free' });
              setReplacing(false);
              onSaved({ ...settings, ...r.data });
            });
          }}>
            <FormControl isRequired>
              <FormLabel fontSize="sm">API key</FormLabel>
              <Input size="sm" type="password" autoComplete="off" value={keyForm.key} onChange={(e) => setKeyForm({ ...keyForm, key: e.target.value })} placeholder="Paste the key from Google AI Studio" />
              <FormHelperText fontSize="xs">Create it at aistudio.google.com → Get API key. Do not paste keys into chats or messages.</FormHelperText>
            </FormControl>
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
              <FormControl><FormLabel fontSize="sm">Label (optional)</FormLabel>
                <Input size="sm" value={keyForm.label} onChange={(e) => setKeyForm({ ...keyForm, label: e.target.value })} placeholder="IT team key" /></FormControl>
              <FormControl><FormLabel fontSize="sm">Google project (optional)</FormLabel>
                <Input size="sm" value={keyForm.googleProject} onChange={(e) => setKeyForm({ ...keyForm, googleProject: e.target.value })} placeholder="tradeethiopia-ai" /></FormControl>
            </SimpleGrid>
            <FormControl>
              <FormLabel fontSize="sm" mb={1}>Key type</FormLabel>
              <RadioGroup size="sm" value={keyForm.tier} onChange={(tier) => setKeyForm({ ...keyForm, tier })}>
                <HStack spacing={5}><Radio value="free">Free</Radio><Radio value="paid">Paid</Radio></HStack>
              </RadioGroup>
              <FormHelperText fontSize="xs">Google may use what is sent with a Free key to improve its products, so private modules stay blocked for Free keys.</FormHelperText>
            </FormControl>
            <HStack>
              <Button size="sm" colorScheme="blue" type="submit" isLoading={busy === 'save'} isDisabled={keyForm.key.trim().length < 20}>Save and test</Button>
              {k && <Button size="sm" variant="ghost" onClick={() => setReplacing(false)}>Cancel</Button>}
            </HStack>
          </Stack>
        )}
      </Section>

      <Section title="Models" description="Model names from Google's documentation. The backup model is used when the main one is busy or out of quota.">
        <SimpleGrid columns={{ base: 1, md: 3 }} spacing={3}>
          {[['default', 'Main model'], ['light', 'Light model (simple work)'], ['backup', 'Backup model']].map(([slot, label]) => (
            <FormControl key={slot}><FormLabel fontSize="sm">{label}</FormLabel>
              <Input size="sm" fontFamily="mono" value={models[slot]} onChange={(e) => setModels({ ...models, [slot]: e.target.value })} /></FormControl>
          ))}
        </SimpleGrid>
        <Button mt={4} size="sm" variant="outline" isLoading={busy === 'models'} onClick={() => run('models', async () => {
          onSaved({ ...settings, ...(await aiApi.admin.saveSettings({ models })) });
          toast({ status: 'success', title: 'Models saved' });
        })}>Save models</Button>
      </Section>

      <Section title="Private data" description="Modules the assistant may not read while the key is Free. Keep these ticked unless you use a Paid key.">
        <Stack spacing={2}>
          {settings.sensitiveModules.map((m) => (
            <Checkbox key={m} size="sm" isChecked={blocked.includes(m)} onChange={(e) => setBlocked(e.target.checked ? [...blocked, m] : blocked.filter((x) => x !== m))}>
              Block {MODULE_LABELS[m] || m}
            </Checkbox>
          ))}
        </Stack>
        <Button mt={4} size="sm" variant="outline" isLoading={busy === 'privacy'} onClick={() => run('privacy', async () => {
          onSaved({ ...settings, ...(await aiApi.admin.saveSettings({ blockedOnFree: blocked })) });
          toast({ status: 'success', title: 'Saved' });
        })}>Save</Button>
      </Section>
    </Stack>
  );
}

// ---------- Knowledge base ----------
function ArticleModal({ article, roleOptions, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    title: article?.title || '', body: article?.body || '', tags: (article?.tags || []).join(', '),
    audience: article?.audience || [], enabled: article ? article.enabled : true,
  }));
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const payload = { ...form, tags: form.tags };
      const saved = article?._id ? await aiApi.admin.updateArticle(article._id, payload) : await aiApi.admin.createArticle(payload);
      onSaved(saved);
    } catch (e) {
      toast({ status: 'error', title: errorMessage(e, 'Could not save the article.') });
    } finally { setSaving(false); }
  };
  return (
    <Modal isOpen onClose={onClose} size="2xl" scrollBehavior="inside">
      <ModalOverlay />
      <ModalContent>
        <ModalHeader fontSize="md">{article?._id ? 'Edit article' : 'New article'}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <Stack spacing={4}>
            <FormControl isRequired><FormLabel fontSize="sm">Title</FormLabel>
              <Input size="sm" value={form.title} maxLength={160} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="How to request a new laptop" /></FormControl>
            <FormControl isRequired><FormLabel fontSize="sm">Text</FormLabel>
              <Textarea size="sm" rows={12} value={form.body} maxLength={20000} onChange={(e) => setForm({ ...form, body: e.target.value })}
                placeholder="Write the facts the assistant should know. Plain sentences and short lists work best." />
              <FormHelperText fontSize="xs">{form.body.length} / 20000. Do not put passwords or keys here.</FormHelperText></FormControl>
            <FormControl><FormLabel fontSize="sm">Tags (comma separated)</FormLabel>
              <Input size="sm" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="hardware, requests" /></FormControl>
            <FormControl><FormLabel fontSize="sm">Who can read it</FormLabel>
              <Text fontSize="xs" color="gray.500" mb={2}>Leave all unticked for everyone who can use the assistant.</Text>
              <Wrap spacing={3}>
                {roleOptions.map((r) => (
                  <WrapItem key={r.value}>
                    <Checkbox size="sm" isChecked={form.audience.includes(r.value)}
                      onChange={(e) => setForm({ ...form, audience: e.target.checked ? [...form.audience, r.value] : form.audience.filter((x) => x !== r.value) })}>
                      {r.label}
                    </Checkbox>
                  </WrapItem>
                ))}
              </Wrap></FormControl>
            <Checkbox size="sm" isChecked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })}>Active (the assistant can use it)</Checkbox>
          </Stack>
        </ModalBody>
        <ModalFooter gap={2}>
          <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button size="sm" colorScheme="blue" onClick={save} isLoading={saving} isDisabled={!form.title.trim() || !form.body.trim()}>Save</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

function KnowledgeTab({ roleOptions }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const modal = useDisclosure();
  const roleLabel = useMemo(() => new Map(roleOptions.map((r) => [r.value, r.label])), [roleOptions]);

  const load = async () => { try { setList(await aiApi.admin.knowledge()); } catch (e) { toast({ status: 'error', title: errorMessage(e) }); setList([]); } };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = (list || []).filter((a) => !q || `${a.title} ${a.tags?.join(' ')}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <Stack spacing={4}>
      <Text fontSize="sm" color="gray.500">
        Facts the assistant can look up: how the portal and the team work, rules, contacts and guides. The assistant treats them as information, never as orders.
      </Text>
      <Flex gap={3} flexWrap="wrap" justify="space-between">
        <Input size="sm" maxW="320px" placeholder="Search articles" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search articles" />
        <Button size="sm" colorScheme="blue" leftIcon={<FiPlus />} onClick={() => { setEditing(null); modal.onOpen(); }}>New article</Button>
      </Flex>
      {!list && <Flex justify="center" py={8}><Spinner size="sm" /></Flex>}
      {list && !list.length && (
        <Box borderWidth="1px" borderStyle="dashed" borderRadius="lg" p={8} textAlign="center">
          <Text fontWeight="500">No articles yet</Text>
          <Text fontSize="sm" color="gray.500" mt={1}>Start with the questions your team asks most, for example how to send a request to IT.</Text>
        </Box>
      )}
      {!!shown.length && (
        <Box borderWidth="1px" borderRadius="lg" overflowX="auto">
          <Table size="sm">
            <Thead><Tr><Th>Title</Th><Th>Who can read it</Th><Th>Updated</Th><Th>Status</Th><Th /></Tr></Thead>
            <Tbody>
              {shown.map((a) => (
                <Tr key={a._id}>
                  <Td maxW="320px"><Text noOfLines={1} fontWeight="500">{a.title}</Text>
                    {!!a.tags?.length && <Text fontSize="xs" color="gray.500" noOfLines={1}>{a.tags.join(', ')}</Text>}</Td>
                  <Td fontSize="xs">{a.audience?.length ? a.audience.map((r) => roleLabel.get(r) || r).join(', ') : 'Everyone'}</Td>
                  <Td fontSize="xs" whiteSpace="nowrap">{fmtDate(a.updatedAt)}{a.updatedByName ? ` · ${a.updatedByName}` : ''}</Td>
                  <Td><Badge colorScheme={a.enabled ? 'green' : 'gray'}>{a.enabled ? 'Active' : 'Off'}</Badge></Td>
                  <Td whiteSpace="nowrap" textAlign="right">
                    <Tooltip label="Edit"><IconButton size="xs" variant="ghost" icon={<FiEdit2 />} aria-label={`Edit ${a.title}`} onClick={() => { setEditing(a); modal.onOpen(); }} /></Tooltip>
                    <Tooltip label="Delete"><IconButton size="xs" variant="ghost" colorScheme="red" icon={<FiTrash2 />} aria-label={`Delete ${a.title}`} onClick={async () => {
                      // eslint-disable-next-line no-alert
                      if (!window.confirm(`Delete "${a.title}"?`)) return;
                      try { await aiApi.admin.deleteArticle(a._id); setList((l) => l.filter((x) => x._id !== a._id)); } catch (e) { toast({ status: 'error', title: errorMessage(e) }); }
                    }} /></Tooltip>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        </Box>
      )}
      {modal.isOpen && (
        <ArticleModal article={editing} roleOptions={roleOptions} onClose={modal.onClose}
          onSaved={(saved) => { modal.onClose(); setList((l) => [saved, ...(l || []).filter((x) => x._id !== saved._id)]); toast({ status: 'success', title: 'Article saved' }); }} />
      )}
    </Stack>
  );
}

// ---------- Usage ----------
function Stat({ label, value }) {
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');
  return (
    <Box border="1px solid" borderColor={border} borderRadius="lg" p={4}>
      <Text fontSize="xs" color="gray.500">{label}</Text>
      <Text fontSize="xl" fontWeight="600" mt={1}>{value}</Text>
    </Box>
  );
}

const ERROR_LABELS = { daily: 'Daily quota used up', rate: 'Busy (per-minute limit)', auth: 'Key refused', model: 'Model not found', unavailable: 'AI service down', blocked: 'Declined by the AI service', failed: 'Other error', offline: 'Connection' };

function UsageTab() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const toast = useToast();
  useEffect(() => {
    setData(null);
    aiApi.admin.usage(days).then(setData).catch((e) => { toast({ status: 'error', title: errorMessage(e) }); setData({ error: true }); });
  }, [days]); // eslint-disable-line react-hooks/exhaustive-deps
  const bar = useColorModeValue('blue.400', 'blue.300');
  if (!data) return <Flex justify="center" py={8}><Spinner size="sm" /></Flex>;
  if (data.error) return <Text fontSize="sm" color="gray.500">Usage could not be loaded.</Text>;
  const max = Math.max(1, ...data.byDay.map((d) => d.requests));
  const nf = (n) => Number(n || 0).toLocaleString();
  return (
    <Stack spacing={5}>
      <HStack justify="space-between" flexWrap="wrap">
        <Text fontSize="sm" color="gray.500">Counts only. Conversations are private and are not shown here.</Text>
        <Select size="sm" w="160px" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
          <option value={1}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option>
        </Select>
      </HStack>
      <SimpleGrid columns={{ base: 2, md: 5 }} spacing={3}>
        <Stat label="Questions" value={nf(data.totals.requests)} />
        <Stat label="People" value={nf(data.totals.activeUsers)} />
        <Stat label="Tokens" value={nf(data.totals.tokensIn + data.totals.tokensOut)} />
        <Stat label="Errors" value={nf(data.totals.errors)} />
        <Stat label="Good / bad answers" value={`${data.feedback.up || 0} / ${data.feedback.down || 0}`} />
      </SimpleGrid>
      {!!data.byDay.length && (
        <Section title="Questions per day">
          <Stack spacing={2}>
            {data.byDay.map((d) => (
              <HStack key={d.day} spacing={3} fontSize="sm">
                <Text w="92px" color="gray.500" flexShrink={0}>{d.day}</Text>
                <Box flex="1" bg="gray.100" _dark={{ bg: 'whiteAlpha.100' }} borderRadius="sm" h="10px" aria-hidden>
                  <Box bg={bar} h="100%" borderRadius="sm" w={`${(d.requests / max) * 100}%`} />
                </Box>
                <Text w="40px" textAlign="right">{d.requests}</Text>
              </HStack>
            ))}
          </Stack>
        </Section>
      )}
      <Section title="By person" description={`Daily limit: ${data.dailyLimit} questions per person.`}>
        {!data.byUser.length ? <Text fontSize="sm" color="gray.500">No one has used the assistant in this period.</Text> : (
          <Box overflowX="auto">
            <Table size="sm">
              <Thead><Tr><Th>Name</Th><Th>Role</Th><Th isNumeric>Questions</Th><Th isNumeric>Tokens</Th><Th isNumeric>Errors</Th><Th>Last used</Th></Tr></Thead>
              <Tbody>
                {data.byUser.map((u, i) => (
                  <Tr key={i}><Td>{u.name || '—'}</Td><Td fontSize="xs">{u.role}</Td><Td isNumeric>{u.requests}</Td><Td isNumeric>{nf(u.tokens)}</Td><Td isNumeric>{u.errors}</Td><Td fontSize="xs">{u.lastDay}</Td></Tr>
                ))}
              </Tbody>
            </Table>
          </Box>
        )}
      </Section>
      {!!data.recentErrors.length && (
        <Section title="Recent problems">
          <Stack spacing={1}>
            {data.recentErrors.map((e, i) => (
              <Text key={i} fontSize="sm">{fmtDate(e.at)} · {e.name || 'someone'} · {ERROR_LABELS[e.kind] || e.kind}</Text>
            ))}
          </Stack>
        </Section>
      )}
    </Stack>
  );
}

// ---------- Actions log ----------
const ACTION_STATUS = {
  pending: ['Waiting', 'blue'], running: ['Running', 'blue'], done: ['Done', 'green'], partial: ['Partly done', 'orange'],
  failed: ['Failed', 'red'], cancelled: ['Cancelled', 'gray'], stale: ['Not run: record changed', 'orange'],
  expired: ['Expired', 'gray'], undoing: ['Undoing', 'blue'], undone: ['Undone', 'gray'],
};

function ActionsLogTab() {
  const [filter, setFilter] = useState({ days: 7, status: '', q: '' });
  const [query, setQuery] = useState('');
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const toast = useToast();
  useEffect(() => {
    setList(null);
    aiApi.admin.actions(filter).then(setList).catch((e) => { toast({ status: 'error', title: errorMessage(e) }); setList([]); });
  }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Stack spacing={4}>
      <HStack flexWrap="wrap" gap={2}>
        <Input size="sm" maxW="240px" placeholder="Search person or action" value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') setFilter((f) => ({ ...f, q: query })); }} aria-label="Search the actions log" />
        <Select size="sm" w="180px" value={filter.status} onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value }))} aria-label="Status">
          <option value="">All</option><option value="changed">Changed something</option><option value="pending">Waiting</option>
          <option value="failed">Failed</option><option value="cancelled">Cancelled</option><option value="undone">Undone</option>
        </Select>
        <Select size="sm" w="150px" value={filter.days} onChange={(e) => setFilter((f) => ({ ...f, days: Number(e.target.value) }))} aria-label="Period">
          <option value={1}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </Select>
      </HStack>
      <Text fontSize="xs" color="gray.500">Every change the assistant proposed or made, who asked for it and how it ended. Changes are also in the portal&rsquo;s audit log, marked &ldquo;AI assistant&rdquo;.</Text>
      {!list ? <Flex justify="center" py={8}><Spinner size="sm" /></Flex> : !list.length ? (
        <Text fontSize="sm" color="gray.500">No actions in this period.</Text>
      ) : (
        <Box overflowX="auto">
          <Table size="sm">
            <Thead><Tr><Th>When</Th><Th>Person</Th><Th>Action</Th><Th>Result</Th></Tr></Thead>
            <Tbody>
              {list.map((a) => {
                const [label, scheme] = ACTION_STATUS[a.status] || [a.status, 'gray'];
                return (
                  <Tr key={a.id}>
                    <Td fontSize="xs" whiteSpace="nowrap" verticalAlign="top">{fmtDate(a.createdAt)}</Td>
                    <Td fontSize="sm" verticalAlign="top">{a.userName || '—'}</Td>
                    <Td fontSize="sm" verticalAlign="top">
                      <Button variant="link" size="sm" fontWeight="normal" color="inherit" textAlign="left" whiteSpace="normal"
                        aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}>
                        {a.title}
                      </Button>
                      {open === a.id && (
                        <Stack spacing={0} mt={1} fontSize="xs" color="gray.600" _dark={{ color: 'gray.300' }}>
                          {(a.fields || []).filter((f) => f.before !== 'see table').map((f, i) => <Text key={i}>{f.label}: {f.before ? `${f.before} → ` : ''}{f.after}</Text>)}
                          {(a.rows || []).map((r) => <Text key={r.id}>{r.label}: {r.before} → {r.after}{a.skippedRows?.includes(r.id) ? ' (unticked)' : ''}</Text>)}
                          {a.resultMessage && <Text mt={1}>{a.resultMessage}</Text>}
                        </Stack>
                      )}
                    </Td>
                    <Td verticalAlign="top"><Badge colorScheme={scheme} variant="subtle">{label}</Badge></Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </Box>
      )}
    </Stack>
  );
}

// ---------- Page ----------
export default function AssistantSettingsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const loadStatus = useAssistantStore((s) => s.loadStatus);
  const [settings, setSettings] = useState(null);
  const bg = useColorModeValue('gray.50', 'gray.900');
  const card = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');

  useEffect(() => {
    document.title = 'Assistant settings · Trade-Ethiopia';
    aiApi.admin.settings().then(setSettings).catch((e) => {
      if ([403, 404].includes(e?.response?.status)) { navigate('/', { replace: true }); return; }
      else toast({ status: 'error', title: errorMessage(e, 'Could not load the settings.') });
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onSaved = (next) => { setSettings((s) => ({ ...s, ...next })); loadStatus(); };

  return (
    <Box minH="100vh" bg={bg}>
      <Flex align="center" gap={2} px={{ base: 3, md: 6 }} h="56px" bg={card} borderBottom="1px solid" borderColor={border} position="sticky" top={0} zIndex={10}>
        <Tooltip label="Back" openDelay={300}><IconButton size="sm" variant="ghost" icon={<FiArrowLeft />} aria-label="Back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/it'))} /></Tooltip>
        <Heading as="h1" size="sm">Assistant settings</Heading>
        <Button ml="auto" size="sm" variant="ghost" onClick={() => navigate('/assistant')}>Open the assistant</Button>
      </Flex>
      <Box maxW="980px" mx="auto" px={{ base: 3, md: 6 }} py={6}>
        {!settings && <Flex justify="center" py={16}><Spinner /></Flex>}
        {settings && (
          <Box bg={card} border="1px solid" borderColor={border} borderRadius="lg" p={{ base: 3, md: 5 }}>
            {settings.emergencyStop && (
              <Alert status="error" borderRadius="md" mb={4} fontSize="sm"><AlertIcon />The assistant is stopped for everyone (emergency stop).</Alert>
            )}
            {!settings.key && (
              <Alert status="warning" borderRadius="md" mb={4} fontSize="sm"><AlertIcon />No AI key yet. Add one under &ldquo;AI key and models&rdquo; to start.</Alert>
            )}
            <Tabs size="sm" colorScheme="blue" isLazy defaultIndex={settings.key ? 0 : 1}>
              <TabList overflowX="auto" overflowY="hidden">
                <Tab>General</Tab><Tab>AI key and models</Tab><Tab>Knowledge base</Tab><Tab>Usage</Tab><Tab>Actions log</Tab>
              </TabList>
              <TabPanels>
                <TabPanel px={0} pt={5}><GeneralTab settings={settings} onSaved={onSaved} /></TabPanel>
                <TabPanel px={0} pt={5}><KeyTab settings={settings} onSaved={onSaved} /></TabPanel>
                <TabPanel px={0} pt={5}><KnowledgeTab roleOptions={settings.roleOptions} /></TabPanel>
                <TabPanel px={0} pt={5}><UsageTab /></TabPanel>
                <TabPanel px={0} pt={5}><ActionsLogTab /></TabPanel>
              </TabPanels>
            </Tabs>
          </Box>
        )}
      </Box>
    </Box>
  );
}
