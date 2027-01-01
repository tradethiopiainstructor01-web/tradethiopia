// The 3D tower behind the login card, with the tour and the helicopter controls.
import { useEffect, useRef, useState } from 'react';
import { Box, Button, Flex, HStack, Icon, IconButton, Text } from '@chakra-ui/react';
import { FiArrowDown, FiArrowLeft, FiArrowRight, FiArrowUp, FiChevronsDown, FiChevronsUp, FiCoffee, FiLogIn, FiMap, FiRotateCcw } from 'react-icons/fi';
import { FaHelicopter } from 'react-icons/fa';
import { STOPS } from './stops';
import { STEPS } from './journeySteps';
import { canRun3D, startTower } from './engine';

const HOURS = { morning: 7.3, day: 11, evening: 17.75, night: 21 };
const KEYS = { ArrowUp: 'forward', KeyW: 'forward', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'up', KeyE: 'up', ShiftLeft: 'down', ShiftRight: 'down', KeyQ: 'down' };
const glass = { bg: 'rgba(7,20,42,0.78)', color: 'white', border: '1px solid rgba(255,255,255,0.18)' };
const bar = { ...glass, borderRadius: '16px', boxShadow: '0 18px 50px rgba(3,10,24,0.45)' };

const PadButton = ({ icon, label, name, press }) => (
  <IconButton aria-label={label} icon={<Icon as={icon} boxSize={5} />} h="52px" w="52px" borderRadius="14px" {...glass} _hover={{ bg: 'rgba(7,20,42,0.9)' }} _active={{ bg: '#D9A025', color: '#0B2545' }}
    sx={{ touchAction: 'none', userSelect: 'none' }} onContextMenu={(e) => e.preventDefault()}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press({ [name]: true }); }} onPointerUp={() => press({ [name]: false })} onPointerCancel={() => press({ [name]: false })} />
);

