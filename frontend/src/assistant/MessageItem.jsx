import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box, Button, Flex, HStack, IconButton, Spinner, Text, Textarea, Tooltip, useClipboard, useColorModeValue,
} from '@chakra-ui/react';
import { FiCheck, FiCopy, FiEdit2, FiLock, FiRotateCcw, FiThumbsDown, FiThumbsUp, FiX, FiAlertCircle, FiExternalLink } from 'react-icons/fi';
import Markdown from './Markdown';
import ActionCard from './ActionCard';

const STEP_ICON = {
  running: <Spinner size="xs" color="blue.500" />,
  done: <Box as={FiCheck} color="green.500" />,
  failed: <Box as={FiX} color="red.500" />,
  blocked: <Box as={FiLock} color="orange.500" />,
};

function Steps({ steps }) {
  const list = (steps || []).filter(Boolean);
  if (!list.length) return null;
  return (
    <Box as="ul" listStyleType="none" m={0} p={0} mb={2} aria-label="What the assistant did">
      {list.map((s, i) => (
        <HStack as="li" key={i} spacing={2} fontSize="xs" color="gray.500" py="2px" align="start">
          <Box pt="2px" flexShrink={0} aria-hidden>{STEP_ICON[s.status] || STEP_ICON.done}</Box>
          <Text>
            {s.label}
            {s.status === 'blocked' && ' — not allowed for your role'}
            {s.status === 'failed' && s.note ? ` — ${s.note}` : ''}
          </Text>
        </HStack>
      ))}
    </Box>
  );
}

function UserMessage({ message, canEdit, onEdit }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.text);
  const bubble = useColorModeValue('gray.100', 'whiteAlpha.200');
  if (editing) {
    return (
      <Box alignSelf="flex-end" w="90%">
        <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} size="sm" rows={3} autoFocus aria-label="Edit your message"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (draft.trim()) { setEditing(false); onEdit(draft); } }
            if (e.key === 'Escape') setEditing(false);
          }} />
        <HStack justify="flex-end" mt={2}>
          <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          <Button size="xs" colorScheme="blue" isDisabled={!draft.trim()} onClick={() => { setEditing(false); onEdit(draft); }}>Send</Button>
        </HStack>
      </Box>
    );
  }
  return (
    <Flex direction="column" align="flex-end" role="group" maxW="88%" alignSelf="flex-end">
      <Box bg={bubble} px={3} py={2} borderRadius="lg" fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word">{message.text}</Box>
      <HStack spacing={1} mt={1} minH="20px">
        {message.contextLabel && <Text fontSize="10px" color="gray.400">Viewing: {message.contextLabel}</Text>}
        {message.unsent && <Text fontSize="10px" color="red.500">Not sent</Text>}
        {canEdit && message.serverId && (
          <Tooltip label="Edit and resend" openDelay={400}>
            <IconButton size="xs" variant="ghost" icon={<FiEdit2 />} aria-label="Edit and resend"
              opacity={0} _groupHover={{ opacity: 1 }} _focus={{ opacity: 1 }} onClick={() => { setDraft(message.text); setEditing(true); }} />
          </Tooltip>
        )}
      </HStack>
    </Flex>
  );
}

function AssistantMessage({ message, isLast, busy, onRetry, onFeedback }) {
  const { onCopy, hasCopied } = useClipboard(message.text || '');
  const errorBg = useColorModeValue('red.50', 'rgba(254,178,178,0.08)');
  const streaming = message.status === 'streaming';
  const isError = message.status === 'error';
  return (
    <Box alignSelf="stretch">
      <Steps steps={message.steps} />
      {isError && !message.errorText ? (
        <Flex bg={errorBg} borderRadius="md" px={3} py={2} gap={2} align="start" role="alert">
          <Box as={FiAlertCircle} color="red.500" mt="3px" flexShrink={0} />
          <Text fontSize="sm">{message.text}</Text>
        </Flex>
      ) : (
        <>
          {message.text ? <Markdown text={message.text} /> : streaming && !message.steps?.length && (
            <HStack color="gray.500" fontSize="sm"><Spinner size="xs" /><Text>Thinking…</Text></HStack>
          )}
          {isError && message.errorText && (
            <Flex bg={errorBg} borderRadius="md" px={3} py={2} gap={2} mt={2} role="alert">
              <Box as={FiAlertCircle} color="red.500" mt="3px" flexShrink={0} />
              <Text fontSize="sm">{message.errorText}</Text>
            </Flex>
          )}
        </>
      )}
      {(message.actions || []).map((a) => <ActionCard key={a.id} action={a} />)}
      {message.status === 'stopped' && <Text fontSize="xs" color="gray.500" mt={1}>Stopped.</Text>}
      {!!message.links?.length && !streaming && (
        <HStack mt={2} spacing={2} flexWrap="wrap">
          {message.links.map((l) => (
            <Button key={l.href} as={RouterLink} to={l.href} size="xs" variant="outline" rightIcon={<FiExternalLink />}>Open {l.label}</Button>
          ))}
        </HStack>
      )}
      {!streaming && (
        <HStack spacing={0} mt={1} color="gray.500">
          {message.text && !(isError && !message.errorText) && (
            <Tooltip label={hasCopied ? 'Copied' : 'Copy'} openDelay={300}>
              <IconButton size="xs" variant="ghost" icon={hasCopied ? <FiCheck /> : <FiCopy />} aria-label="Copy answer" onClick={onCopy} />
            </Tooltip>
          )}
          {isLast && !busy && (
            <Tooltip label="Retry" openDelay={300}>
              <IconButton size="xs" variant="ghost" icon={<FiRotateCcw />} aria-label="Retry" onClick={onRetry} />
            </Tooltip>
          )}
          {message.serverId && !isError && message.status === 'complete' && (
            <>
              <Tooltip label="Good answer" openDelay={300}>
                <IconButton size="xs" variant="ghost" icon={<FiThumbsUp />} aria-label="Good answer" aria-pressed={message.feedback === 'up'}
                  color={message.feedback === 'up' ? 'blue.500' : undefined} onClick={() => onFeedback('up')} />
              </Tooltip>
              <Tooltip label="Bad answer" openDelay={300}>
                <IconButton size="xs" variant="ghost" icon={<FiThumbsDown />} aria-label="Bad answer" aria-pressed={message.feedback === 'down'}
                  color={message.feedback === 'down' ? 'blue.500' : undefined} onClick={() => onFeedback('down')} />
              </Tooltip>
            </>
          )}
        </HStack>
      )}
    </Box>
  );
}

export default function MessageItem(props) {
  return props.message.role === 'user' ? <UserMessage {...props} /> : <AssistantMessage {...props} />;
}
