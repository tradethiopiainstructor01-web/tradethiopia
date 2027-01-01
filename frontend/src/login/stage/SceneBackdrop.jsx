// A 3D scene behind the sign-in card, with a short line that says what it shows.
import { useEffect, useRef, useState } from 'react';
import { Box, HStack, Text } from '@chakra-ui/react';
import { startStage } from './stage';
import { canRun3D } from '../tower/hardware';

export default function SceneBackdrop({ make, captions, held, onFail, onShown }) {
  const box = useRef(null);
  const stage = useRef(null);
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(0);
  const latest = useRef({});
  latest.current = { onFail, onShown, held };

  useEffect(() => {
    let stopped = false;
    const fail = () => { if (!stopped) latest.current.onFail(); };
    if (!canRun3D()) { fail(); return undefined; }
    const canvas = document.createElement('canvas'); // a closed 3D view cannot be opened again on the same one
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    box.current.appendChild(canvas);
    startStage(canvas, make, { onReady: () => { if (!stopped) { setReady(true); latest.current.onShown(); } }, onTooSlow: fail, onStep: (n) => !stopped && setStep(n), isStopped: () => stopped, isHeld: () => Boolean(latest.current.held) })
      .then((s) => { if (stopped) s?.dispose(); else stage.current = s; })
      .catch((error) => { console.warn('The 3D login background could not start:', error?.message); fail(); });
    return () => { stopped = true; stage.current?.dispose(); stage.current = null; canvas.remove(); };
  }, [make]);
  useEffect(() => { if (!held) stage.current?.wake(); }, [held]);

  const words = captions[step] || captions[0];
  return (
    <>
      <Box ref={box} aria-hidden="true" position="fixed" inset={0} opacity={ready ? 1 : 0} transition="opacity 1.1s ease" />
      <Box display={{ base: 'none', lg: 'block' }} position="fixed" left="max(32px, calc(50vw - 588px))" bottom={8} maxW="440px" color="white" zIndex={1} pointerEvents="none" opacity={ready ? 1 : 0} transition="opacity 1.1s ease" textShadow="0 1px 8px rgba(3,10,24,0.7)">
        {captions.length > 1 && <HStack spacing={1.5} mb={2.5} aria-hidden="true">{captions.map((c, k) => <Box key={c.title} h="3px" w="34px" borderRadius="full" bg={k === step ? '#FFD27A' : 'whiteAlpha.500'} transition="background .5s" />)}</HStack>}
        <Text fontFamily="Georgia, serif" fontSize="18px" fontWeight="700">{words.title}</Text>
        <Text fontSize="14px">{words.text}</Text>
      </Box>
    </>
  );
}
