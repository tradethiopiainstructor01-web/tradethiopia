import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  Avatar,
  Box,
  Button,
  Divider,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  Kbd,
  Menu,
  MenuButton,
  MenuGroup,
  MenuItem,
  MenuList,
  Portal,
  Spinner,
  Text,
  Tooltip,
} from '@chakra-ui/react';
import { FiChevronDown, FiColumns, FiLayers, FiStar, FiTrash2, FiUserPlus, FiX } from 'react-icons/fi';
import { keyframes } from '@emotion/react';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { KANBAN_COLUMNS, initialsFor } from '../utils/itProject';
import { sortSprints } from '../utils/itIssue';

import { useCanAssign } from '../utils/useCanAssign';
import { useITWorkspace } from '../ITWorkspaceContext';
const displayName = (user = {}) => user.fullName || user.name || user.username || user.email || '';
const STATUS_DOT = { todo: '#94a3b8', in_progress: '#3b82f6', review: '#8b5cf6', done: '#10b981' };

const slideUp = keyframes`
  from { opacity: 0; transform: translate(-50%, 24px) scale(0.98); }
  to { opacity: 1; transform: translate(-50%, 0) scale(1); }
`;

function ActionButton({ icon, label, ...rest }) {
  return (
    <MenuButton
      as={Button}
      size="sm"
      variant="ghost"
      color="whiteAlpha.900"
      fontWeight="600"
      leftIcon={<Icon as={icon} />}
      rightIcon={<Icon as={FiChevronDown} boxSize={3} opacity={0.7} />}
      borderRadius="lg"
      _hover={{ bg: 'whiteAlpha.200' }}
      _active={{ bg: 'whiteAlpha.300' }}
      {...rest}
    >
      <Text as="span" display={{ base: 'none', md: 'inline' }}>{label}</Text>
    </MenuButton>
  );
}

