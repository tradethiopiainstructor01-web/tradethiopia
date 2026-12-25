import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Code,
  Flex,
  Heading,
  HStack,
  Icon,
  Link,
  ListItem,
  OrderedList,
  Select,
  Spinner,
  Text,
  Textarea,
  UnorderedList,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FiEdit2, FiLock, FiRotateCcw, FiSave } from 'react-icons/fi';
import { useItApi } from './ProjectCodePanel';
import { timeAgo } from '../utils/itIssue';

const BRAND = '#2d6a4f';

const TEMPLATE = `# Project guidelines

## Getting started
1. Clone the repository
2. Copy \`.env.example\` to \`.env\` and ask the IT Manager for the values
3. \`npm install\` then \`npm run dev\`

## Branches and commits
- Branch from \`main\`: \`feature/KEY-12-short-title\`
- Put the issue key in every commit message, e.g. \`KEY-12 add login form\`
- Open a pull request; at least one review before merging

## Code standards
- Run the linter before pushing
- No secrets in the repository

## Deployment
- Describe how and where the project is deployed

## Contacts
- Project lead:
`;

// Tiny, safe markdown renderer (no HTML injection): headings, lists, code, bold, links.
const renderInline = (text, keyBase) => {
  const parts = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${keyBase}-${i += 1}`;
    if (tok.startsWith('`')) parts.push(<Code key={k} fontSize="0.9em">{tok.slice(1, -1)}</Code>);
    else if (tok.startsWith('**')) parts.push(<b key={k}>{tok.slice(2, -2)}</b>);
    else parts.push(<Link key={k} href={m[2]} isExternal color="blue.400">{tok.slice(1, tok.indexOf(']'))}</Link>);
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
};

export function MarkdownView({ content }) {
  const codeBg = useColorModeValue('gray.50', 'blackAlpha.400');
  const lines = String(content || '').split(/\r?\n/);
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      const buf = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) { buf.push(lines[i]); i += 1; }
      i += 1;
      out.push(<Box key={`c${i}`} as="pre" bg={codeBg} p={3} borderRadius="md" fontSize="12px" overflowX="auto" my={2}><code>{buf.join('\n')}</code></Box>);
      continue; // eslint-disable-line no-continue
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const size = ['lg', 'md', 'sm', 'xs'][h[1].length - 1];
      out.push(<Heading key={`h${i}`} size={size} mt={out.length ? 4 : 0} mb={2}>{renderInline(h[2], `h${i}`)}</Heading>);
      i += 1;
      continue; // eslint-disable-line no-continue
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        items.push(<ListItem key={`l${i}`}>{renderInline(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ''), `l${i}`)}</ListItem>);
        i += 1;
      }
      const L = ordered ? OrderedList : UnorderedList;
      out.push(<L key={`ul${i}`} spacing={1} fontSize="sm" mb={2} pl={1}>{items}</L>);
      continue; // eslint-disable-line no-continue
    }
    if (line.trim()) out.push(<Text key={`p${i}`} fontSize="sm" mb={2}>{renderInline(line, `p${i}`)}</Text>);
    i += 1;
  }
  return <Box>{out}</Box>;
}

export default function ProjectGuidelinesPanel({ project }) {
  const api = useItApi();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [viewVersion, setViewVersion] = useState('');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.500', 'gray.400');
  const lockBg = useColorModeValue('green.50', 'whiteAlpha.100');

  const load = useCallback(() => {
    api('get', `/${project._id}/guidelines`).then((r) => setData(r.data)).catch((e) => toast({ status: 'error', title: e?.response?.data?.message || e.message }));
  }, [api, project._id, toast]);
  useEffect(load, [load]);

  const save = async () => {
    setSaving(true);
    try {
      await api('put', `/${project._id}/guidelines`, { content: draft });
      toast({ status: 'success', title: 'Guidelines published', duration: 2000 });
      setEditing(false);
      load();
    } catch (e) {
      toast({ status: 'error', title: e?.response?.data?.message || e.message });
    } finally {
      setSaving(false);
    }
  };

  if (!data) return <Flex justify="center" py={6}><Spinner size="sm" /></Flex>;

  const old = viewVersion ? data.history.find((h) => String(h.version) === viewVersion) : null;
  const shown = old ? old.content : data.content;

  return (
    <Box>
      <Flex bg={lockBg} borderRadius="lg" px={3} py={2} mb={3} align="center" gap={2} flexWrap="wrap">
        <Icon as={FiLock} color={BRAND} />
        <Text fontSize="12px" flex="1">
          Official guidelines. {data.canEdit ? 'Only you (IT Manager) can edit them.' : 'Read-only: only the IT Manager can change them.'}
          {data.version > 0 && <> · v{data.version}, updated by {data.updatedByName} {timeAgo(data.updatedAt)}</>}
        </Text>
        {data.canEdit && !editing && (
          <Button size="xs" leftIcon={<FiEdit2 />} onClick={() => { setDraft(data.content || TEMPLATE); setEditing(true); setViewVersion(''); }}>
            {data.content ? 'Edit' : 'Write guidelines'}
          </Button>
        )}
      </Flex>

      {editing ? (
        <Box>
          <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} minH="380px" fontFamily="mono" fontSize="12px" />
          <Text fontSize="11px" color={muted} mt={1}>Markdown: # headings, - lists, 1. steps, `code`, **bold**, [text](https://link), ``` code blocks.</Text>
          <HStack mt={2} justify="flex-end">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" leftIcon={<FiSave />} bg={BRAND} color="white" _hover={{ bg: '#3a7d5c' }} isLoading={saving} onClick={save}>Publish</Button>
          </HStack>
        </Box>
      ) : (
        <>
          {data.canEdit && data.history.length > 0 && (
            <HStack mb={3}>
              <Select size="xs" w="240px" value={viewVersion} onChange={(e) => setViewVersion(e.target.value)}>
                <option value="">Current version (v{data.version})</option>
                {data.history.map((h) => <option key={h.version} value={h.version}>v{h.version}: {h.updatedByName}, {timeAgo(h.updatedAt)}</option>)}
              </Select>
              {old && (
                <Button size="xs" leftIcon={<FiRotateCcw />} onClick={() => { setDraft(old.content); setEditing(true); }}>Restore this version</Button>
              )}
              {old && <Badge colorScheme="orange">old version</Badge>}
            </HStack>
          )}
          <Box border="1px solid" borderColor={border} borderRadius="xl" p={4}>
            {shown ? <MarkdownView content={shown} /> : (
              <Text fontSize="sm" color={muted}>No guidelines yet.{data.canEdit ? ' Write the setup steps, branch rules and standards so anyone can pick up the project.' : ''}</Text>
            )}
          </Box>
        </>
      )}
    </Box>
  );
}
