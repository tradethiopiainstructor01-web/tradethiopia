// Keeps open tabs and the desktop app on the newest portal version.
//
// Every few minutes (and when the window comes back into focus) it reads the
// live index.html and compares its main script with the one running here. When
// a new version is out, it reloads at a safe moment, so nobody loses work:
//   - at once if the window is hidden (desktop app in the tray, background tab),
//   - on the next move to another page,
//   - or after two quiet minutes,
// never while someone is typing, has a pop-up open or the assistant is answering.
// A small note also offers "Refresh now".
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Box, Button, HStack, Text } from '@chakra-ui/react';
import { useAssistantStore } from '../assistant/assistantStore';
import { TRIED_KEY, applyUpdate, liveScript, runningScript, useUpdateStore } from '../updates/portalUpdate';

const CHECK_EVERY_MS = 5 * 60 * 1000;
const MIN_GAP_MS = 60 * 1000;
const IDLE_MS = 2 * 60 * 1000;

// Nothing the person is in the middle of would be lost by a reload.
const safeToReload = () => {
  if (useAssistantStore.getState().streaming) return false;
  const a = document.activeElement;
  if (a && (a.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName))) {
    if (String(a.value || a.textContent || '').trim()) return false;
  }
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return false;
  return true;
};

export default function UpdateWatcher() {
  const location = useLocation();
  // Shared with the About & updates page: a manual check found here counts too.
  const ready = useUpdateStore((s) => s.ready);
  const lastCheck = useRef(0);
  const lastActivity = useRef(Date.now());
  const firstPath = useRef(location.pathname);

  const reload = () => applyUpdate(useUpdateStore.getState().live);

  // Checks for a new version.
  useEffect(() => {
    if (!import.meta.env.PROD) return undefined;
    const current = runningScript();
    if (!current) return undefined;

    const check = async () => {
      if (Date.now() - lastCheck.current < MIN_GAP_MS || !navigator.onLine) return;
      lastCheck.current = Date.now();
      try {
        const live = await liveScript();
        // Already reloaded once for this version and still old: the site is mid-deploy. Wait.
        if (!live || live === current || sessionStorage.getItem(TRIED_KEY) === live) return;
        useUpdateStore.setState({ ready: true, live });
        if (document.hidden && safeToReload()) reload();
      } catch { /* offline or blocked: try later */ }
    };

    const onVisible = () => { if (!document.hidden) check(); else if (useUpdateStore.getState().ready && safeToReload()) reload(); };
    const timer = setInterval(check, CHECK_EVERY_MS);
    const first = setTimeout(check, 30 * 1000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      clearTimeout(first);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Moving to another page is a natural moment to pick up the new version.
  useEffect(() => {
    if (ready && location.pathname !== firstPath.current && safeToReload()) reload();
    firstPath.current = location.pathname;
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // After two quiet minutes, reload if it is safe.
  useEffect(() => {
    if (!ready) return undefined;
    const touch = () => { lastActivity.current = Date.now(); };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      if (Date.now() - lastActivity.current > IDLE_MS && safeToReload()) reload();
    }, 15 * 1000);
    return () => { clearInterval(timer); events.forEach((e) => window.removeEventListener(e, touch)); };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // The About & updates page shows its own button.
  if (!ready || location.pathname === '/updates') return null;
  return (
    <Box position="fixed" left={{ base: 3, md: 5 }} bottom={{ base: 3, md: 5 }} zIndex={1300} role="status"
      bg="white" _dark={{ bg: 'gray.800' }} border="1px solid" borderColor="gray.200" borderRadius="lg" boxShadow="md" px={3} py={2} maxW="320px">
      <HStack spacing={3}>
        <Text fontSize="sm">A new version of the portal is ready.</Text>
        <Button size="xs" colorScheme="blue" onClick={reload} flexShrink={0}>Refresh</Button>
      </HStack>
    </Box>
  );
}
