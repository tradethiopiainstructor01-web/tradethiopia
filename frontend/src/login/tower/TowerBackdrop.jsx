// The 3D tower behind the login card, with the tour, the department floors and the helicopter.
import { useEffect, useRef, useState } from 'react';
import { Box, Button, Flex, HStack, Icon, IconButton, Text } from '@chakra-ui/react';
import { FiArrowDown, FiArrowLeft, FiArrowRight, FiArrowUp, FiChevronDown, FiChevronUp, FiChevronsDown, FiChevronsUp, FiLogIn, FiMap } from 'react-icons/fi';
import { FaHelicopter } from 'react-icons/fa';
import { STOPS } from './stops';
import { FLOORS } from './floors';
import { startTower } from './engine';
import { canRun3D } from './hardware';

const HOURS = { morning: 7.3, day: 11, evening: 17.75, night: 21 };
const KEYS = { ArrowUp: 'forward', KeyW: 'forward', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'up', KeyE: 'up', ShiftLeft: 'down', ShiftRight: 'down', KeyQ: 'down' };
const glass = { bg: 'rgba(7,20,42,0.78)', color: 'white', border: '1px solid rgba(255,255,255,0.18)' };
const bar = { ...glass, borderRadius: '16px', boxShadow: '0 18px 50px rgba(3,10,24,0.45)' };

const findPlace = (id) => STOPS.find((s) => s.id === id) || FLOORS.find((f) => f.id === id) || STOPS[0];
/** The next place of the same kind: another floor when inside a department, another stop when outside. */
const beside = (id, by) => { const list = FLOORS.some((f) => f.id === id) ? FLOORS : STOPS; return list[(list.findIndex((p) => p.id === id) + by + list.length) % list.length].id; };

const PadButton = ({ icon, label, name, press }) => (
  <IconButton aria-label={label} icon={<Icon as={icon} boxSize={5} />} h="52px" w="52px" borderRadius="14px" {...glass} _hover={{ bg: 'rgba(7,20,42,0.9)' }} _active={{ bg: '#D9A025', color: '#0B2545' }}
    sx={{ touchAction: 'none', userSelect: 'none' }} onContextMenu={(e) => e.preventDefault()}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press({ [name]: true }); }} onPointerUp={() => press({ [name]: false })} onPointerCancel={() => press({ [name]: false })} />
);

