// The assistant window's contents: header, then the chat or the person's own
// chat list. The frame (where it sits, how it moves) is in AssistantRoot.
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Button, Flex, HStack, IconButton, Menu, MenuButton, MenuDivider, MenuItemOption, MenuList, MenuOptionGroup, Text, Tooltip,
  useColorModeValue,
} from '@chakra-ui/react';
import { FiArrowLeft, FiLayout, FiMessageSquare, FiPlus, FiSettings, FiX } from 'react-icons/fi';
import { useAssistantStore, ASSISTANT_LIMITS } from './assistantStore';
import ChatView from './ChatView';
import HistoryList from './HistoryList';

export const PANEL_FONT = "'Inter', 'Noto Sans Ethiopic', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

const VIEW_OPTIONS = [
  { value: 'side', label: 'Side panel', hint: 'Beside the page' },
  { value: 'card', label: 'Chat card', hint: 'Small window in the corner' },
  { value: 'popup', label: 'Pop-up window', hint: 'Centred, for a quick question' },
  { value: 'page', label: 'Full page', hint: 'The whole screen' },
];

// The "View" menu: how the assistant appears, and where its button sits.
export function ViewMenu({ onPage = false }) {
  const mode = useAssistantStore((s) => s.mode);
  const setMode = useAssistantStore((s) => s.setMode);
  const corner = useAssistantStore((s) => s.corner);
  const setCorner = useAssistantStore((s) => s.setCorner);
  const setPanelOpen = useAssistantStore((s) => s.setPanelOpen);
  const navigate = useNavigate();
  const pick = (value) => {
    setMode(value);
    if (value === 'page' && !onPage) { setPanelOpen(false); navigate('/assistant'); }
    if (value !== 'page' && onPage) {
      // Leave the full page and continue the same chat in the chosen window.
      if (window.history.length > 1) navigate(-1); else navigate('/');
      setTimeout(() => setPanelOpen(true), 60);
    }
  };
  return (
    <Menu placement="bottom-end" isLazy>
      <Tooltip label="View" openDelay={300}>
        <MenuButton as={IconButton} size="sm" variant="ghost" icon={<FiLayout />} aria-label="Change how the assistant appears" />
      </Tooltip>
      <MenuList fontSize="sm" zIndex={1600} minW="230px">
        <MenuOptionGroup title="Show the assistant as" type="radio" value={mode} onChange={pick}>
          {VIEW_OPTIONS.map((o) => (
            <MenuItemOption key={o.value} value={o.value}>
              <Text>{o.label}</Text>
              <Text fontSize="xs" color="gray.500">{o.hint}</Text>
            </MenuItemOption>
          ))}
        </MenuOptionGroup>
        <MenuDivider />
        <MenuOptionGroup title="Assistant button" type="radio" value={corner} onChange={setCorner}>
          <MenuItemOption value="right">Bottom right</MenuItemOption>
          <MenuItemOption value="left">Bottom left</MenuItemOption>
        </MenuOptionGroup>
      </MenuList>
    </Menu>
  );
}

export default function AssistantPanel({ inputRef, layout = 'side' }) {
  const width = useAssistantStore((s) => s.width);
  const setWidth = useAssistantStore((s) => s.setWidth);
  const view = useAssistantStore((s) => s.view);
  const setView = useAssistantStore((s) => s.setView);
  const setPanelOpen = useAssistantStore((s) => s.setPanelOpen);
  const newChat = useAssistantStore((s) => s.newChat);
  const title = useAssistantStore((s) => s.title);
  const isManager = useAssistantStore((s) => s.status?.isManager);
  const navigate = useNavigate();
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');
  const headerBg = useColorModeValue('gray.50', 'whiteAlpha.50');
  const resizable = layout === 'side' || layout === 'overlay';
  const roomy = layout === 'popup' || (resizable && width >= 420);

  useEffect(() => { setTimeout(() => inputRef?.current?.focus(), 80); }, [inputRef]);

  const startResize = (e) => {
    e.preventDefault();
    const move = (ev) => setWidth(window.innerWidth - ev.clientX);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.style.userSelect = ''; };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const showChats = view === 'history';
  return (
    <Flex direction="column" h="100%" minH={0} fontFamily={PANEL_FONT} position="relative">
      {resizable && (
        <Box position="absolute" left={0} top={0} bottom={0} w="5px" cursor="col-resize" onPointerDown={startResize} zIndex={2}
          role="separator" aria-orientation="vertical" aria-label="Resize the assistant panel" tabIndex={0}
          aria-valuemin={ASSISTANT_LIMITS.MIN_W} aria-valuemax={ASSISTANT_LIMITS.MAX_W} aria-valuenow={width}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft') setWidth(width + 20); if (e.key === 'ArrowRight') setWidth(width - 20); }}
          _hover={{ bg: 'blue.200' }} _focusVisible={{ bg: 'blue.300', outline: 'none' }} />
      )}
      <Flex align="center" justify="space-between" px={2} h="52px" borderBottom="1px solid" borderColor={border} bg={headerBg} flexShrink={0} gap={1}>
        <HStack spacing={1} minW={0} pl={showChats ? 0 : 1}>
          {showChats && <IconButton size="sm" variant="ghost" icon={<FiArrowLeft />} aria-label="Back to the chat" onClick={() => setView('chat')} />}
          <Text fontWeight="600" fontSize="sm" noOfLines={1}>{showChats ? 'Your chats' : (title || 'Assistant')}</Text>
        </HStack>
        <HStack spacing={0} flexShrink={0}>
          {!showChats && (
            roomy ? (
              <Button size="sm" variant="ghost" leftIcon={<FiMessageSquare />} fontWeight="500" onClick={() => setView('history')}>Chats</Button>
            ) : (
              <Tooltip label="Your chats" openDelay={300}>
                <IconButton size="sm" variant="ghost" icon={<FiMessageSquare />} aria-label="Your chats" onClick={() => setView('history')} />
              </Tooltip>
            )
          )}
          <Tooltip label="New chat" openDelay={300}>
            <IconButton size="sm" variant="ghost" icon={<FiPlus />} aria-label="New chat" onClick={() => { newChat(); setTimeout(() => inputRef?.current?.focus(), 50); }} />
          </Tooltip>
          {layout !== 'mobile' && <ViewMenu />}
          {isManager && (
            <Tooltip label="Assistant settings" openDelay={300}>
              <IconButton size="sm" variant="ghost" icon={<FiSettings />} aria-label="Assistant settings"
                onClick={() => { if (layout !== 'side') setPanelOpen(false); navigate('/it?tab=ai-settings'); }} />
            </Tooltip>
          )}
          <Tooltip label="Close (Esc)" openDelay={300}>
            <IconButton size="sm" variant="ghost" icon={<FiX />} aria-label="Close the assistant" onClick={() => setPanelOpen(false)} />
          </Tooltip>
        </HStack>
      </Flex>
      {showChats
        ? <HistoryList showNewButton onOpened={() => setView('chat')} />
        : <ChatView variant={layout === 'popup' ? 'page' : 'panel'} inputRef={inputRef} />}
    </Flex>
  );
}
