import React, { useRef, useState } from 'react';
import { Box, Button, HStack, IconButton, Input, Text, Tooltip, VStack, useColorModeValue } from '@chakra-ui/react';
import { FiArrowDown, FiArrowUp, FiCopy, FiPlus, FiX } from 'react-icons/fi';

const MAX_STEPS = 60;
const MAX_LEN = 300;

// Build a checklist step by step: add, edit, reorder, duplicate, remove.
// Pasting several lines into the "add" box adds them all at once.
export default function ChecklistBuilder({ steps = [], onChange }) {
  const [draft, setDraft] = useState('');
  const addRef = useRef(null);
  const rowBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const rowHover = useColorModeValue('gray.100', 'whiteAlpha.100');
  const muted = useColorModeValue('gray.500', 'gray.400');

  const update = (next) => onChange(next.slice(0, MAX_STEPS));
  const add = (text) => {
    const lines = String(text || '').split('\n').map((l) => l.replace(/^\s*(?:[-*•☐]|\d+[.)])\s*/, '').trim()).filter(Boolean);
    if (!lines.length) return;
    update([...steps, ...lines.map((l) => l.slice(0, MAX_LEN))]);
    setDraft('');
    addRef.current?.focus();
  };
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  };

  return (
    <VStack align="stretch" spacing={1.5}>
      {steps.map((step, i) => (
        <HStack key={i} spacing={1.5} bg={rowBg} borderRadius="8px" px={2} py={1} _hover={{ bg: rowHover }}>
          <Text fontSize="12px" color={muted} w="22px" textAlign="right" flexShrink={0}>{i + 1}.</Text>
          <Text fontSize="13px" color={muted} flexShrink={0}>☐</Text>
          <Input
            size="sm"
            variant="unstyled"
            value={step}
            maxLength={MAX_LEN}
            onChange={(e) => update(steps.map((s, k) => (k === i ? e.target.value : s)))}
            onBlur={() => { if (!step.trim()) update(steps.filter((_, k) => k !== i)); }}
          />
          <Tooltip label="Move up"><IconButton size="xs" variant="ghost" icon={<FiArrowUp />} aria-label="Move up" isDisabled={i === 0} onClick={() => move(i, -1)} /></Tooltip>
          <Tooltip label="Move down"><IconButton size="xs" variant="ghost" icon={<FiArrowDown />} aria-label="Move down" isDisabled={i === steps.length - 1} onClick={() => move(i, 1)} /></Tooltip>
          <Tooltip label="Duplicate"><IconButton size="xs" variant="ghost" icon={<FiCopy />} aria-label="Duplicate step" onClick={() => update([...steps.slice(0, i + 1), step, ...steps.slice(i + 1)])} /></Tooltip>
          <Tooltip label="Remove"><IconButton size="xs" variant="ghost" colorScheme="red" icon={<FiX />} aria-label="Remove step" onClick={() => update(steps.filter((_, k) => k !== i))} /></Tooltip>
        </HStack>
      ))}
      {!steps.length && <Text fontSize="12px" color={muted}>No steps yet. Add the first one below.</Text>}
      <Box>
        <HStack>
          <Input
            ref={addRef}
            size="sm"
            value={draft}
            maxLength={MAX_LEN * 20}
            placeholder={steps.length >= MAX_STEPS ? `Maximum ${MAX_STEPS} steps` : 'Add a step and press Enter (paste a list to add many)'}
            isDisabled={steps.length >= MAX_STEPS}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(draft); } }}
            onPaste={(e) => {
              const text = e.clipboardData.getData('text');
              if (text.includes('\n')) { e.preventDefault(); add(text); }
            }}
          />
          <Button size="sm" leftIcon={<FiPlus />} onClick={() => add(draft)} isDisabled={!draft.trim() || steps.length >= MAX_STEPS}>Add</Button>
        </HStack>
      </Box>
    </VStack>
  );
}
