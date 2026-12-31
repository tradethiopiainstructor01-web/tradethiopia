// The "Desktop app" page (/desktop-app): a full-page, interactive introduction to
// the Trade Ethiopia desktop app, with the right download for this computer first.
// Open to everyone (it is linked from the login page); it holds no personal data.
import { useEffect, useRef, useState } from 'react';
import {
  Accordion, AccordionButton, AccordionIcon, AccordionItem, AccordionPanel, Badge, Box, Button, Flex, Grid, HStack, Image, Link,
  SimpleGrid, Spinner, Text, VStack, useColorModeValue,
} from '@chakra-ui/react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  FiAlertTriangle, FiArrowDown, FiArrowLeft, FiBell, FiCheck, FiCloudOff, FiDownload, FiDownloadCloud, FiLogIn, FiMonitor, FiPower, FiShield,
} from 'react-icons/fi';
import { FaLinux, FaUbuntu, FaWindows } from 'react-icons/fa';
import { Link as RouterLink } from 'react-router-dom';
import axios from '../services/axiosInstance';
import { useUserStore } from '../store/user';
import { getRoleDashboardPath } from '../utils/dashboardAccess';
import HeroBackdrop from '../components/HeroBackdrop';
import AppPreview from './AppPreview';
import HighlandScene, { WovenBorder } from './HighlandScene';
import { detectDesktopOs, FILES } from './desktopOs.mjs';
import { isDesktopApp } from './isDesktopApp';

const MotionBox = motion(Box);
const NAVY = '#0B2545';
const NAVY_2 = '#13345F';
const GOLD = '#C3922C';
const SERIF = "Georgia, 'Times New Roman', serif";

const SYSTEMS = [
  { key: 'windows', os: 'windows', name: 'Windows', detail: 'Windows 10 and 11', file: FILES.windows, icon: FaWindows, color: '#0078D4' },
  { key: 'deb', os: 'linux', name: 'Ubuntu', detail: 'Ubuntu 22.04 or newer, Debian, Linux Mint', file: FILES.deb, icon: FaUbuntu, color: '#E95420' },
  { key: 'appimage', os: 'linux', name: 'Other Linux', detail: 'Any 64-bit Linux, runs without installing', file: FILES.appimage, icon: FaLinux, color: '#333' },
];

// Each feature card drives the preview in the hero.
const FEATURES = [
  { demo: 'popup', icon: FiBell, title: 'Tasks pop up at once', text: 'New tasks, approvals and comments appear the moment they happen.' },
  { demo: 'urgent', icon: FiAlertTriangle, title: 'Urgent comes first', text: 'High-priority work jumps to the front of your screen.' },
  { demo: 'tray', icon: FiPower, title: 'Starts with your computer', text: 'Signed in and waiting in the tray, without you opening anything.' },
  { demo: 'offline', icon: FiCloudOff, title: 'Works offline', text: 'Open the portal without internet; saved work syncs when you are back.' },
  { demo: 'update', icon: FiDownloadCloud, title: 'Updates itself', text: 'New versions install themselves. Nothing to download again.' },
];

const DAY = [
  { time: '08:00', title: 'You switch on your computer', text: 'Trade Ethiopia starts by itself and signs you in, quietly, in the tray.', demo: 'tray' },
  { time: '09:15', title: 'A new task arrives', text: 'A card slides in at the corner. One click opens the task.', demo: 'popup' },
  { time: '11:30', title: 'Something urgent', text: 'An urgent task comes to the centre of your screen so it is never missed.', demo: 'urgent' },
  { time: '14:00', title: 'The internet drops', text: 'The app stays open. Work it saves offline syncs when the line is back.', demo: 'offline' },
  { time: '17:30', title: 'A new version is out', text: 'The next time your computer starts, the app installs it by itself.', demo: 'update' },
];

