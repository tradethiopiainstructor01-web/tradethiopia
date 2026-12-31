// A small, safe Markdown renderer for assistant answers. It builds React
// elements (no raw HTML), so text from the model can never inject markup.
// Supports: paragraphs, **bold**, *italic*, `code`, code blocks, lists,
// headings, tables and links (portal links open in the app; https in a new tab).
import { Fragment } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Code, Link, ListItem, OrderedList, Table, Tbody, Td, Text, Th, Thead, Tr, UnorderedList } from '@chakra-ui/react';

const safeHref = (href) => {
  const h = String(href || '').trim();
  if (h.startsWith('/') && !h.startsWith('//')) return { internal: true, href: h };
  if (/^https:\/\/[^\s]+$/i.test(h)) return { internal: false, href: h };
  return null;
};

// Inline: code, links, bold, italic.
const inline = (text, keyBase = 'i') => {
  const out = [];
  const rx = /(`[^`]+`)|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(\*([^*\s][^*]*)\*)|(_([^_\s][^_]*)_)/g;
  let last = 0;
  let m;
  let n = 0;
  while ((m = rx.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyBase}-${n += 1}`;
    if (m[1]) out.push(<Code key={key} fontSize="0.85em" px={1}>{m[1].slice(1, -1)}</Code>);
    else if (m[2]) {
      const link = safeHref(m[4]);
      if (!link) out.push(m[3]);
      else if (link.internal) out.push(<Link key={key} as={RouterLink} to={link.href} color="blue.600" _dark={{ color: 'blue.300' }} textDecoration="underline">{m[3]}</Link>);
      else out.push(<Link key={key} href={link.href} isExternal color="blue.600" _dark={{ color: 'blue.300' }} textDecoration="underline">{m[3]}</Link>);
    } else if (m[5]) out.push(<strong key={key}>{inline(m[6], key)}</strong>);
    else if (m[7]) out.push(<em key={key}>{m[8]}</em>);
    else if (m[9]) out.push(<em key={key}>{m[10]}</em>);
    last = rx.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
};

const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l);
const isTableRule = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

export default function Markdown({ text }) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    if (line.trim().startsWith('```')) {
      const body = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) { body.push(lines[i]); i += 1; }
      i += 1;
      blocks.push(<Box key={`b${i}`} as="pre" bg="gray.50" _dark={{ bg: 'whiteAlpha.100' }} borderRadius="md" p={3} fontSize="sm" overflowX="auto" whiteSpace="pre"><code>{body.join('\n')}</code></Box>);
      continue;
    }
    if (isTableRow(line) && i + 1 < lines.length && isTableRule(lines[i + 1])) {
      const head = cells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) { rows.push(cells(lines[i])); i += 1; }
      blocks.push(
        <Box key={`t${i}`} overflowX="auto" borderWidth="1px" borderRadius="md">
          <Table size="sm">
            <Thead><Tr>{head.map((h, k) => <Th key={k} textTransform="none" fontSize="xs">{inline(h, `th${k}`)}</Th>)}</Tr></Thead>
            <Tbody>{rows.map((r, ri) => <Tr key={ri}>{head.map((_, k) => <Td key={k} fontSize="sm">{inline(r[k] || '', `td${ri}${k}`)}</Td>)}</Tr>)}</Tbody>
          </Table>
        </Box>,
      );
      continue;
    }
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    if (heading) {
      blocks.push(<Text key={`h${i}`} fontWeight="600" mt={1}>{inline(heading[1], `h${i}`)}</Text>);
      i += 1;
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, ''));
        i += 1;
      }
      const L = ordered ? OrderedList : UnorderedList;
      blocks.push(<L key={`l${i}`} spacing={1} pl={1} ml={4}>{items.map((it, k) => <ListItem key={k}>{inline(it, `li${i}${k}`)}</ListItem>)}</L>);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !lines[i].trim().startsWith('```') && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i]) && !/^#{1,4}\s/.test(lines[i]) && !(isTableRow(lines[i]) && isTableRule(lines[i + 1] || ''))) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push(<Text key={`p${i}`}>{para.map((p, k) => <Fragment key={k}>{k > 0 && <br />}{inline(p, `p${i}${k}`)}</Fragment>)}</Text>);
  }
  return <Box display="flex" flexDirection="column" gap={2} lineHeight="1.6" fontSize="sm" wordBreak="break-word">{blocks}</Box>;
}
