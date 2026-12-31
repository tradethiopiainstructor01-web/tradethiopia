// Mounted once for the whole portal: the launcher button, the Alt+A shortcut,
// and the assistant window in the view each person picked:
//   side  — docked beside the page (the page narrows; on smaller screens it floats over it)
//   card  — a chat card in the corner, like a messenger window
//   popup — a centred window for a quick question
//   page  — the full-page assistant (/assistant)
// Phones always get a full-screen sheet. Opening and closing are animated
// (and instant for people who ask their system to reduce motion).
import { lazy, Suspense, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Box, Flex, IconButton, Spinner, Tooltip, useBreakpointValue, useColorModeValue } from '@chakra-ui/react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { HiOutlineSparkles } from 'react-icons/hi';
import { useUserStore } from '../store/user';
import { useAssistantStore } from './assistantStore';
// Loaded on first open, so pages do not pay for the panel until it is used.
const AssistantPanel = lazy(() => import('./AssistantPanel'));

const HIDDEN_ON = [/^\/$/, /^\/login/i, /^\/assistant/i, /^\/(secondpage|thirdpage|fourthpage|fifthpage|exam|infoform|waitingforapproval)/i];
const EASE = [0.4, 0, 0.2, 1];

const MotionBox = motion(Box);

// Where the window sits and how it moves in and out, per layout.
const frameFor = (layout, { width, corner }) => {
  const side = corner === 'left' ? 'left' : 'right';
  switch (layout) {
    case 'mobile':
      return {
        style: { top: 0, left: 0, right: 0, bottom: 0 },
        motion: { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } },
      };
    case 'card':
      return {
        style: {
          bottom: '20px', [side]: '20px', width: 'min(420px, calc(100vw - 40px))', height: 'min(640px, calc(100vh - 40px))',
          borderRadius: '14px', transformOrigin: `bottom ${side}`,
        },
        motion: { initial: { opacity: 0, y: 24, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 24, scale: 0.96 } },
      };
    case 'popup':
      return {
        style: { top: '50%', left: '50%', width: 'min(760px, calc(100vw - 48px))', height: 'min(720px, calc(100vh - 64px))', borderRadius: '14px' },
        motion: {
          initial: { opacity: 0, scale: 0.96, x: '-50%', y: '-48%' },
          animate: { opacity: 1, scale: 1, x: '-50%', y: '-50%' },
          exit: { opacity: 0, scale: 0.96, x: '-50%', y: '-48%' },
        },
      };
    case 'overlay':
    case 'side':
    default:
      return {
        style: { top: 0, right: 0, bottom: 0, width: `${width}px` },
        motion: { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } },
      };
  }
};

function PanelFrame({ layout, width, corner, inputRef, onClose }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const bg = useColorModeValue('white', 'gray.900');
  const border = useColorModeValue('gray.200', 'whiteAlpha.200');
  const frame = frameFor(layout, { width, corner });
  const edge = layout === 'side' || layout === 'overlay';
  const floating = layout === 'card' || layout === 'popup';

  // Keep the panel scrollable and typeable while a portal pop-up is open:
  // pop-ups block scrolling outside themselves, so the events stop here.
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const stop = (e) => e.stopPropagation();
    el.addEventListener('wheel', stop);
    el.addEventListener('touchmove', stop);
    return () => { el.removeEventListener('wheel', stop); el.removeEventListener('touchmove', stop); };
  }, []);

  return (
    <MotionBox ref={ref} data-no-focus-lock="true" data-assistant-panel="true"
      as="aside" role={layout === 'popup' ? 'dialog' : 'complementary'} aria-label="AI assistant" aria-modal={layout === 'popup' ? true : undefined}
      position="fixed" zIndex={1500} bg={bg} display="flex" flexDirection="column" overflow="hidden"
      borderLeftWidth={edge ? '1px' : undefined} borderWidth={floating ? '1px' : undefined} borderColor={border}
      boxShadow={layout === 'side' ? '-4px 0 16px rgba(15,23,42,0.06)' : layout === 'mobile' ? 'none' : '0 18px 48px rgba(15,23,42,0.22)'}
      style={frame.style}
      initial={frame.motion.initial} animate={frame.motion.animate} exit={frame.motion.exit}
      transition={reduce ? { duration: 0 } : { duration: floating ? 0.22 : 0.28, ease: EASE }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onClose(); } }}>
      <Suspense fallback={<Flex flex="1" align="center" justify="center"><Spinner size="sm" color="blue.500" /></Flex>}>
        <AssistantPanel inputRef={inputRef} layout={layout} />
      </Suspense>
    </MotionBox>
  );
}

