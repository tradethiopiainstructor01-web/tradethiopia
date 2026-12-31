import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Button, CloseButton, Flex, HStack, IconButton, Progress, Spinner, Stack, Text, Textarea, Tooltip, useColorModeValue,
} from '@chakra-ui/react';
import { FiArrowUp, FiEye, FiEyeOff, FiMessageSquare, FiSquare } from 'react-icons/fi';
import { useAssistantStore } from './assistantStore';
import { usePageContext } from './pageContext';
import { suggestionsFor } from './suggestions';
import { useUserStore } from '../store/user';
import MessageItem from './MessageItem';

const BLOCK_TITLES = {
  setup: 'Not set up yet',
  off: 'Switched off',
  stopped: 'Paused',
  role: 'Not available for your role yet',
  account: 'Not available',
};

function Unavailable({ status }) {
  const navigate = useNavigate();
  return (
    <Box textAlign="center" px={6} py={10}>
      <Text fontWeight="600" mb={2}>{BLOCK_TITLES[status?.blockKind] || 'The assistant is unavailable'}</Text>
      <Text fontSize="sm" color="gray.500">{status?.reason || 'Please try again later. The rest of the portal works as usual.'}</Text>
      {status?.isManager && (
        <Button mt={4} size="sm" colorScheme="blue" onClick={() => navigate('/assistant/settings')}>Open assistant settings</Button>
      )}
    </Box>
  );
}

// The last few chats, so the person can pick up where they left off.
function RecentChats() {
  const history = useAssistantStore((s) => s.history);
  const loaded = useAssistantStore((s) => s.historyLoaded);
  const loadHistory = useAssistantStore((s) => s.loadHistory);
  const openChat = useAssistantStore((s) => s.openChat);
  const setView = useAssistantStore((s) => s.setView);
  const hover = useColorModeValue('gray.50', 'whiteAlpha.100');
  useEffect(() => { if (!loaded) loadHistory(''); }, [loaded, loadHistory]);
  const recent = history.slice(0, 3);
  if (!recent.length) return null;
  return (
    <Box>
      <Flex justify="space-between" align="center" mb={1}>
        <Text fontSize="xs" fontWeight="600" color="gray.500">Continue a chat</Text>
        {history.length > 3 && <Button size="xs" variant="link" fontWeight="500" onClick={() => setView('history')}>All chats</Button>}
      </Flex>
      <Stack spacing={0}>
        {recent.map((c) => (
          <HStack key={c._id} as="button" type="button" spacing={2} px={2} py="6px" borderRadius="md" textAlign="left" _hover={{ bg: hover }}
            onClick={() => openChat(c._id)}>
            <Box as={FiMessageSquare} color="gray.400" flexShrink={0} aria-hidden />
            <Text fontSize="sm" noOfLines={1}>{c.title}</Text>
          </HStack>
        ))}
      </Stack>
    </Box>
  );
}

function Welcome({ name, suggestions, onPick }) {
  return (
    <Stack spacing={4} px={1} py={6}>
      <Box>
        <Text fontSize="lg" fontWeight="600">{name ? `Hello, ${name}` : 'Hello'}</Text>
        <Text fontSize="sm" color="gray.500" mt={1}>
          Ask about your work, tasks, projects and requests. I can read, search and summarise, and prepare changes for you to confirm. I only see what you can see in the portal.
        </Text>
      </Box>
      <RecentChats />
      <Stack spacing={2}>
        {suggestions.map((s) => (
          <Button key={s} onClick={() => onPick(s)} variant="outline" size="sm" justifyContent="flex-start" fontWeight="400" whiteSpace="normal" textAlign="left" h="auto" py={2}>
            {s}
          </Button>
        ))}
      </Stack>
      <Text fontSize="xs" color="gray.400">
        Answers can be wrong. Check important details before acting on them. Your chats are saved so you can continue them later; the IT Manager can review assistant chats.
      </Text>
    </Stack>
  );
}

