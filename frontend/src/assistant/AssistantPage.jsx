// Full-page view: chat history on the left, the conversation on the right.
import { useEffect, useRef } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Box, Drawer, DrawerBody, DrawerCloseButton, DrawerContent, DrawerHeader, DrawerOverlay, Flex, HStack, IconButton, Text,
  Tooltip, useBreakpointValue, useColorModeValue, useDisclosure,
} from '@chakra-ui/react';
import { FiArrowLeft, FiMenu, FiPlus, FiSettings } from 'react-icons/fi';
import { HiOutlineSparkles } from 'react-icons/hi';
import { useAssistantStore } from './assistantStore';
import ChatView from './ChatView';
import HistoryList from './HistoryList';
import { PANEL_FONT, ViewMenu } from './AssistantPanel';

export default function AssistantPage() {
  const navigate = useNavigate();
  const status = useAssistantStore((s) => s.status);
  const loadStatus = useAssistantStore((s) => s.loadStatus);
  const title = useAssistantStore((s) => s.title);
  const newChat = useAssistantStore((s) => s.newChat);
  const restoreLastChat = useAssistantStore((s) => s.restoreLastChat);
  const setPanelOpen = useAssistantStore((s) => s.setPanelOpen);
  const isMobile = useBreakpointValue({ base: true, lg: false });
  const drawer = useDisclosure();
  const inputRef = useRef(null);
  const bg = useColorModeValue('white', 'gray.900');
  const side = useColorModeValue('gray.50', 'gray.800');
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');

  useEffect(() => {
    setPanelOpen(false);
    if (!status) loadStatus();
    restoreLastChat();
    document.title = 'Assistant · Trade-Ethiopia';
    setTimeout(() => inputRef.current?.focus(), 100);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // People without access never see this page.
  if (status?.hidden || (status && !status.available && !status.isManager && status.blockKind === 'role')) return <Navigate to="/" replace />;

  const back = () => (window.history.length > 1 ? navigate(-1) : navigate('/'));

  return (
    <Flex h="100vh" bg={bg} fontFamily={PANEL_FONT}>
      {!isMobile && status?.available && (
        <Flex as="nav" aria-label="Your chats" direction="column" w="280px" flexShrink={0} bg={side} borderRight="1px solid" borderColor={border}>
          <HStack px={4} h="56px" borderBottom="1px solid" borderColor={border} spacing={2}>
            <Box as={HiOutlineSparkles} color="blue.500" fontSize="lg" aria-hidden />
            <Text fontWeight="600">Assistant</Text>
          </HStack>
          <HistoryList showNewButton />
        </Flex>
      )}
      <Flex as="main" direction="column" flex="1" minW={0}>
        <Flex align="center" justify="space-between" px={{ base: 2, md: 4 }} h="56px" borderBottom="1px solid" borderColor={border} flexShrink={0}>
          <HStack spacing={1} minW={0}>
            <Tooltip label="Back to the portal" openDelay={300}><IconButton size="sm" variant="ghost" icon={<FiArrowLeft />} aria-label="Back to the portal" onClick={back} /></Tooltip>
            {isMobile && status?.available && <IconButton size="sm" variant="ghost" icon={<FiMenu />} aria-label="Your chats" onClick={drawer.onOpen} />}
            <Text fontWeight="600" fontSize="sm" noOfLines={1}>{title || 'New chat'}</Text>
          </HStack>
          <HStack spacing={0}>
            <Tooltip label="New chat" openDelay={300}><IconButton size="sm" variant="ghost" icon={<FiPlus />} aria-label="New chat" onClick={() => { newChat(); inputRef.current?.focus(); }} /></Tooltip>
            {!isMobile && <ViewMenu onPage />}
            {status?.isManager && (
              <Tooltip label="Assistant settings" openDelay={300}><IconButton size="sm" variant="ghost" icon={<FiSettings />} aria-label="Assistant settings" onClick={() => navigate('/it?tab=ai-settings')} /></Tooltip>
            )}
          </HStack>
        </Flex>
        <ChatView variant="page" inputRef={inputRef} />
      </Flex>
      <Drawer isOpen={drawer.isOpen} onClose={drawer.onClose} placement="left" size="xs">
        <DrawerOverlay />
        <DrawerContent fontFamily={PANEL_FONT}>
          <DrawerCloseButton />
          <DrawerHeader fontSize="md">Your chats</DrawerHeader>
          <DrawerBody p={0} display="flex" flexDirection="column"><HistoryList showNewButton onOpened={drawer.onClose} /></DrawerBody>
        </DrawerContent>
      </Drawer>
    </Flex>
  );
}