export default function AssistantRoot() {
  const token = useUserStore((s) => s.currentUser?.token);
  const userId = useUserStore((s) => s.currentUser?._id);
  const status = useAssistantStore((s) => s.status);
  const loadStatus = useAssistantStore((s) => s.loadStatus);
  const panelOpen = useAssistantStore((s) => s.panelOpen);
  const setPanelOpen = useAssistantStore((s) => s.setPanelOpen);
  const width = useAssistantStore((s) => s.width);
  const mode = useAssistantStore((s) => s.mode);
  const corner = useAssistantStore((s) => s.corner);
  const restoreLastChat = useAssistantStore((s) => s.restoreLastChat);
  const setLastSelection = useAssistantStore((s) => s.setLastSelection);
  const newChat = useAssistantStore((s) => s.newChat);
  const location = useLocation();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const isMobile = useBreakpointValue({ base: true, md: false });
  // Docking needs room: below this the side panel floats over the page instead.
  const roomToDock = useBreakpointValue({ base: false, lg: true });
  const inputRef = useRef(null);
  const lastUser = useRef(userId);

  const hiddenHere = HIDDEN_ON.some((rx) => rx.test(location.pathname));
  const canUse = Boolean(token) && Boolean(status) && (status.available || status.isManager);
  const show = canUse && !hiddenHere;

  // The layout actually used. Phones get a sheet; "page" opens /assistant, so a
  // window only appears for it if something opens the panel directly.
  let layout = mode;
  if (isMobile) layout = 'mobile';
  else if (mode === 'side' || mode === 'page') layout = roomToDock ? 'side' : 'overlay';

  const open = () => {
    if (mode === 'page' && !isMobile) { navigate('/assistant'); return; }
    setPanelOpen(true);
  };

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
    if (!show) return undefined;
    const onKey = (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyA') {
        e.preventDefault();
        if (useAssistantStore.getState().panelOpen) setPanelOpen(false);
        else open();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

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

  // Dock: the page narrows smoothly so the panel sits beside it, not on top of it.
  // Pages (the IT Workspace) read dockedWidth to fold their own sidebar when space runs short.
  const docked = show && panelOpen && layout === 'side';
  useEffect(() => {
    const root = document.documentElement;
    const { body } = document;
    body.style.transition = reduce ? '' : 'margin-right 0.28s cubic-bezier(0.4, 0, 0.2, 1)';
    if (docked) {
      root.style.setProperty('--assistant-offset', `${width}px`);
      body.style.marginRight = `${width}px`;
    } else {
      root.style.removeProperty('--assistant-offset');
      body.style.marginRight = '';
    }
    useAssistantStore.setState({ dockedWidth: docked ? width : 0 });
  }, [docked, width, reduce]);
  useEffect(() => () => {
    document.documentElement.style.removeProperty('--assistant-offset');
    document.body.style.marginRight = '';
    useAssistantStore.setState({ dockedWidth: 0 });
  }, []);

  if (!show) return null;
  const launcherSide = corner === 'left' ? 'left' : 'right';
  return (
    <>
      <AnimatePresence>
        {panelOpen && layout === 'popup' && (
          <MotionBox key="assistant-backdrop" position="fixed" inset={0} zIndex={1499} bg="blackAlpha.400"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }}
            onClick={() => setPanelOpen(false)} aria-hidden />
        )}
        {panelOpen && (
          <PanelFrame key={`assistant-${layout}`} layout={layout} width={width} corner={corner} inputRef={inputRef} onClose={() => setPanelOpen(false)} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {!panelOpen && (
          <MotionBox key="assistant-launcher" position="fixed" bottom={{ base: 4, md: 5 }} zIndex={1300}
            left={launcherSide === 'left' ? { base: 4, md: 5 } : undefined} right={launcherSide === 'right' ? { base: 4, md: 5 } : undefined}
            initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: reduce ? 0 : 0.18, ease: EASE }}>
            <Tooltip label="Assistant (Alt+A)" placement={launcherSide === 'left' ? 'right' : 'left'} openDelay={300}>
              <IconButton icon={<HiOutlineSparkles size={22} />} aria-label="Open the AI assistant (Alt+A)" aria-keyshortcuts="Alt+A"
                onClick={open} colorScheme="blue" isRound w="52px" h="52px" boxShadow="0 6px 18px rgba(37,99,235,0.35)"
                _hover={{ transform: reduce ? undefined : 'translateY(-2px)', boxShadow: '0 8px 22px rgba(37,99,235,0.42)' }}
                transition="transform 0.15s ease, box-shadow 0.15s ease" />
            </Tooltip>
          </MotionBox>
        )}
      </AnimatePresence>
    </>
  );
}