export default function ChatView({ variant = 'panel', inputRef }) {
  const status = useAssistantStore((s) => s.status);
  const messages = useAssistantStore((s) => s.messages);
  const streaming = useAssistantStore((s) => s.streaming);
  const statusLine = useAssistantStore((s) => s.statusLine);
  const loadingChat = useAssistantStore((s) => s.loadingChat);
  const send = useAssistantStore((s) => s.send);
  const stop = useAssistantStore((s) => s.stop);
  const setFeedback = useAssistantStore((s) => s.setFeedback);
  const setContextOff = useAssistantStore((s) => s.setContextOff);
  const setLastSelection = useAssistantStore((s) => s.setLastSelection);
  const allowance = useAssistantStore((s) => s.allowance || s.status?.allowance);
  const user = useUserStore((s) => s.currentUser);
  const page = usePageContext();
  const [draft, setDraft] = useState('');
  const listRef = useRef(null);
  const stickToBottom = useRef(true);
  const localInput = useRef(null);
  const input = inputRef || localInput;
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');
  const chipBg = useColorModeValue('gray.50', 'whiteAlpha.100');

  const contextFor = () => (page && !page.off && page.payload
    ? { label: page.isPrivate ? 'Private page (not shared)' : page.label, payload: page.payload }
    : null);

  const submit = (text) => {
    const t = (text ?? draft).trim();
    if (!t || streaming) return;
    send(t, { context: contextFor() });
    setDraft('');
    setLastSelection('');
    stickToBottom.current = true;
  };

  const lastUserIndex = messages.map((m) => m.role).lastIndexOf('user');
  const retry = () => {
    const u = messages[lastUserIndex];
    if (!u) return;
    if (u.serverId) send(u.text, { context: contextFor(), replaceFrom: u.serverId });
    else send(u.text, { context: contextFor() });
  };

  // Keep the newest text in view unless the person scrolled up to read.
  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, statusLine]);

  const onScroll = () => {
    const el = listRef.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  };

  if (status && !status.available) return <Unavailable status={status} />;
  if (!status) return <Flex flex="1" align="center" justify="center"><Spinner size="sm" /></Flex>;

  const firstName = String(user?.fullName || user?.username || '').split(' ')[0];
  const suggestions = suggestionsFor(user?.role, page);
  const nearLimit = allowance && allowance.warn;

  return (
    <Flex direction="column" flex="1" minH={0}>
      <Box ref={listRef} onScroll={onScroll} flex="1" minH={0} overflowY="auto" px={variant === 'page' ? { base: 4, md: 8 } : 4} py={3}
        role="log" aria-live="polite" aria-label="Conversation">
        <Stack spacing={5} maxW={variant === 'page' ? '780px' : undefined} mx="auto">
          {loadingChat && <Flex justify="center" py={8}><Spinner size="sm" /></Flex>}
          {!loadingChat && !messages.length && <Welcome name={firstName} suggestions={suggestions} onPick={submit} />}
          {messages.map((m, i) => (
            <MessageItem key={m.id} message={m} isLast={i === messages.length - 1} busy={streaming}
              canEdit={!streaming} onEdit={(text) => send(text, { context: contextFor(), replaceFrom: m.serverId })}
              onRetry={retry} onFeedback={(v) => setFeedback(m, v)} />
          ))}
          {statusLine && <Text fontSize="xs" color="gray.500">{statusLine}</Text>}
        </Stack>
      </Box>

      <Box borderTop="1px solid" borderColor={border} px={variant === 'page' ? { base: 4, md: 8 } : 3} pt={2} pb={3}>
        <Box maxW={variant === 'page' ? '780px' : undefined} mx="auto">
          {nearLimit && (
            <Box mb={2}>
              <Text fontSize="xs" color={allowance.left ? 'orange.600' : 'red.600'}>
                {allowance.left
                  ? `You have used ${allowance.used} of today's ${allowance.limit} questions.`
                  : `You have used all ${allowance.limit} questions for today. It resets at midnight, Addis Ababa time.`}
              </Text>
              <Progress value={(allowance.used / allowance.limit) * 100} size="xs" colorScheme={allowance.left ? 'orange' : 'red'} borderRadius="full" mt={1} aria-hidden />
            </Box>
          )}
          {page && (
            <HStack mb={2} spacing={2} flexWrap="wrap">
              {page.off ? (
                <Button size="xs" variant="ghost" leftIcon={<FiEyeOff />} fontWeight="400" color="gray.500" onClick={() => setContextOff(false)}>
                  Page not shared. Share it
                </Button>
              ) : (
                <HStack bg={chipBg} border="1px solid" borderColor={border} borderRadius="full" pl={2} pr={1} py="1px" spacing={1} maxW="100%">
                  <Box as={FiEye} fontSize="xs" color="gray.500" aria-hidden flexShrink={0} />
                  <Text fontSize="xs" color="gray.600" _dark={{ color: 'gray.300' }} noOfLines={1}>Viewing: {page.label}</Text>
                  <CloseButton size="sm" aria-label="Do not share this page" onClick={() => setContextOff(true)} />
                </HStack>
              )}
              {!page.off && page.payload?.selectedText && (
                <HStack bg={chipBg} border="1px solid" borderColor={border} borderRadius="full" pl={2} pr={1} py="1px" spacing={1}>
                  <Text fontSize="xs" color="gray.600" _dark={{ color: 'gray.300' }}>Highlighted text</Text>
                  <CloseButton size="sm" aria-label="Do not share the highlighted text" onClick={() => setLastSelection('')} />
                </HStack>
              )}
            </HStack>
          )}
          <Flex align="flex-end" gap={2} border="1px solid" borderColor={border} borderRadius="lg" px={2} py={1}
            _focusWithin={{ borderColor: 'blue.400', boxShadow: '0 0 0 1px var(--chakra-colors-blue-400)' }}>
            <Textarea ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask the assistant…"
              aria-label="Message the assistant" variant="unstyled" resize="none" rows={1} minH="36px" maxH="160px" py={2} fontSize="sm"
              onInput={(e) => { e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`; }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
            {streaming ? (
              <Tooltip label="Stop" openDelay={300}>
                <IconButton size="sm" icon={<FiSquare />} aria-label="Stop answering" onClick={stop} mb={1} />
              </Tooltip>
            ) : (
              <Tooltip label="Send (Enter)" openDelay={300}>
                <IconButton size="sm" colorScheme="blue" icon={<FiArrowUp />} aria-label="Send" onClick={() => submit()} isDisabled={!draft.trim()} mb={1} />
              </Tooltip>
            )}
          </Flex>
          <Text fontSize="10px" color="gray.400" mt={1}>Enter to send · Shift+Enter for a new line · Alt+A to open or close</Text>
        </Box>
      </Box>
    </Flex>
  );
}