export default function TowerBackdrop({ phase, picked, hour, hiding, mode, setMode, wide, held, onFail, greeting, today }) {
  const canvasRef = useRef(null);
  const tower = useRef(null);
  const [ready, setReady] = useState(false);
  const [stop, setStop] = useState(0);
  const [rings, setRings] = useState(0);
  const [film, setFilm] = useState({ step: -1 });
  const wantedHour = picked ? HOURS[phase] : hour;
  const latest = useRef({});
  latest.current = { onFail, wantedHour, held, setMode };

  useEffect(() => {
    let stopped = false;
    const fail = () => { if (!stopped) latest.current.onFail(); };
    if (!canRun3D()) { fail(); return undefined; }
    // A fresh canvas each time: a closed 3D view cannot be opened again on the same one.
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none';
    canvasRef.current.appendChild(canvas);
    startTower(canvas, { hour: latest.current.wantedHour, onReady: () => !stopped && setReady(true), onTooSlow: fail, onRing: setRings, onStep: (s) => { if (stopped) return; if (s.failed) latest.current.setMode('login'); else setFilm(s); }, isStopped: () => stopped, isHeld: () => Boolean(latest.current.held) })
      .then((t) => { if (stopped) t?.dispose(); else tower.current = t; })
      .catch((error) => { console.warn('The 3D login background could not start:', error?.message); fail(); });
    return () => { stopped = true; tower.current?.dispose(); tower.current = null; canvas.remove(); };
  }, []);

  // The scene stands still while someone signs in, so the dashboard gets the whole computer.
  useEffect(() => { if (!held) tower.current?.wake(); }, [held]);
  useEffect(() => { tower.current?.setHour(wantedHour); }, [wantedHour, ready]);
  useEffect(() => { tower.current?.setSecret(hiding); }, [hiding, ready]);
  useEffect(() => { tower.current?.setGreeting(greeting); }, [greeting.am, greeting.en, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { tower.current?.setOnline(today.online); }, [today.online, ready]);
  useEffect(() => { tower.current?.setParty(today.celebration); }, [today.celebration, ready]);
  // The coffee journey is fetched quietly a little later, so it also opens without internet.
  useEffect(() => { if (!ready) return undefined; const t = setTimeout(() => { if (!latest.current.held) import('./journey').catch(() => {}); }, 9000); return () => clearTimeout(t); }, [ready]);
  useEffect(() => { tower.current?.setOffset(mode === 'login' && wide ? 0.045 : 0); }, [mode, wide, ready]);
  const placed = useRef('login');
  useEffect(() => {
    if (!tower.current || (placed.current === 'login' && mode === 'login')) return;
    placed.current = mode; tower.current.setMode(mode, stop);
  }, [mode, stop, ready]);

  useEffect(() => {
    if (mode === 'login') return undefined;
    const onKey = (e) => {
      const down = e.type === 'keydown';
      if (down && e.key === 'Escape') { setMode('login'); return; }
      if (mode === 'fly' && KEYS[e.code]) { e.preventDefault(); tower.current?.setKeys({ [KEYS[e.code]]: down }); }
      if (mode === 'visit' && down && !e.target.closest?.('button') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) setStop((s) => (s + (e.key === 'ArrowRight' ? 1 : STOPS.length - 1)) % STOPS.length);
    };
    const release = () => tower.current?.setKeys({ forward: false, back: false, left: false, right: false, up: false, down: false });
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('blur', release);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('blur', release); };
  }, [mode, setMode]);

  const press = (keys) => tower.current?.setKeys(keys);
  const place = STOPS[stop];

  return (
    <>
      <Box ref={canvasRef} aria-hidden="true" position="fixed" inset={0} opacity={ready ? 1 : 0} transition="opacity 1.1s ease" cursor="grab" sx={{ '& canvas': { touchAction: mode === 'login' ? 'pan-y' : 'none' } }} _active={{ cursor: 'grabbing' }} />
      {/* Keeps the greeting readable over the city */}
      <Box aria-hidden="true" position="fixed" inset={0} pointerEvents="none" transition="opacity .8s ease" opacity={mode === 'login' ? 1 : 0}
        bg={wide ? 'linear-gradient(90deg, rgba(5,16,36,0.72) 0%, rgba(5,16,36,0.42) 26%, transparent 50%)' : 'linear-gradient(180deg, rgba(5,16,36,0.72) 0%, rgba(5,16,36,0.2) 45%, rgba(5,16,36,0.35) 100%)'} />

      {mode === 'visit' && (
        <Flex position="fixed" left={0} right={0} bottom={{ base: 3, md: 6 }} justify="center" px={3} zIndex={3} pointerEvents="none">
          <Box {...bar} p={{ base: 3, md: 4 }} maxW="820px" w="full" pointerEvents="auto">
            <Flex align={{ base: 'stretch', md: 'center' }} direction={{ base: 'column', md: 'row' }} gap={3}>
              <Box flex={1} minW={0} aria-live="polite">
                <Text fontFamily="Georgia, serif" fontWeight="700" fontSize="20px">{place.name}</Text>
                <Text fontSize="14px" color="whiteAlpha.900">{place.text}</Text>
              </Box>
              <HStack spacing={2} flexShrink={0}>
                <Button size="sm" leftIcon={<FaHelicopter />} bg="#D9A025" color="#0B2545" _hover={{ bg: '#EDB73E' }} onClick={() => setMode('fly')}>Fly</Button>
                <Button size="sm" leftIcon={<FiCoffee />} bg="whiteAlpha.300" color="white" _hover={{ bg: 'whiteAlpha.500' }} onClick={() => setMode('journey')}>Coffee journey</Button>
                <Button size="sm" leftIcon={<FiLogIn />} bg="white" color="#0B2545" _hover={{ bg: '#E8EDF4' }} onClick={() => setMode('login')}>Back to sign in</Button>
              </HStack>
            </Flex>
            <HStack mt={3} spacing={1.5} overflowX="auto" pb={1} role="group" aria-label="Places to visit">
              {STOPS.map((s, k) => (
                <Button key={s.id} size="sm" flexShrink={0} aria-pressed={k === stop} onClick={() => setStop(k)} borderRadius="full" fontWeight="600"
                  bg={k === stop ? '#FFD27A' : 'whiteAlpha.200'} color={k === stop ? '#0B2545' : 'white'} _hover={{ bg: k === stop ? '#FFD27A' : 'whiteAlpha.400' }}>{s.name}</Button>
              ))}
            </HStack>
          </Box>
        </Flex>
      )}

      {mode === 'journey' && (
        <Flex position="fixed" left={0} right={0} bottom={{ base: 3, md: 6 }} justify="center" px={3} zIndex={3} pointerEvents="none">
          <Box {...bar} p={{ base: 3, md: 4 }} maxW="820px" w="full" pointerEvents="auto">
            <Flex align={{ base: 'stretch', md: 'center' }} direction={{ base: 'column', md: 'row' }} gap={3}>
              <Box flex={1} minW={0} minH="48px" aria-live="polite">
                <Text fontFamily="Georgia, serif" fontWeight="700" fontSize="20px">{STEPS[film.step]?.title || 'The coffee journey'}</Text>
                <Text fontSize="14px" color="whiteAlpha.900">{STEPS[film.step]?.text || 'Opening the farm…'}</Text>
              </Box>
              <HStack spacing={2} flexShrink={0}>
                {film.done && <Button size="sm" leftIcon={<FiRotateCcw />} bg="#D9A025" color="#0B2545" _hover={{ bg: '#EDB73E' }} onClick={() => tower.current?.replay()}>Watch again</Button>}
                <Button size="sm" leftIcon={<FiMap />} bg="whiteAlpha.300" color="white" _hover={{ bg: 'whiteAlpha.500' }} onClick={() => setMode('visit')}>Tour</Button>
                <Button size="sm" leftIcon={<FiLogIn />} bg="white" color="#0B2545" _hover={{ bg: '#E8EDF4' }} onClick={() => setMode('login')}>Back to sign in</Button>
              </HStack>
            </Flex>
            <HStack mt={3} spacing={{ base: 1, md: 2 }} role="group" aria-label="Parts of the journey">
              {STEPS.map((s, k) => (
                <Button key={s.id} flex={1} minW={0} h="30px" px={1} variant="unstyled" display="flex" flexDirection="column" alignItems="stretch" justifyContent="center" isDisabled={film.step < 0} aria-current={k === film.step ? 'step' : undefined} onClick={() => tower.current?.replay(k)}>
                  <Box h="4px" borderRadius="full" bg={k <= film.step ? '#FFD27A' : 'whiteAlpha.400'} transition="background .5s" />
                  <Text mt={1.5} fontSize="12px" fontWeight={k === film.step ? '700' : '500'} color={k === film.step ? '#FFD27A' : 'white'}>{s.name}</Text>
                </Button>
              ))}
            </HStack>
          </Box>
        </Flex>
      )}

      {mode === 'fly' && (
        <>
          <Flex position="fixed" top={{ base: 3, md: 6 }} left={0} right={0} justify="center" px={3} zIndex={3} pointerEvents="none">
            <Flex {...bar} px={4} py={3} gap={{ base: 2, md: 5 }} align="center" direction={{ base: 'column', md: 'row' }} pointerEvents="auto">
              <Box textAlign={{ base: 'center', md: 'left' }}>
                <Text aria-live="polite" fontWeight="700" fontSize="15px">{rings >= 8 ? 'All 8 trade routes are open. Well flown!' : `Fly through the gold rings to open trade routes: ${rings} of 8`}</Text>
                <Text display={{ base: 'none', md: 'block' }} fontSize="13px" color="whiteAlpha.900">Arrow keys or W A S D to fly, Space to go up, Shift to go down</Text>
              </Box>
              <HStack>
                <Button size="sm" leftIcon={<FiMap />} variant="ghost" color="white" _hover={{ bg: 'whiteAlpha.300' }} onClick={() => setMode('visit')}>Tour</Button>
                <Button size="sm" leftIcon={<FiLogIn />} bg="white" color="#0B2545" _hover={{ bg: '#E8EDF4' }} onClick={() => setMode('login')}>Back to sign in</Button>
              </HStack>
            </Flex>
          </Flex>
          <Flex display={{ base: 'flex', lg: 'none' }} position="fixed" bottom={5} left={4} right={4} justify="space-between" align="flex-end" zIndex={3} pointerEvents="none">
            <HStack pointerEvents="auto"><PadButton icon={FiArrowLeft} label="Turn left" name="left" press={press} /><PadButton icon={FiArrowRight} label="Turn right" name="right" press={press} /></HStack>
            <HStack pointerEvents="auto" align="flex-end">
              <Flex direction="column" gap={2}><PadButton icon={FiChevronsUp} label="Go up" name="up" press={press} /><PadButton icon={FiChevronsDown} label="Go down" name="down" press={press} /></Flex>
              <Flex direction="column" gap={2}><PadButton icon={FiArrowUp} label="Fly forward" name="forward" press={press} /><PadButton icon={FiArrowDown} label="Fly back" name="back" press={press} /></Flex>
            </HStack>
          </Flex>
        </>
      )}
    </>
  );
}