export default function BulkActionBar({ selectedIds, users = [], sprints = [], projectId, onClear, onDone }) {
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [result, setResult] = useState(null);
  const cancelRef = useRef();

  const canAssign = useCanAssign();
  const canDelete = Boolean(useITWorkspace().permissions?.canDeleteTasks);
  const teamOptions = useMemo(() => (
    users.filter(canAssign).map(displayName).filter(Boolean).sort()
  ), [users, canAssign]);
  const filteredPeople = teamOptions.filter((n) => n.toLowerCase().includes(peopleQuery.trim().toLowerCase()));
  const openSprints = sortSprints(sprints.filter((s) => s.status !== 'completed'));

  const count = selectedIds.length;

  // Esc clears the selection (unless a dialog is open).
  useEffect(() => {
    if (!count) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !confirmOpen) onClear?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, confirmOpen, onClear]);

  useEffect(() => {
    if (!result) return undefined;
    const t = setTimeout(() => setResult(null), 2600);
    return () => clearTimeout(t);
  }, [result]);

  const callBulk = async (action, payload, doneLabel) => {
    setBusy(true);
    try {
      const { data } = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/it/bulk`,
        { ids: selectedIds, action, payload },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const ok = data?.data?.succeeded?.length ?? count;
      const failed = data?.data?.failed?.length || 0;
      setResult({ tone: failed ? 'warn' : 'ok', text: failed ? `${ok} updated · ${failed} skipped` : `${doneLabel} · ${ok} issue${ok === 1 ? '' : 's'}` });
      onDone?.();
    } catch (err) {
      setResult({ tone: 'error', text: err?.response?.data?.message || 'Bulk action failed' });
    } finally {
      setBusy(false);
    }
  };

  if (count === 0 && !result) return null;

  if (count === 0 && result) {
    return (
      <Box position="fixed" bottom={6} left="50%" zIndex={30} animation={`${slideUp} 0.2s ease both`}>
        <HStack bg={result.tone === 'error' ? 'red.600' : 'gray.900'} color="white" px={4} py={2.5} borderRadius="full" boxShadow="2xl" spacing={2}>
          <Box boxSize="8px" borderRadius="full" bg={result.tone === 'ok' ? 'green.400' : result.tone === 'warn' ? 'orange.300' : 'white'} />
          <Text fontSize="sm" fontWeight="600">{result.text}</Text>
        </HStack>
      </Box>
    );
  }

  return (
    <>
      <Box position="fixed" bottom={6} left="50%" zIndex={30} animation={`${slideUp} 0.25s cubic-bezier(0.2, 0.8, 0.2, 1) both`} maxW="calc(100vw - 32px)">
        <Flex
          align="center"
          gap={1}
          bg="rgba(17, 24, 39, 0.92)"
          backdropFilter="blur(12px)"
          color="white"
          borderRadius="2xl"
          pl={2}
          pr={1.5}
          py={1.5}
          boxShadow="0 18px 40px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.08)"
        >
          {/* Count */}
          <HStack spacing={2.5} pr={2}>
            <Flex boxSize="30px" borderRadius="lg" bgGradient="linear(135deg, #2d6a4f, #40916c)" align="center" justify="center" fontWeight="800" fontSize="13px">
              {busy ? <Spinner size="xs" /> : count}
            </Flex>
            <Box lineHeight="1.1" display={{ base: 'none', sm: 'block' }}>
              <Text fontSize="13px" fontWeight="700">{count === 1 ? 'issue' : 'issues'} selected</Text>
              <Text fontSize="10px" color="whiteAlpha.600">Click issues to add or remove · <Kbd fontSize="9px" bg="whiteAlpha.200" color="white" borderColor="whiteAlpha.300">Esc</Kbd> clears</Text>
            </Box>
          </HStack>

          <Divider orientation="vertical" h="28px" borderColor="whiteAlpha.300" />

          {/* Status */}
          <Menu placement="top" isLazy>
            <ActionButton icon={FiColumns} label="Status" isDisabled={busy} />
            <Portal>
              <MenuList fontSize="sm" zIndex={40} minW="190px">
                <MenuGroup title="Move to">
                  {KANBAN_COLUMNS.map((col) => (
                    <MenuItem key={col.key} onClick={() => callBulk('workflowStatus', { workflowStatus: col.workflow }, `Moved to ${col.label}`)}>
                      <Box boxSize="9px" borderRadius="full" bg={STATUS_DOT[col.key]} mr={2.5} />
                      {col.label}
                    </MenuItem>
                  ))}
                </MenuGroup>
              </MenuList>
            </Portal>
          </Menu>

          {/* Assign */}
          <Menu placement="top" isLazy onClose={() => setPeopleQuery('')}>
            <ActionButton icon={FiUserPlus} label="Assign" isDisabled={busy} />
            <Portal>
              <MenuList fontSize="sm" zIndex={40} minW="230px" maxH="320px" overflowY="auto">
                <Box px={3} pb={2}>
                  <Input
                    size="sm"
                    placeholder="Search people..."
                    value={peopleQuery}
                    onChange={(e) => setPeopleQuery(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                    borderRadius="md"
                  />
                </Box>
                {filteredPeople.length === 0 && <Text px={3} py={2} fontSize="xs" color="gray.500">No active team members match.</Text>}
                {filteredPeople.map((name) => (
                  <MenuItem key={name} onClick={() => callBulk('reassign', { assignedTo: [name] }, `Assigned to ${name}`)}>
                    <Avatar size="xs" name={name} getInitials={() => initialsFor(name)} mr={2.5} bg="#2d6a4f" color="white" />
                    {name}
                  </MenuItem>
                ))}
              </MenuList>
            </Portal>
          </Menu>

          {/* Sprint */}
          {projectId && (
            <Menu placement="top" isLazy>
              <ActionButton icon={FiLayers} label="Sprint" isDisabled={busy} />
              <Portal>
                <MenuList fontSize="sm" zIndex={40} minW="220px" maxH="320px" overflowY="auto">
                  <MenuGroup title="Move to">
                    {openSprints.map((s) => (
                      <MenuItem key={s._id} onClick={() => callBulk('move', { project: projectId, sprint: s._id }, `Moved to ${s.name}`)}>
                        <Box boxSize="8px" borderRadius="full" bg={s.status === 'active' ? 'blue.400' : 'gray.400'} mr={2.5} />
                        <Text flex={1} noOfLines={1}>{s.name}</Text>
                        {s.starred && <Icon as={FiStar} fill="#fbbf24" color="#fbbf24" boxSize={3} ml={2} />}
                      </MenuItem>
                    ))}
                    <MenuItem onClick={() => callBulk('move', { project: projectId, sprint: null }, 'Moved to backlog')}>
                      <Box boxSize="8px" borderRadius="sm" bg="gray.300" mr={2.5} />
                      Backlog
                    </MenuItem>
                  </MenuGroup>
                </MenuList>
              </Portal>
            </Menu>
          )}

          <Divider orientation="vertical" h="28px" borderColor="whiteAlpha.300" mx={1} />

          {canDelete && (
          <Tooltip label="Delete selected" openDelay={300}>
            <IconButton
              aria-label="Delete selected"
              icon={<FiTrash2 />}
              size="sm"
              variant="ghost"
              color="red.300"
              borderRadius="lg"
              _hover={{ bg: 'rgba(239,68,68,0.18)', color: 'red.200' }}
              onClick={() => setConfirmOpen(true)}
              isDisabled={busy}
            />
          </Tooltip>
          )}
          <Tooltip label="Clear selection (Esc)" openDelay={300}>
            <IconButton
              aria-label="Clear selection"
              icon={<FiX />}
              size="sm"
              variant="ghost"
              color="whiteAlpha.700"
              borderRadius="lg"
              _hover={{ bg: 'whiteAlpha.200', color: 'white' }}
              onClick={onClear}
              isDisabled={busy}
            />
          </Tooltip>
        </Flex>
      </Box>

      <AlertDialog isOpen={confirmOpen} leastDestructiveRef={cancelRef} onClose={() => setConfirmOpen(false)} isCentered>
        <AlertDialogOverlay>
          <AlertDialogContent borderRadius="16px">
            <AlertDialogHeader>Delete {count} issue{count === 1 ? '' : 's'}?</AlertDialogHeader>
            <AlertDialogBody>
              This permanently deletes the selected issue{count === 1 ? '' : 's'}, including comments and work logs. This cannot be undone.
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={cancelRef} onClick={() => setConfirmOpen(false)}>Cancel</Button>
              <Button
                colorScheme="red"
                ml={3}
                isLoading={busy}
                onClick={async () => { setConfirmOpen(false); await callBulk('delete', {}, 'Deleted'); }}
              >
                Delete
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </>
  );
}
