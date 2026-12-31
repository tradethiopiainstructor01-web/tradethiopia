import { useEffect, useState } from 'react';
import {
  Box, Button, Flex, HStack, IconButton, Input, InputGroup, InputLeftElement, Menu, MenuButton, MenuItem, MenuList,
  Spinner, Text, useColorModeValue, useToast,
} from '@chakra-ui/react';
import { FiMoreHorizontal, FiSearch, FiPlus } from 'react-icons/fi';
import { BsPinAngleFill } from 'react-icons/bs';
import { useAssistantStore } from './assistantStore';

const when = (d) => {
  const date = new Date(d);
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  if (days < 1 && new Date().toDateString() === date.toDateString()) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (days < 7) return date.toLocaleDateString([], { weekday: 'short' });
  return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

function Row({ chat, active, onOpen }) {
  const renameChat = useAssistantStore((s) => s.renameChat);
  const pinChat = useAssistantStore((s) => s.pinChat);
  const deleteChat = useAssistantStore((s) => s.deleteChat);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(chat.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const toast = useToast();
  const hover = useColorModeValue('gray.50', 'whiteAlpha.100');
  const activeBg = useColorModeValue('blue.50', 'whiteAlpha.200');

  const saveTitle = async () => {
    setRenaming(false);
    const t = title.trim();
    if (!t || t === chat.title) { setTitle(chat.title); return; }
    try { await renameChat(chat._id, t); } catch { toast({ status: 'error', title: 'Could not rename the chat.' }); setTitle(chat.title); }
  };

  if (renaming) {
    return (
      <Box px={2} py={1}>
        <Input size="sm" value={title} autoFocus aria-label="Chat name" onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle}
          onKeyDown={(e) => { if (e.key === 'Enter') saveTitle(); if (e.key === 'Escape') { setTitle(chat.title); setRenaming(false); } }} />
      </Box>
    );
  }
  if (confirmDelete) {
    return (
      <Flex px={3} py={2} align="center" justify="space-between" gap={2} bg={hover} borderRadius="md">
        <Text fontSize="sm" noOfLines={1}>Delete this chat?</Text>
        <HStack spacing={1}>
          <Button size="xs" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button size="xs" colorScheme="red" onClick={async () => {
            try { await deleteChat(chat._id); } catch { toast({ status: 'error', title: 'Could not delete the chat.' }); setConfirmDelete(false); }
          }}>Delete</Button>
        </HStack>
      </Flex>
    );
  }
  return (
    <Flex role="group" align="center" borderRadius="md" bg={active ? activeBg : undefined} _hover={{ bg: active ? activeBg : hover }}>
      <Box as="button" type="button" flex="1" minW={0} textAlign="left" px={3} py={2} onClick={() => onOpen(chat._id)} aria-current={active ? 'true' : undefined}>
        <HStack spacing={1}>
          {chat.pinned && <Box as={BsPinAngleFill} fontSize="10px" color="gray.400" aria-label="Pinned" flexShrink={0} />}
          <Text fontSize="sm" noOfLines={1}>{chat.title}</Text>
        </HStack>
        <Text fontSize="xs" color="gray.400">{when(chat.lastMessageAt)}</Text>
      </Box>
      <Menu placement="bottom-end" isLazy>
        <MenuButton as={IconButton} size="xs" variant="ghost" icon={<FiMoreHorizontal />} aria-label={`Options for ${chat.title}`} mr={1}
          opacity={{ base: 1, md: 0 }} _groupHover={{ opacity: 1 }} _focus={{ opacity: 1 }} _expanded={{ opacity: 1 }} />
        <MenuList fontSize="sm" minW="140px" zIndex={1600}>
          <MenuItem onClick={() => setRenaming(true)}>Rename</MenuItem>
          <MenuItem onClick={() => pinChat(chat._id, !chat.pinned)}>{chat.pinned ? 'Unpin' : 'Pin'}</MenuItem>
          <MenuItem color="red.500" onClick={() => setConfirmDelete(true)}>Delete</MenuItem>
        </MenuList>
      </Menu>
    </Flex>
  );
}

export default function HistoryList({ onOpened, showNewButton = false }) {
  const history = useAssistantStore((s) => s.history);
  const loading = useAssistantStore((s) => s.historyLoading);
  const loaded = useAssistantStore((s) => s.historyLoaded);
  const loadHistory = useAssistantStore((s) => s.loadHistory);
  const openChat = useAssistantStore((s) => s.openChat);
  const newChat = useAssistantStore((s) => s.newChat);
  const currentId = useAssistantStore((s) => s.conversationId);
  const [q, setQ] = useState('');

  useEffect(() => {
    const t = setTimeout(() => loadHistory(q.trim()), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, loadHistory]);

  const open = async (id) => { await openChat(id); onOpened?.(); };
  const pinned = history.filter((c) => c.pinned);
  const recent = history.filter((c) => !c.pinned);

  return (
    <Flex direction="column" minH={0} flex="1">
      <Box px={3} pt={3} pb={2}>
        {showNewButton && (
          <Button w="100%" size="sm" leftIcon={<FiPlus />} variant="outline" mb={2} onClick={() => { newChat(); onOpened?.(); }}>New chat</Button>
        )}
        <InputGroup size="sm">
          <InputLeftElement pointerEvents="none"><FiSearch color="gray" /></InputLeftElement>
          <Input placeholder="Search your chats" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your chats" borderRadius="md" />
        </InputGroup>
      </Box>
      <Box flex="1" minH={0} overflowY="auto" px={2} pb={3}>
        {loading && !loaded && <Flex justify="center" py={6}><Spinner size="sm" /></Flex>}
        {loaded && !history.length && (
          <Text fontSize="sm" color="gray.500" textAlign="center" py={8} px={4}>
            {q ? 'No chats match your search.' : 'Your chats are saved here, so you can continue any of them later.'}
          </Text>
        )}
        {!!pinned.length && <Text fontSize="xs" fontWeight="600" color="gray.500" px={3} pt={2} pb={1}>Pinned</Text>}
        {pinned.map((c) => <Row key={c._id} chat={c} active={c._id === currentId} onOpen={open} />)}
        {!!pinned.length && !!recent.length && <Text fontSize="xs" fontWeight="600" color="gray.500" px={3} pt={3} pb={1}>Recent</Text>}
        {recent.map((c) => <Row key={c._id} chat={c} active={c._id === currentId} onOpen={open} />)}
      </Box>
    </Flex>
  );
}
