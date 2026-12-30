import React, { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Flex,
  HStack,
  Icon,
  Input,
  InputGroup,
  InputLeftElement,
  Kbd,
  Modal,
  ModalBody,
  ModalContent,
  ModalOverlay,
  Text,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiSearch } from 'react-icons/fi';
import { useITWorkspace } from '../ITWorkspaceContext';
import IssueTypeIcon from './IssueTypeIcon';
import { KANBAN_COLUMNS, getColumnForTask, getTaskTitle } from '../utils/itProject';
import { getIssueKey, idOf } from '../utils/itIssue';

const COLUMN_SCHEME = { todo: 'gray', in_progress: 'blue', review: 'purple', done: 'green' };

export default function IssueSearchModal({ isOpen, onClose }) {
  const { tasks = [], projects = [], openIssue } = useITWorkspace();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const activeBg = useColorModeValue('green.50', 'whiteAlpha.100');
  const muted = useColorModeValue('gray.500', 'gray.400');

  useEffect(() => { if (isOpen) { setQuery(''); setCursor(0); } }, [isOpen]);

  const projectName = useMemo(() => new Map(projects.map((p) => [idOf(p._id), p.name])), [projects]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? tasks.filter((t) => `${t.issueKey || ''} ${getTaskTitle(t)} ${(t.labels || []).join(' ')} ${(t.assignedTo || []).join(' ')}`.toLowerCase().includes(q))
      : [...tasks].sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    // Exact key match first.
    return list
      .sort((a, b) => (String(b.issueKey || '').toLowerCase() === q) - (String(a.issueKey || '').toLowerCase() === q))
      .slice(0, 12);
  }, [tasks, query]);

  const choose = (task) => {
    if (!task) return;
    onClose();
    openIssue(task._id);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl" motionPreset="slideInTop">
      <ModalOverlay bg="blackAlpha.500" backdropFilter="blur(2px)" />
      <ModalContent mt="12vh" borderRadius="xl" overflow="hidden">
        <ModalBody p={0}>
          <InputGroup size="lg">
            <InputLeftElement pointerEvents="none"><Icon as={FiSearch} color="gray.400" /></InputLeftElement>
            <Input
              autoFocus
              variant="unstyled"
              pl={12}
              py={4}
              placeholder="Search issues by key, title, label or person..."
              value={query}
              onChange={(e) => { setQuery(e.target.value); setCursor(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, results.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
                if (e.key === 'Enter') choose(results[cursor]);
              }}
            />
          </InputGroup>
          <Box borderTop="1px solid" borderColor="gray.200" _dark={{ borderColor: 'gray.700' }} maxH="50vh" overflowY="auto" py={1}>
            {!query && <Text fontSize="11px" fontWeight="700" color={muted} px={4} py={1} textTransform="uppercase">Recently updated</Text>}
            {results.length === 0 && <Text fontSize="sm" color={muted} px={4} py={4}>No issues match &quot;{query}&quot;.</Text>}
            {results.map((t, idx) => {
              const col = getColumnForTask(t);
              return (
                <Flex
                  key={t._id}
                  align="center"
                  gap={3}
                  px={4}
                  py={2.5}
                  cursor="pointer"
                  bg={idx === cursor ? activeBg : undefined}
                  onMouseEnter={() => setCursor(idx)}
                  onClick={() => choose(t)}
                >
                  <IssueTypeIcon task={t} size={16} withTooltip={false} />
                  <Box flex={1} minW={0}>
                    <Text fontSize="13px" fontWeight="600" noOfLines={1}>{getTaskTitle(t)}</Text>
                    <Text fontSize="11px" color={muted}>
                      {getIssueKey(t) || (t.taskKind === 'quick' ? 'Side task' : 'Task')}
                      {projectName.get(idOf(t.project)) ? ` · ${projectName.get(idOf(t.project))}` : ''}
                    </Text>
                  </Box>
                  <Badge colorScheme={COLUMN_SCHEME[col]} fontSize="10px">{KANBAN_COLUMNS.find((c) => c.key === col)?.label}</Badge>
                </Flex>
              );
            })}
          </Box>
          <HStack px={4} py={2} fontSize="11px" color={muted} borderTop="1px solid" borderColor="gray.200" _dark={{ borderColor: 'gray.700' }} spacing={3}>
            <HStack spacing={1}><Kbd>↑</Kbd><Kbd>↓</Kbd><Text>navigate</Text></HStack>
            <HStack spacing={1}><Kbd>Enter</Kbd><Text>open</Text></HStack>
            <HStack spacing={1}><Kbd>Esc</Kbd><Text>close</Text></HStack>
          </HStack>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
