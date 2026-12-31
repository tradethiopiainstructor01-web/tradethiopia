// A small, animated picture of the desktop app at work, for the Desktop app page.
// `demo` picks what it shows: popups, an urgent task, the tray menu, offline
// work or a self-update. The examples are made up for the demonstration.
import { useEffect, useState } from 'react';
import { Box, Flex, HStack, Image, Text } from '@chakra-ui/react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { FiAlertTriangle, FiCheck, FiCloudOff, FiDownloadCloud, FiRefreshCw } from 'react-icons/fi';

const MotionBox = motion(Box);
const NAVY = '#0B2545';
const GOLD = '#C3922C';

const TOASTS = [
  { title: 'New task for you', body: 'Set up the new printer in Finance', tag: 'IT-214' },
  { title: 'Task approved', body: 'Website backup check was approved by your lead', tag: 'IT-198' },
  { title: 'Reminder', body: 'The weekly IT report is due tomorrow', tag: 'Report' },
  { title: 'New comment', body: '"The cable arrived, you can start." on IT-214', tag: 'IT-214' },
];

const pop = (reduce) => ({
  initial: reduce ? { opacity: 0 } : { opacity: 0, x: 40, scale: 0.96 },
  animate: { opacity: 1, x: 0, scale: 1 },
  exit: reduce ? { opacity: 0 } : { opacity: 0, x: 40, scale: 0.96 },
  transition: { type: 'spring', stiffness: 260, damping: 24 },
});

function Toast({ t }) {
  return (
    <Box bg="white" borderRadius="7px" borderTop={`2px solid ${GOLD}`} boxShadow="0 8px 22px rgba(0,0,0,0.28)" px={3} py={2} w="100%">
      <HStack spacing={2} mb={0.5}>
        <Image src="/brand/te-desktop-logo.png" alt="" boxSize="13px" />
        <Text fontSize="10.5px" fontWeight="700" color={NAVY} noOfLines={1} flex="1">{t.title}</Text>
        <Text fontSize="9px" color="gray.400">now</Text>
      </HStack>
      <Text fontSize="10px" color="gray.600" noOfLines={2} lineHeight="1.35">{t.body}</Text>
    </Box>
  );
}