export default function TowerBackdrop({ phase, picked, hour, hiding, mode, setMode, wide, held, onFail, onShown, today }) {
  const canvasRef = useRef(null);
  const tower = useRef(null);
  const [ready, setReady] = useState(false);
  const [built, setBuilt] = useState(false); // made, but still hidden
  const [stop, setStop] = useState('arrive');
  const [pointed, setPointed] = useState(null); // the floor under the mouse
  const [rings, setRings] = useState(0);
  const wantedHour = picked ? HOURS[phase] : hour;
  const latest = useRef({});
  latest.current = { onFail, onShown, wantedHour, held };

  useEffect(() => {
    let stopped = false;
    const fail = () => { if (!stopped) latest.current.onFail(); };
    if (!canRun3D()) { fail(); return undefined; }
    // A fresh canvas each time: a closed 3D view cannot be opened again on the same one.
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none';
    canvasRef.current.appendChild(canvas);
    startTower(canvas, { hour: latest.current.wantedHour, onReady: () => { if (!stopped) { setReady(true); latest.current.onShown(); } }, onTooSlow: fail, onRing: setRings, onFloor: setPointed, onPick: (id) => !stopped && setStop(id || 'arrive'), isStopped: () => stopped, isHeld: () => Boolean(latest.current.held) })
      .then((t) => { if (stopped) t?.dispose(); else { tower.current = t; setBuilt(true); } })
      .catch((error) => { console.warn('The 3D login background could not start:', error?.message); fail(); });
    return () => { stopped = true; tower.current?.dispose(); tower.current = null; canvas.remove(); };
  }, []);

  // The scene stands still while someone signs in, so the dashboard gets the whole computer.
  useEffect(() => { if (!held) tower.current?.wake(); }, [held]);
  useEffect(() => { tower.current?.setHour(wantedHour); }, [wantedHour, built]);
  useEffect(() => { tower.current?.setSecret(hiding); }, [hiding, built]);
  useEffect(() => { tower.current?.setOnline(today.online); }, [today.online, built]);
  useEffect(() => { tower.current?.setParty(today.celebration); }, [today.celebration, built]);
  // The department rooms are fetched quietly a little later, so they also open without internet.
  useEffect(() => { if (!ready) return undefined; const t = setTimeout(() => { if (!latest.current.held) import('./rooms').catch(() => {}); }, 9000); return () => clearTimeout(t); }, [ready]);
  const placed = useRef('login');
  useEffect(() => {
    if (!tower.current || (placed.current === 'login' && mode === 'login')) return;
    placed.current = mode; tower.current.setMode(mode, findPlace(stop));
  }, [mode, stop, built]);

  useEffect(() => {
    if (mode === 'login') return undefined;
    const onKey = (e) => {
      const down = e.type === 'keydown';
      if (down && e.key === 'Escape') { setMode('login'); return; }
      if (mode === 'fly' && KEYS[e.code]) { e.preventDefault(); tower.current?.setKeys({ [KEYS[e.code]]: down }); }
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (mode === 'visit' && down && by && !e.target.closest?.('button')) { e.preventDefault(); setStop((s) => beside(s, by)); }
    };
    const release = () => tower.current?.setKeys({ forward: false, back: false, left: false, right: false, up: false, down: false });
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('blur', release);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('blur', release); };
  }, [mode, setMode]);

  const press = (keys) => tower.current?.setKeys(keys);
  const place = findPlace(stop); const floorButtons = FLOORS.map((f) => {
    const here = f.id === stop;
    return (
      <Button key={f.id} size="sm" h={{ base: '36px', lg: '30px' }} flexShrink={0} w={{ lg: 'full' }} px={{ base: 3, lg: 2 }} justifyContent="flex-start" aria-pressed={here} onClick={() => setStop(f.id)} borderRadius={{ base: 'full', lg: '8px' }} fontWeight="600"
        bg={here ? '#FFD27A' : { base: 'whiteAlpha.200', lg: 'transparent' }} color={here ? '#0B2545' : 'white'} _hover={{ bg: here ? '#FFD27A' : 'whiteAlpha.300' }}>
        <Box as="span" w={{ lg: '26px' }} mr={2} textAlign="right" color={here ? '#0B2545' : '#FFD27A'} sx={{ fontVariantNumeric: 'tabular-nums' }}>{f.no}</Box>{f.name}
      </Button>
    );
  });

  return (
    <>
      <Box ref={canvasRef} aria-hidden="true" position="fixed" inset={0} opacity={ready ? 1 : 0} transition="opacity 1.1s ease" cursor="grab" sx={{ '& canvas': { touchAction: mode === 'login' ? 'pan-y' : 'none' } }} _active={{ cursor: 'grabbing' }} />

      {mode === 'visit' && (
        <Flex position="fixed" left={0} right={0} bottom={{ base: 3, md: 6 }} justify="center" px={3} zIndex={3} pointerEvents="none">
          <Box {...bar} p={{ base: 3, md: 4 }} maxW="820px" w="full" pointerEvents="auto">
            <Flex align={{ base: 'stretch', md: 'center' }} direction={{ base: 'column', md: 'row' }} gap={3}>
              <Box flex={1} minW={0} aria-live="polite">
                <Text fontFamily="Georgia, serif" fontWeight="700" fontSize="20px">{place.name}{place.room && <Box as="span" ml={2} fontSize="14px" color="#FFD27A">Floor {place.no}</Box>}</Text>
                <Text fontSize="14px" color="whiteAlpha.900">{place.text}</Text>
              </Box>
              <HStack spacing={2} flexShrink={0}>
                {place.room && <IconButton size="sm" aria-label="Floor above" icon={<FiChevronUp />} bg="whiteAlpha.300" color="white" _hover={{ bg: 'whiteAlpha.500' }} isDisabled={place === FLOORS[0]} onClick={() => setStop(beside(stop, -1))} />}
                {place.room && <IconButton size="sm" aria-label="Floor below" icon={<FiChevronDown />} bg="whiteAlpha.300" color="white" _hover={{ bg: 'whiteAlpha.500' }} isDisabled={place === FLOORS[FLOORS.length - 1]} onClick={() => setStop(beside(stop, 1))} />}
                <Button size="sm" leftIcon={<FaHelicopter />} bg="#D9A025" color="#0B2545" _hover={{ bg: '#EDB73E' }} onClick={() => setMode('fly')}>Fly</Button>
                <Button size="sm" leftIcon={<FiLogIn />} bg="white" color="#0B2545" _hover={{ bg: '#E8EDF4' }} onClick={() => setMode('login')}>Back to sign in</Button>
              </HStack>
            </Flex>
            <HStack mt={3} spacing={1.5} overflowX="auto" pb={1} role="group" aria-label="Places to visit">
              {STOPS.map((s) => (
                <Button key={s.id} size="sm" flexShrink={0} aria-pressed={s.id === stop} onClick={() => setStop(s.id)} borderRadius="full" fontWeight="600"
                  bg={s.id === stop ? '#FFD27A' : 'whiteAlpha.200'} color={s.id === stop ? '#0B2545' : 'white'} _hover={{ bg: s.id === stop ? '#FFD27A' : 'whiteAlpha.400' }}>{s.name}</Button>
              ))}
            </HStack>
            {!wide && <HStack mt={1.5} spacing={1.5} overflowX="auto" pb={1} role="group" aria-label="Departments, by floor">{floorButtons}</HStack>}
          </Box>
        </Flex>
      )}
      {/* The lift: every department, highest floor first */}
      {mode === 'visit' && wide && (
        <Box position="fixed" left={6} top={6} maxH="calc(100dvh - 210px)" overflowY="auto" {...bar} p={3} w="208px" zIndex={3} role="group" aria-label="Departments, by floor">
          <Text fontWeight="700" fontSize="14px" px={2}>Visit a department</Text>
          <Text fontSize="12.5px" px={2} mb={2} color="whiteAlpha.900">Or click a floor of the tower.</Text>
          {floorButtons}
        </Box>
      )}
      {mode === 'visit' && pointed && (
        <Box aria-hidden="true" position="fixed" left={`${pointed.x + 18}px`} top={`${pointed.y - 16}px`} {...glass} borderRadius="10px" px={3} py={1.5} fontSize="14px" fontWeight="700" pointerEvents="none" zIndex={4} whiteSpace="nowrap">{pointed.floor.name}<Box as="span" ml={2} color="#FFD27A">Floor {pointed.floor.no}</Box></Box>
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