const STEPS = {
  windows: [
    { title: 'Download', text: <>Click <b>Download for Windows</b>. The file is <b>{FILES.windows}</b>.</> },
    { title: 'Open the file', text: <>Open it from your downloads. If Windows says it protected your PC, choose <b>More info</b>, then <b>Run anyway</b>.</> },
    { title: 'Sign in once', text: <>Sign in with your usual portal account. From now on it starts with Windows.</> },
  ],
  deb: [
    { title: 'Download', text: <>Click <b>Download for Ubuntu</b>. The file is <b>{FILES.deb}</b>.</> },
    { title: 'Install', text: <>Open your <b>Downloads</b> folder and <b>double-click</b> the file. The App Center opens: click <b>Install</b> and type your computer password. If it opens in Archive Manager instead, right-click the file and choose <b>Open With</b> → <b>App Center</b>.</> },
    { title: 'Sign in once', text: <>Open <b>Trade Ethiopia</b> from your apps and sign in. It starts when you sign in to Ubuntu.</> },
  ],
  appimage: [
    { title: 'Download', text: <>Download <b>{FILES.appimage}</b>.</> },
    { title: 'Allow it to run', text: <>Right-click it, choose <b>Properties</b>, turn on <b>Allow executing file as program</b>.</> },
    { title: 'Open and sign in', text: <>Double-click it and sign in with your usual portal account.</> },
  ],
};

const FAQ = [
  ['Is it safe?', 'Yes. It comes from Trade Ethiopia\'s own release page. The installer is not code-signed yet, so the first time Windows may show a blue "protected your PC" box: choose More info, then Run anyway.'],
  ['Does it cost anything?', 'No. The desktop app is free for every staff member.'],
  ['Do I have to sign in every time?', 'No. Sign in once; the app stays signed in and starts with your computer.'],
  ['Can I stop it starting with my computer?', 'Yes. Right-click the Trade Ethiopia icon near the clock and untick "Start with Windows" (on Ubuntu: "Start when I sign in").'],
  ['What happens when I close the window?', 'It keeps running in the tray so tasks still reach you. Choose Quit in the tray menu to close it completely.'],
  ['Is the website still there?', 'Yes. The app shows the same portal, so use whichever you like.'],
];

const Reveal = ({ children, delay = 0, ...rest }) => {
  const reduce = useReducedMotion();
  return (
    <MotionBox initial={reduce ? false : { opacity: 0, y: 26 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }} {...rest}>
      {children}
    </MotionBox>
  );
};

function SectionTitle({ eyebrow, title, sub }) {
  const color = useColorModeValue(NAVY, 'white');
  const subColor = useColorModeValue('gray.600', 'gray.300');
  return (
    <Reveal textAlign="center" maxW="680px" mx="auto" mb={{ base: 8, md: 12 }}>
      <Text fontSize="12px" fontWeight="700" letterSpacing="0.18em" color={GOLD} textTransform="uppercase">{eyebrow}</Text>
      <Text as="h2" fontFamily={SERIF} fontSize={{ base: '28px', md: '40px' }} fontWeight="700" lineHeight="1.15" mt={3} color={color}>{title}</Text>
      {sub && <Text fontSize={{ base: '15px', md: '16.5px' }} mt={3} color={subColor} lineHeight="1.6">{sub}</Text>}
    </Reveal>
  );
}