export default function AppPreview({ demo, platform = 'windows' }) {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);

  // New popups keep arriving in the popup demo.
  useEffect(() => {
    if (demo !== 'popup') return undefined;
    const t = setInterval(() => setI((n) => n + 1), reduce ? 3500 : 2200);
    return () => clearInterval(t);
  }, [demo, reduce]);

  // Leans toward the pointer.
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rotY = useSpring(useTransform(px, [-1, 1], [-7, 7]), { stiffness: 120, damping: 16 });
  const rotX = useSpring(useTransform(py, [-1, 1], [6, -6]), { stiffness: 120, damping: 16 });
  const move = (e) => {
    if (reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set(((e.clientX - r.left) / r.width) * 2 - 1);
    py.set(((e.clientY - r.top) / r.height) * 2 - 1);
  };

  const shown = [TOASTS[i % TOASTS.length], TOASTS[(i + TOASTS.length - 1) % TOASTS.length]];
  const ubuntu = platform === 'linux';

  return (
    <Box style={{ perspective: 1200 }} w="100%" onPointerMove={move} onPointerLeave={() => { px.set(0); py.set(0); }}>
      <MotionBox style={{ rotateX: rotX, rotateY: rotY }} position="relative">
        {/* Screen with a thin bezel */}
        <Box bg="#0A1628" p="10px" borderRadius="14px" boxShadow="0 40px 80px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.08)">
          <Box position="relative" borderRadius="6px" overflow="hidden" bg="#EEF2F7" style={{ aspectRatio: '16 / 10' }} role="img"
            aria-label="An example of the Trade Ethiopia desktop app showing task notifications">
            {/* A quiet sketch of the portal */}
            <Flex position="absolute" inset={0} {...(ubuntu ? { pt: '18px' } : { pb: '26px' })}>
              <Box w="18%" bg={NAVY} p="8px">
                <HStack spacing={1.5} mb={3}><Image src="/brand/te-desktop-logo.png" alt="" boxSize="14px" /><Box h="5px" w="50%" bg="whiteAlpha.500" borderRadius="full" /></HStack>
                {[70, 55, 80, 60, 45].map((w, k) => (
                  <Box key={k} h="5px" w={`${w}%`} bg={k === 1 ? GOLD : 'whiteAlpha.300'} borderRadius="full" mb="9px" />
                ))}
              </Box>
              <Box flex="1" p="10px">
                <Box h="8px" w="35%" bg="gray.400" borderRadius="full" mb="10px" opacity={0.6} />
                <Flex gap="8px" mb="10px">
                  {[0, 1, 2].map((k) => <Box key={k} flex="1" h="34px" bg="white" borderRadius="5px" borderTop={`2px solid ${k === 0 ? GOLD : '#CBD5E0'}`} />)}
                </Flex>
                {[90, 75, 82, 60, 70].map((w, k) => (
                  <Flex key={k} align="center" gap="6px" bg="white" borderRadius="4px" px="6px" py="5px" mb="5px">
                    <Box w="6px" h="6px" borderRadius="full" bg={['#2F855A', '#2B6CB0', GOLD, '#2F855A', '#A0AEC0'][k]} />
                    <Box h="4px" w={`${w}%`} bg="gray.300" borderRadius="full" />
                  </Flex>
                ))}
              </Box>
            </Flex>

            {/* Offline note */}
            <AnimatePresence>
              {demo === 'offline' && (
                <MotionBox key="offline" position="absolute" top="8px" left="50%" ml="-38%" w="76%" {...pop(reduce)}>
                  <HStack bg="#FFFAF0" border="1px solid #F6AD55" borderRadius="6px" px={2.5} py={1.5} spacing={2} boxShadow="md">
                    <Box color="#C05621" fontSize="12px"><FiCloudOff /></Box>
                    <Text fontSize="10px" color="#7B341E" fontWeight="600" flex="1">Working offline. Your changes are saved and will sync.</Text>
                    <MotionBox color="#C05621" fontSize="11px" animate={reduce ? undefined : { rotate: 360 }} transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}><FiRefreshCw /></MotionBox>
                  </HStack>
                </MotionBox>
              )}
            </AnimatePresence>

            {/* Popups, bottom right */}
            <Box position="absolute" right="8px" {...(ubuntu ? { top: '26px' } : { bottom: '34px' })} w="44%" display="flex" flexDirection="column" gap="6px">
              <AnimatePresence initial={false} mode="popLayout">
                {demo === 'popup' && shown.map((t, k) => (
                  <MotionBox key={`${i - k}`} layout={!reduce} {...pop(reduce)} style={{ opacity: k ? 0.85 : 1 }}><Toast t={t} /></MotionBox>
                ))}
                {demo === 'update' && (
                  <MotionBox key="update" {...pop(reduce)}>
                    <Box bg="white" borderRadius="7px" borderTop={`2px solid ${GOLD}`} boxShadow="0 8px 22px rgba(0,0,0,0.28)" px={3} py={2}>
                      <HStack spacing={2}>
                        <Box color="green.500" fontSize="13px"><FiDownloadCloud /></Box>
                        <Box flex="1">
                          <Text fontSize="10.5px" fontWeight="700" color={NAVY}>Updated by itself</Text>
                          <Text fontSize="10px" color="gray.600">You are on the newest version.</Text>
                        </Box>
                        <Box color="green.500" fontSize="12px"><FiCheck /></Box>
                      </HStack>
                    </Box>
                  </MotionBox>
                )}
              </AnimatePresence>
            </Box>

            {/* Urgent task, front and centre */}
            <AnimatePresence>
              {demo === 'urgent' && (
                <MotionBox key="urgent" position="absolute" inset={0} bg="rgba(10,22,40,0.45)" display="flex" alignItems="center" justifyContent="center" pb="26px"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <MotionBox w="52%" bg="white" borderRadius="9px" borderTop="3px solid #E53E3E" boxShadow="0 20px 40px rgba(0,0,0,0.4)" p={3} textAlign="center"
                    initial={reduce ? false : { scale: 0.8, y: 10 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }}>
                    <MotionBox color="#E53E3E" fontSize="18px" display="inline-block" animate={reduce ? undefined : { scale: [1, 1.15, 1] }} transition={{ duration: 1.2, repeat: Infinity }}>
                      <FiAlertTriangle />
                    </MotionBox>
                    <Text fontSize="9px" fontWeight="700" color="#C53030" letterSpacing="0.08em">URGENT TASK</Text>
                    <Text fontSize="11.5px" fontWeight="700" color={NAVY} mt={0.5}>The office internet is down</Text>
                    <Text fontSize="9.5px" color="gray.500">Assigned to you · High priority</Text>
                    <HStack justify="center" mt={2} spacing={1.5}>
                      <Box px={2.5} py={1} bg={NAVY} color="white" fontSize="9.5px" fontWeight="600" borderRadius="4px">Open task</Box>
                      <Box px={2.5} py={1} border="1px solid #CBD5E0" fontSize="9.5px" fontWeight="600" borderRadius="4px" color="gray.600">Later</Box>
                    </HStack>
                  </MotionBox>
                </MotionBox>
              )}
            </AnimatePresence>

            {/* Tray menu */}
            <AnimatePresence>
              {demo === 'tray' && (
                <MotionBox key="tray" position="absolute" right="40px" {...(ubuntu ? { top: '22px' } : { bottom: '30px' })}
                  w="40%" bg="white" borderRadius="6px" boxShadow="0 10px 26px rgba(0,0,0,0.3)" py={1} fontSize="10px" color="gray.700"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: ubuntu ? -8 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <Box px={3} py={1}>Open Trade Ethiopia</Box>
                  <HStack px={3} py={1} bg="#FBF3E1" justify="space-between">
                    <Text fontWeight="600">{ubuntu ? 'Start when I sign in' : 'Start with Windows'}</Text><Box color={GOLD}><FiCheck /></Box>
                  </HStack>
                  <Box px={3} py={1}>Check for updates</Box>
                  <Box h="1px" bg="gray.100" my={1} />
                  <Box px={3} py={1}>Quit</Box>
                </MotionBox>
              )}
            </AnimatePresence>

            {/* Taskbar (Windows) or top bar (Ubuntu) with the tray icon and clock */}
            <Flex position="absolute" left={0} right={0} {...(ubuntu ? { top: 0, h: '18px' } : { bottom: 0, h: '26px' })} bg={ubuntu ? '#1D1D1D' : 'rgba(20,32,52,0.92)'}
              align="center" justify="flex-end" px="8px" gap="8px">
              <MotionBox position="relative" borderRadius="4px" p="2px" bg={demo === 'tray' ? 'whiteAlpha.300' : 'transparent'}
                animate={demo === 'tray' && !reduce ? { scale: [1, 1.18, 1] } : { scale: 1 }} transition={{ duration: 1.4, repeat: demo === 'tray' ? Infinity : 0 }}>
                <Image src="/brand/te-desktop-logo.png" alt="" boxSize={ubuntu ? '11px' : '14px'} />
              </MotionBox>
              <Text fontSize="9px" color="whiteAlpha.800" fontFamily="mono">09:41</Text>
            </Flex>
          </Box>
        </Box>
        {/* Stand */}
        <Box mx="auto" w="22%" h="16px" bg="linear-gradient(#0A1628, #13253f)" clipPath="polygon(12% 0, 88% 0, 100% 100%, 0 100%)" />
        <Box mx="auto" w="36%" h="6px" bg="#13253f" borderRadius="0 0 8px 8px" />
      </MotionBox>
    </Box>
  );
}
