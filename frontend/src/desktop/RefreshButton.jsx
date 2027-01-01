// A small refresh icon for the desktop app, which has no browser buttons. In a normal browser it shows nothing.
import { useEffect } from 'react';
import { Box, IconButton, Tooltip } from '@chakra-ui/react';
import { FiRotateCw } from 'react-icons/fi';
import { create } from 'zustand';
import { useAssistantStore } from '../assistant/assistantStore';
import { isDesktopApp } from './isDesktopApp';

const useRefresh = create(() => ({ inBars: 0, busy: false }));

const hasUnsavedText = () => useAssistantStore.getState().streaming
  || [...document.querySelectorAll('textarea, [contenteditable="true"]')]
    .some((el) => !el.readOnly && !el.disabled && el.offsetParent && String(el.value ?? el.textContent ?? '').trim());

const refresh = () => {
  if (hasUnsavedText() && !window.confirm('Refresh the page? Text you have not saved will be lost.')) return;
  useRefresh.setState({ busy: true });
  window.location.reload();
};

function Button(props) {
  const busy = useRefresh((s) => s.busy);
  return (
    <Tooltip label="Refresh">
      <IconButton size="sm" variant="ghost" borderRadius="lg" icon={<FiRotateCw />} aria-label="Refresh" isLoading={busy} onClick={refresh} {...props} />
    </Tooltip>
  );
}

/** For a dashboard's top bar. */
export default function RefreshButton(props) {
  const desktop = isDesktopApp();
  useEffect(() => {
    if (!desktop) return undefined;
    useRefresh.setState((s) => ({ inBars: s.inBars + 1 }));
    return () => useRefresh.setState((s) => ({ inBars: s.inBars - 1 }));
  }, [desktop]);
  return desktop ? <Button {...props} /> : null;
}

/** Pages without one in their top bar get the same icon at the top of the window. */
export function FloatingRefresh() {
  const inBars = useRefresh((s) => s.inBars);
  if (!isDesktopApp() || inBars > 0) return null;
  return (
    <Box position="fixed" top={2} left="50%" transform="translateX(-50%)" zIndex={1200}>
      <Button size="xs" variant="solid" borderRadius="full" bg="white" color="gray.600" boxShadow="md" opacity={0.75} _hover={{ opacity: 1 }} />
    </Box>
  );
}