export default function DesktopAppPage() {
  const reduce = useReducedMotion();
  const currentUser = useUserStore((s) => s.currentUser);
  const [downloads, setDownloads] = useState(null);
  const [chosen, setChosen] = useState('');
  const [demo, setDemo] = useState('popup');
  const [touched, setTouched] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const heroRef = useRef(null);
  const stepsRef = useRef(null);
  const systemsRef = useRef(null);
  const os = detectDesktopOs(typeof navigator === 'undefined' ? '' : navigator.userAgent);
  const inApp = isDesktopApp();

  const pageBg = useColorModeValue('#F5F7FA', 'gray.900');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const body = useColorModeValue('gray.600', 'gray.300');
  const title = useColorModeValue(NAVY, 'white');
  const scene = useColorModeValue('dawn', 'night');
  const iconBg = useColorModeValue('gray.50', 'whiteAlpha.100');

  useEffect(() => {
    axios.get('/notifications/desktop/downloads')
      .then(({ data }) => setDownloads(data?.downloads || {}))
      .catch(() => setDownloads({}));
  }, []);

  // The preview shows each feature in turn until someone picks one.
  useEffect(() => {
    if (touched) return undefined;
    const t = setInterval(() => setDemo((d) => FEATURES[(FEATURES.findIndex((f) => f.demo === d) + 1) % FEATURES.length].demo), 5200);
    return () => clearInterval(t);
  }, [touched]);

  // A small download bar follows once the hero is out of sight.
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => setPastHero(!e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // This computer's system first; Ubuntu users see the .deb before the AppImage.
  const ordered = [...SYSTEMS].sort((a, b) => Number(b.os === os) - Number(a.os === os));
  const primary = ordered.find((s) => s.os === os && downloads?.[s.key]);
  const back = currentUser?.token ? getRoleDashboardPath(currentUser.role) : '/login';
  const stepsFor = STEPS[SYSTEMS.find((s) => s.file === chosen)?.key || primary?.key || 'windows'];
  const stepDone = chosen ? 1 : 0;

  const pick = (d) => { setTouched(true); setDemo(d); };
  const scrollTo = (ref) => ref.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  const download = (sys) => {
    setChosen(sys.file);
    setTimeout(() => scrollTo(stepsRef), 400);
  };

  const downloadButton = ({ size = 'lg', sys = primary, label } = {}) => (sys ? (
    <Button as="a" href={downloads[sys.key]} onClick={() => download(sys)} size={size} leftIcon={<sys.icon />}
      bg={GOLD} color="white" _hover={{ bg: '#A97B1F', transform: reduce ? undefined : 'translateY(-2px)', boxShadow: '0 14px 30px rgba(195,146,44,0.45)' }}
      _active={{ bg: '#8E6618' }} borderRadius="12px" px={size === 'lg' ? 8 : 5} h={size === 'lg' ? '56px' : undefined} fontSize={size === 'lg' ? '17px' : undefined}
      boxShadow="0 10px 24px rgba(195,146,44,0.35)" transition="all .2s">
      {label || `Download for ${sys.name}`}
    </Button>
  ) : null);

  return (
    <Box minH="100vh" bg={pageBg} overflowX="hidden">
      {/* ---------- Hero ---------- */}
      <Box ref={heroRef} position="relative" bg={`linear-gradient(135deg, ${NAVY} 0%, ${NAVY_2} 100%)`} color="white" minH={{ lg: '100vh' }} pb={{ base: 28, md: 36 }}>
        <HeroBackdrop />
        <Box position="relative" maxW="1240px" mx="auto" px={{ base: 5, md: 8 }}>
          <Flex justify="space-between" align="center" py={5}>
            <Link as={RouterLink} to={back} fontSize="13px" color="whiteAlpha.800" display="inline-flex" alignItems="center" gap={1.5} _hover={{ color: 'white' }}>
              <FiArrowLeft /> {currentUser?.token ? 'Back to my dashboard' : 'Back to sign in'}
            </Link>
            <HStack spacing={2.5}>
              <Image src="/brand/te-desktop-logo.png" alt="" boxSize="28px" />
              <Text fontWeight="700" fontSize="14px" letterSpacing="0.02em">Trade Ethiopia</Text>
            </HStack>
          </Flex>

          <Grid templateColumns={{ base: '1fr', lg: '1fr 1.15fr' }} gap={{ base: 12, lg: 14 }} alignItems="center" pt={{ base: 6, lg: 12 }}>
            <Box textAlign={{ base: 'center', lg: 'left' }}>
              <MotionBox initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
                <HStack spacing={2} justify={{ base: 'center', lg: 'flex-start' }}>
                  <Text fontSize="12px" fontWeight="700" letterSpacing="0.18em" color={GOLD} textTransform="uppercase">Desktop app</Text>
                  <Badge bg="whiteAlpha.200" color="white" borderRadius="full" px={2} fontSize="10px">Free</Badge>
                </HStack>
                <Text as="h1" fontFamily={SERIF} fontSize={{ base: '34px', md: '52px', lg: '40px', xl: '44px' }} lineHeight="1.14" fontWeight="700" mt={4}>
                  Your work finds you{' '}
                  <Box as="br" display={{ base: 'none', md: 'block' }} />
                  <Box as="span" color={GOLD} position="relative" whiteSpace="nowrap">
                    the moment
                    <MotionBox as="span" position="absolute" left={0} bottom="-4px" h="3px" bg={GOLD} borderRadius="full" display="block"
                      initial={{ width: reduce ? '100%' : 0 }} animate={{ width: '100%' }} transition={{ delay: 0.6, duration: 0.8 }} />
                  </Box>{' '}
                  it arrives.
                </Text>
                <Text fontSize={{ base: '16px', md: '18px' }} color="whiteAlpha.800" mt={5} lineHeight="1.6" maxW="520px" mx={{ base: 'auto', lg: 0 }}>
                  Trade Ethiopia on your computer: tasks pop up as they are assigned, urgent work comes first, and the portal opens even without internet.
                </Text>
              </MotionBox>

              <MotionBox mt={8} initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15 }}>
                {inApp ? (
                  <HStack display="inline-flex" bg="whiteAlpha.150" border="1px solid rgba(255,255,255,0.2)" borderRadius="12px" px={5} py={4} spacing={3}>
                    <Box color={GOLD} fontSize="22px"><FiCheck /></Box>
                    <Box textAlign="left">
                      <Text fontWeight="700">You are using the desktop app now.</Text>
                      <Text fontSize="13px" color="whiteAlpha.700">It updates itself, so there is nothing to download.</Text>
                    </Box>
                  </HStack>
                ) : downloads === null ? (
                  <HStack color="whiteAlpha.800" justify={{ base: 'center', lg: 'flex-start' }}><Spinner size="sm" /><Text>Finding the right download…</Text></HStack>
                ) : (
                  <Flex gap={3} wrap="wrap" justify={{ base: 'center', lg: 'flex-start' }} align="center">
                    {primary ? downloadButton() : (
                      <Button onClick={() => scrollTo(systemsRef)} size="lg" h="56px" px={8} borderRadius="12px" bg="white" color={NAVY} leftIcon={<FiMonitor />}>See the downloads</Button>
                    )}
                    <Button onClick={() => scrollTo(systemsRef)} variant="ghost" color="whiteAlpha.900" _hover={{ bg: 'whiteAlpha.100' }} size="lg" h="56px" borderRadius="12px">
                      Other systems
                    </Button>
                  </Flex>
                )}
                {!inApp && downloads && (
                  <Text fontSize="12.5px" color="whiteAlpha.600" mt={4}>
                    {primary ? `${primary.detail} · Free` : 'For Windows and Ubuntu computers. Open this page on your work computer to install it.'}
                  </Text>
                )}
              </MotionBox>
            </Box>

            <MotionBox initial={reduce ? false : { opacity: 0, x: 40, rotate: 1 }} animate={{ opacity: 1, x: 0, rotate: 0 }} transition={{ duration: 0.9, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}>
              <AppPreview demo={demo} platform={os === 'linux' ? 'linux' : 'windows'} />
            </MotionBox>
          </Grid>

          <MotionBox display={{ base: 'none', lg: 'flex' }} justifyContent="center" mt={10} color="whiteAlpha.600" fontSize="22px"
            animate={reduce ? undefined : { y: [0, 8, 0] }} transition={{ duration: 2, repeat: Infinity }} aria-hidden="true">
            <FiArrowDown />
          </MotionBox>
        </Box>
      </Box>

      {/* ---------- Feature cards that drive the preview ---------- */}
      <Box maxW="1240px" mx="auto" px={{ base: 5, md: 8 }} mt={{ base: -20, md: -28 }} position="relative">
        <SimpleGrid columns={{ base: 1, sm: 2, lg: 5 }} spacing={{ base: 3, md: 4 }}>
          {FEATURES.map((f, i) => {
            const active = demo === f.demo;
            return (
              <MotionBox key={f.demo} as="button" type="button" display="flex" flexDirection="column" alignItems="flex-start" textAlign="left" onClick={() => pick(f.demo)} onMouseEnter={() => pick(f.demo)}
                bg={active ? NAVY : cardBg} color={active ? 'white' : undefined} borderWidth="1px" borderColor={active ? NAVY : border} borderRadius="16px" p={5}
                boxShadow={active ? '0 22px 44px rgba(11,37,69,0.35)' : '0 12px 30px rgba(15,23,42,0.08)'} position="relative" overflow="hidden"
                initial={reduce ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.07, duration: 0.5 }}
                whileHover={reduce ? undefined : { y: -6 }} aria-pressed={active} _focusVisible={{ outline: `3px solid ${GOLD}`, outlineOffset: '3px' }}>
                <Box position="absolute" top={0} left={0} right={0} h="3px" bg={GOLD} />
                {active && !touched && !reduce && (
                  <MotionBox key={`bar-${f.demo}`} position="absolute" top={0} left={0} h="3px" bg="white" initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 5.2, ease: 'linear' }} />
                )}
                <Flex w="40px" h="40px" borderRadius="12px" align="center" justify="center" fontSize="19px" mb={3}
                  bg={active ? 'rgba(195,146,44,0.25)' : 'rgba(195,146,44,0.12)'} color={GOLD}><f.icon /></Flex>
                <Text fontWeight="700" fontSize="15px" color={active ? 'white' : title}>{f.title}</Text>
                <Text fontSize="13px" mt={1} color={active ? 'whiteAlpha.800' : body} lineHeight="1.5">{f.text}</Text>
              </MotionBox>
            );
          })}
        </SimpleGrid>
        <Text textAlign="center" fontSize="12.5px" color="gray.500" mt={4}>Point at a card to see it in the preview above.</Text>
      </Box>

      {/* ---------- A day with the app ---------- */}
      <Box mt={{ base: 14, md: 20 }}><HighlandScene theme={scene} /></Box>
      <WovenBorder bgColor={NAVY} />
      <Box maxW="1100px" mx="auto" px={{ base: 5, md: 8 }} pt={{ base: 14, md: 20 }}>
        <SectionTitle eyebrow="A day with the app" title="It quietly works beside you" sub="From the moment you switch on your computer to the end of the day." />
        <Box position="relative">
          <Box position="absolute" left={{ base: '19px', md: '50%' }} top={0} bottom={0} w="2px" ml={{ md: '-1px' }} bg={`linear-gradient(${GOLD}, rgba(195,146,44,0.1))`} />
          <VStack spacing={{ base: 8, md: 4 }} align="stretch">
            {DAY.map((d, i) => {
              const right = i % 2 === 1;
              return (
                <Reveal key={d.time} delay={0.05}>
                  <Flex direction={{ base: 'row', md: right ? 'row-reverse' : 'row' }} align="center" gap={{ base: 5, md: 0 }}>
                    <Box flex={{ md: 1 }} order={{ base: 2, md: 0 }} textAlign={{ base: 'left', md: right ? 'left' : 'right' }} px={{ md: 10 }}>
                      <Box as="button" type="button" onClick={() => { pick(d.demo); scrollTo(heroRef); }} textAlign="inherit" bg={cardBg} borderWidth="1px" borderColor={border}
                        borderRadius="14px" p={5} w="100%" boxShadow="0 6px 18px rgba(15,23,42,0.05)" transition="all .2s"
                        _hover={{ borderColor: GOLD, boxShadow: '0 14px 30px rgba(15,23,42,0.10)', transform: reduce ? undefined : 'translateY(-3px)' }}>
                        <Text fontFamily={SERIF} fontSize="24px" fontWeight="700" color={GOLD}>{d.time}</Text>
                        <Text fontWeight="700" fontSize="16px" color={title} mt={1}>{d.title}</Text>
                        <Text fontSize="14px" color={body} mt={1} lineHeight="1.55">{d.text}</Text>
                        <Text fontSize="12px" color={GOLD} fontWeight="600" mt={2}>See it ↑</Text>
                      </Box>
                    </Box>
                    <Flex order={{ base: 1, md: 0 }} w="40px" h="40px" borderRadius="full" bg={NAVY} color={GOLD} align="center" justify="center" flexShrink={0}
                      border="3px solid" borderColor={pageBg} boxShadow={`0 0 0 2px ${GOLD}`} zIndex={1} fontSize="16px">
                      {(() => { const F = FEATURES.find((x) => x.demo === d.demo); return F ? <F.icon /> : null; })()}
                    </Flex>
                    <Box flex={1} px={10} display={{ base: 'none', md: 'block' }} />
                  </Flex>
                </Reveal>
              );
            })}
          </VStack>
        </Box>
      </Box>

      {/* ---------- Install in three steps ---------- */}
      {!inApp && (
        <Box ref={stepsRef} maxW="1100px" mx="auto" px={{ base: 5, md: 8 }} pt={{ base: 20, md: 28 }} scrollMarginTop="20px">
          <SectionTitle eyebrow="Install" title="Ready in three steps" sub={chosen ? 'Your download has started. Here is what to do next.' : 'You only do this once.'} />
          <SimpleGrid columns={{ base: 1, md: 3 }} spacing={{ base: 4, md: 6 }} position="relative">
            {stepsFor.map((s, i) => {
              const done = i < stepDone;
              const current = i === stepDone && Boolean(chosen);
              return (
                <Reveal key={s.title} delay={i * 0.1} h="100%">
                  <Box bg={cardBg} borderWidth="2px" borderColor={current ? GOLD : done ? 'green.300' : border} borderRadius="16px" p={6} h="100%" position="relative"
                    boxShadow={current ? '0 18px 40px rgba(195,146,44,0.22)' : '0 6px 18px rgba(15,23,42,0.05)'} transition="all .3s">
                    <Flex align="center" gap={3} mb={3}>
                      <MotionBox w="38px" h="38px" borderRadius="full" display="flex" alignItems="center" justifyContent="center" fontWeight="700" fontSize="16px"
                        bg={done ? 'green.400' : current ? GOLD : 'gray.100'} color={done || current ? 'white' : 'gray.500'}
                        animate={current && !reduce ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={{ duration: 1.4, repeat: current ? Infinity : 0 }}>
                        {done ? <FiCheck /> : i + 1}
                      </MotionBox>
                      <Text fontWeight="700" fontSize="17px" color={title}>{s.title}</Text>
                      {current && <Badge ml="auto" colorScheme="yellow" borderRadius="full" px={2}>Now</Badge>}
                    </Flex>
                    <Text fontSize="14px" color={body} lineHeight="1.6">{s.text}</Text>
                  </Box>
                </Reveal>
              );
            })}
          </SimpleGrid>
          <HStack justify="center" mt={6} spacing={2} color="gray.500" fontSize="13px">
            <FiShield /><Text>Safe to install: it comes from Trade Ethiopia&apos;s own release page.</Text>
          </HStack>
          {stepsFor === STEPS.deb && (
            <Text textAlign="center" mt={2} fontSize="12px" color="gray.500">
              Prefer the terminal? <code>sudo apt install ./Downloads/{FILES.deb}</code>
            </Text>
          )}
        </Box>
      )}

      {/* ---------- Choose your system ---------- */}
      {!inApp && (
        <Box ref={systemsRef} maxW="1100px" mx="auto" px={{ base: 5, md: 8 }} pt={{ base: 20, md: 28 }} scrollMarginTop="20px">
          <SectionTitle eyebrow="Downloads" title="Choose your system" sub={primary ? 'The one for this computer is marked.' : 'For Windows and Linux computers.'} />
          <SimpleGrid columns={{ base: 1, md: 3 }} spacing={{ base: 4, md: 6 }}>
            {SYSTEMS.map((s, i) => {
              const mine = primary?.key === s.key;
              const url = downloads?.[s.key];
              return (
                <Reveal key={s.key} delay={i * 0.1} h="100%">
                  <MotionBox bg={cardBg} borderWidth="2px" borderColor={mine ? GOLD : border} borderRadius="18px" p={7} h="100%" textAlign="center" position="relative" overflow="hidden"
                    whileHover={reduce ? undefined : { y: -8, boxShadow: '0 26px 50px rgba(15,23,42,0.14)' }} boxShadow="0 8px 22px rgba(15,23,42,0.06)">
                    {mine && <Badge position="absolute" top="14px" right="14px" bg={GOLD} color="white" borderRadius="full" px={2.5} py={0.5} fontSize="10px">This computer</Badge>}
                    <Flex w="72px" h="72px" mx="auto" borderRadius="20px" align="center" justify="center" fontSize="36px" color={s.color} bg={iconBg} mb={4}>
                      <s.icon />
                    </Flex>
                    <Text fontWeight="700" fontSize="19px" color={title}>{s.name}</Text>
                    <Text fontSize="13px" color={body} mt={1} minH="40px">{s.detail}</Text>
                    <Box mt={5}>
                      {downloads === null ? <Spinner size="sm" /> : url ? (
                        <Button as="a" href={url} onClick={() => download(s)} leftIcon={<FiDownload />} w="100%" borderRadius="10px"
                          bg={mine ? GOLD : NAVY} color="white" _hover={{ bg: mine ? '#A97B1F' : NAVY_2 }}>
                          Download
                        </Button>
                      ) : <Text fontSize="13px" color="gray.500" py={2}>Coming soon</Text>}
                    </Box>
                    <Text fontSize="11px" color="gray.400" mt={3} fontFamily="mono">{s.file}</Text>
                  </MotionBox>
                </Reveal>
              );
            })}
          </SimpleGrid>
        </Box>
      )}

      {/* ---------- Questions ---------- */}
      <Box maxW="820px" mx="auto" px={{ base: 5, md: 8 }} pt={{ base: 20, md: 28 }}>
        <SectionTitle eyebrow="Questions" title="Good to know" />
        <Reveal>
          <Accordion allowToggle bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="16px" overflow="hidden">
            {FAQ.map(([q, a], i) => (
              <AccordionItem key={q} borderTopWidth={i ? '1px' : 0} borderBottomWidth={0} borderColor={border}>
                <AccordionButton px={6} py={4} _hover={{ bg: 'rgba(195,146,44,0.06)' }} _expanded={{ color: GOLD }}>
                  <Text flex="1" textAlign="left" fontWeight="600" fontSize="15.5px">{q}</Text>
                  <AccordionIcon />
                </AccordionButton>
                <AccordionPanel px={6} pb={5} fontSize="14.5px" color={body} lineHeight="1.65">{a}</AccordionPanel>
              </AccordionItem>
            ))}
          </Accordion>
        </Reveal>
      </Box>

      {/* ---------- Closing band ---------- */}
      <Box position="relative" mt={{ base: 20, md: 28 }} bg={NAVY} color="white" overflow="hidden">
        <VStack position="relative" maxW="760px" mx="auto" px={{ base: 5, md: 8 }} py={{ base: 16, md: 24 }} spacing={6} textAlign="center">
          <MotionBox animate={reduce ? undefined : { rotate: [0, -6, 6, 0] }} transition={{ duration: 4, repeat: Infinity, repeatDelay: 2 }}>
            <Image src="/brand/te-desktop-logo.png" alt="" boxSize="72px" />
          </MotionBox>
          <Text fontFamily={SERIF} fontSize={{ base: '30px', md: '44px' }} fontWeight="700" lineHeight="1.12">Never miss a task again.</Text>
          <Text color="whiteAlpha.800" fontSize={{ base: '15px', md: '17px' }}>Install it once. It starts with your computer, signs you in, and keeps you up to date.</Text>
          {inApp ? (
            <HStack color={GOLD} fontWeight="700"><FiCheck /><Text>You already have it.</Text></HStack>
          ) : downloads && primary ? downloadButton() : downloads ? (
            <Button onClick={() => scrollTo(systemsRef)} size="lg" h="56px" px={8} borderRadius="12px" bg="white" color={NAVY}>See the downloads</Button>
          ) : null}
          <Link as={RouterLink} to={back} fontSize="13px" color="whiteAlpha.700" display="inline-flex" alignItems="center" gap={1.5} _hover={{ color: 'white' }}>
            {currentUser?.token ? <><FiArrowLeft /> Back to my dashboard</> : <><FiLogIn /> Sign in to the portal</>}
          </Link>
        </VStack>
        <HighlandScene theme="night" height={{ base: '160px', md: '280px' }} />
        <WovenBorder bgColor="#081B33" />
      </Box>

      {/* ---------- Follows you once the hero is gone ---------- */}
      <AnimatePresence>
        {pastHero && !inApp && primary && (
          <MotionBox position="fixed" left="50%" bottom={{ base: 3, md: 6 }} zIndex={1200} style={{ x: '-50%' }}
            initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }}>
            <HStack bg={NAVY} color="white" borderRadius="full" pl={4} pr={1.5} py={1.5} spacing={4} boxShadow="0 18px 40px rgba(11,37,69,0.4)" border="1px solid rgba(255,255,255,0.12)">
              <HStack spacing={2.5}>
                <Image src="/brand/te-desktop-logo.png" alt="" boxSize="24px" />
                <Text fontSize="13.5px" fontWeight="600" display={{ base: 'none', sm: 'block' }} whiteSpace="nowrap">Trade Ethiopia for {primary.name}</Text>
              </HStack>
              {downloadButton({ size: 'sm', label: 'Download' })}
            </HStack>
          </MotionBox>
        )}
      </AnimatePresence>
    </Box>
  );
}
