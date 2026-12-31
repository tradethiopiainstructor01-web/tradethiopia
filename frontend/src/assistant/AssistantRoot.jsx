// Mounted once for the whole portal: the launcher button, the Alt+A shortcut,
// the side panel, and docking the page beside it.
import { lazy, Suspense, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Box, IconButton, Tooltip, useBreakpointValue } from '@chakra-ui/react';
import { HiOutlineSparkles } from 'react-icons/hi';
import { useUserStore } from '../store/user';
import { useAssistantStore } from './assistantStore';
// Loaded on first open, so pages do not pay for the panel until it is used.
const AssistantPanel = lazy(() => import('./AssistantPanel'));

const HIDDEN_ON = [/^\/$/, /^\/login/i, /^\/assistant/i, /^\/(secondpage|thirdpage|fourthpage|fifthpage|exam|infoform|waitingforapproval)/i];

export default function AssistantRoot() {
  const token = useUserStore((s) => s.currentUser?.token);
  const userId = useUserStore((s) => s.currentUser?._id);
  const status = useAssistantStore((s) => s.status);
  const loadStatus = useAssistantStore((s) => s.loadStatus);
  const panelOpen = useAssistantStore((s) => s.panelOpen);
  const togglePanel = useAssistantStore((s) => s.togglePanel);
  const setPanelOpen = useAssistantStore((s) => s.setPanelOpen);
  const width = useAssistantStore((s) => s.width);
  const restoreLastChat = useAssistantStore((s) => s.restoreLastChat);
  const setLastSelection = useAssistantStore((s) => s.setLastSelection);
  const newChat = useAssistantStore((s) => s.newChat);
  const location = useLocation();
  const isMobile = useBreakpointValue({ base: true, md: false });
  const inputRef = useRef(null);
  const lastUser = useRef(userId);

  const hiddenHere = HIDDEN_ON.some((rx) => rx.test(location.pathname));
  const canUse = Boolean(token) && Boolean(status) && (status.available || status.isManager);
  const show = canUse && !hiddenHere;

  // Who is signed in decides everything: reload on sign-in, forget on sign-out.
  useEffect(() => {
    if (lastUser.current !== userId) { newChat(); setPanelOpen(false); lastUser.current = userId; }
    if (token) loadStatus();
  }, [token, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Access can change at any time (the IT Manager opens or closes it): check again
  // every minute while the page is visible, and when the window comes back into focus.
  useEffect(() => {
    if (!token) return undefined;
    let last = Date.now();
    const recheck = () => {
      if (document.hidden || Date.now() - last < 20 * 1000) return;
      last = Date.now();
      loadStatus();
    };
    const timer = setInterval(recheck, 60 * 1000);
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => { clearInterval(timer); window.removeEventListener('focus', recheck); document.removeEventListener('visibilitychange', recheck); };
  }, [token, loadStatus]);

  // Alt+A opens and closes (Ctrl+K is the portal's search).
  useEffect(() => {
    if (!canUse) return undefined;
    const onKey = (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyA') {
        e.preventDefault();
        togglePanel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canUse, togglePanel]);

  // Re-open the last chat after a refresh.
  useEffect(() => { if (panelOpen && canUse) restoreLastChat(); }, [panelOpen, canUse, restoreLastChat]);

  // Highlighted text on the page (not in the panel) can be shared with the next question.
  useEffect(() => {
    if (!show) return undefined;
    const capture = (e) => {
      if (e.target?.closest?.('[data-assistant-panel]')) return;
      const text = String(window.getSelection?.()?.toString() || '').trim().slice(0, 2000);
      setLastSelection(text);
    };
    document.addEventListener('mouseup', capture);
    document.addEventListener('keyup', capture);
    return () => { document.removeEventListener('mouseup', capture); document.removeEventListener('keyup', capture); };
  }, [show, setLastSelection]);

  // Dock: the page narrows so the panel sits beside it, not on top of it.
  const docked = show && panelOpen && !isMobile;
  useEffect(() => {
    const root = document.documentElement;
    if (docked) {
      root.style.setProperty('--assistant-offset', `${width}px`);
      document.body.style.marginRight = `${width}px`;
    } else {
      root.style.removeProperty('--assistant-offset');
      document.body.style.marginRight = '';
    }
    return () => { root.style.removeProperty('--assistant-offset'); document.body.style.marginRight = ''; };
  }, [docked, width]);

  if (!show) return null;
  return (
    <>
      {panelOpen && <Suspense fallback={null}><AssistantPanel inputRef={inputRef} /></Suspense>}
      {!panelOpen && (
        <Box position="fixed" right={{ base: 4, md: 5 }} bottom={{ base: 4, md: 5 }} zIndex={1300}>
          <Tooltip label="Assistant (Alt+A)" placement="left" openDelay={300}>
            <IconButton icon={<HiOutlineSparkles size={22} />} aria-label="Open the AI assistant (Alt+A)" aria-keyshortcuts="Alt+A"
              onClick={() => setPanelOpen(true)} colorScheme="blue" isRound w="48px" h="48px" boxShadow="0 4px 14px rgba(37,99,235,0.35)" />
          </Tooltip>
        </Box>
      )}
    </>
  );
}
