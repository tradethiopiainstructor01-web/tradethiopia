// The side panel: docked beside the page on desktop, full screen on phones.
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Flex, HStack, IconButton, Text, Tooltip, useBreakpointValue, useColorModeValue } from '@chakra-ui/react';
import { FiClock, FiMaximize2, FiPlus, FiSettings, FiX, FiArrowLeft } from 'react-icons/fi';
import { useAssistantStore, ASSISTANT_LIMITS } from './assistantStore';
import ChatView from './ChatView';
import HistoryList from './HistoryList';

export const PANEL_FONT = "'Inter', 'Noto Sans Ethiopic', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

export default function AssistantPanel({ inputRef }) {
  const width = useAssistantStore((s) => s.width);
  const setWidth = useAssistantStore((s) => s.setWidth);
  const view = useAssistantStore((s) => s.view);
  const setView = useAssistantStore((s) => s.setView);
  const setPanelOpen = useAssistantStore((s) => s.setPanelOpen);
  const newChat = useAssistantStore((s) => s.newChat);
  const title = useAssistantStore((s) => s.title);
  const isManager = useAssistantStore((s) => s.status?.isManager);
  const navigate = useNavigate();
  const isMobile = useBreakpointValue({ base: true, md: false });
  const rootRef = useRef(null);
  const bg = useColorModeValue('white', 'gray.900');
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');

  // Keep the panel scrollable and typeable while a portal pop-up is open:
  // pop-ups block scrolling outside themselves, so the events stop here.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const stop = (e) => e.stopPropagation();
    el.addEventListener('wheel', stop);
    el.addEventListener('touchmove', stop);
    return () => { el.removeEventListener('wheel', stop); el.removeEventListener('touchmove', stop); };
  }, []);

  useEffect(() => { setTimeout(() => inputRef?.current?.focus(), 50); }, [inputRef]);

  const startResize = (e) => {
    e.preventDefault();
    const move = (ev) => setWidth(window.innerWidth - ev.clientX);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.style.userSelect = ''; };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <Box ref={rootRef} data-no-focus-lock="true" data-assistant-panel="true"
      as="aside" role="complementary" aria-label="AI assistant"
      position="fixed" top={0} right={0} bottom={0} w={isMobile ? '100vw' : `${width}px`} zIndex={1500}
      bg={bg} borderLeft={isMobile ? 'none' : '1px solid'} borderColor={border} boxShadow={isMobile ? 'none' : '-4px 0 16px rgba(15,23,42,0.06)'}
      display="flex" flexDirection="column" fontFamily={PANEL_FONT}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); setPanelOpen(false); } }}>
      {!isMobile && (
        <Box position="absolute" left="-3px" top={0} bottom={0} w="6px" cursor="col-resize" onPointerDown={startResize}
          role="separator" aria-orientation="vertical" aria-label="Resize the assistant panel" tabIndex={0}
          aria-valuemin={ASSISTANT_LIMITS.MIN_W} aria-valuemax={ASSISTANT_LIMITS.MAX_W} aria-valuenow={width}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft') setWidth(width + 20); if (e.key === 'ArrowRight') setWidth(width - 20); }}
          _hover={{ bg: 'blue.200' }} _focusVisible={{ bg: 'blue.300', outline: 'none' }} />
      )}
      <Flex align="center" justify="space-between" px={3} h="52px" borderBottom="1px solid" borderColor={border} flexShrink={0}>
        <HStack spacing={2} minW={0}>
          {view === 'history' ? (
            <IconButton size="sm" variant="ghost" icon={<FiArrowLeft />} aria-label="Back to chat" onClick={() => setView('chat')} />
          ) : null}
          <Text fontWeight="600" fontSize="sm" noOfLines={1}>{view === 'history' ? 'Your chats' : (title || 'Assistant')}</Text>
        </HStack>
        <HStack spacing={0}>
          <Tooltip label="New chat" openDelay={300}><IconButton size="sm" variant="ghost" icon={<FiPlus />} aria-label="New chat" onClick={newChat} /></Tooltip>
          <Tooltip label="Your chats" openDelay={300}>
            <IconButton size="sm" variant="ghost" icon={<FiClock />} aria-label="Your chats" aria-pressed={view === 'history'} onClick={() => setView(view === 'history' ? 'chat' : 'history')} />
          </Tooltip>
          <Tooltip label="Open full page" openDelay={300}>
            <IconButton size="sm" variant="ghost" icon={<FiMaximize2 />} aria-label="Open full page" onClick={() => { setPanelOpen(false); navigate('/assistant'); }} />
          </Tooltip>
          {isManager && (
            <Tooltip label="Assistant settings" openDelay={300}>
              <IconButton size="sm" variant="ghost" icon={<FiSettings />} aria-label="Assistant settings" onClick={() => { setPanelOpen(false); navigate('/assistant/settings'); }} />
            </Tooltip>
          )}
          <Tooltip label="Close (Esc)" openDelay={300}><IconButton size="sm" variant="ghost" icon={<FiX />} aria-label="Close the assistant" onClick={() => setPanelOpen(false)} /></Tooltip>
        </HStack>
      </Flex>
      {view === 'history'
        ? <HistoryList onOpened={() => setView('chat')} />
        : <ChatView variant="panel" inputRef={inputRef} />}
    </Box>
  );
}
