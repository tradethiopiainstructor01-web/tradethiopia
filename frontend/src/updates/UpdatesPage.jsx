// "About & updates" (/updates): the version running here, a dial to check for
// and install a newer one, and an interactive timeline of what changed.
// Opened from "Check for updates" in the profile menu on every dashboard.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Flex, Grid, HStack, Image, Kbd, Link, SimpleGrid, Text, VStack, useColorModeValue } from '@chakra-ui/react';
import { motion, useReducedMotion } from 'framer-motion';
import { FiArrowLeft, FiArrowDown, FiCheck, FiMonitor, FiRefreshCw, FiWifi, FiWifiOff, FiZap } from 'react-icons/fi';
import { Link as RouterLink } from 'react-router-dom';
import { useUserStore } from '../store/user';
import { getRoleDashboardPath } from '../utils/dashboardAccess';
import { isDesktopApp } from '../desktop/isDesktopApp';
import { useAssistantStore } from '../assistant/assistantStore';
import { TRIED_KEY, applyUpdate, builtAt, checkNow, runningScript, versionCode } from './portalUpdate';
import { SECRETISH, areaOf, loadSeen, saveSeen } from './changeAreas';
import VersionDial from './VersionDial';
import ChangeTimeline from './ChangeTimeline';

const MotionBox = motion(Box);
const NAVY = '#0B2545';
const NAVY_2 = '#13345F';
const GOLD = '#C3922C';
const SERIF = "Georgia, 'Times New Roman', serif";

const fmt = (d) => {
  const t = d ? new Date(d) : null;
  return t && !Number.isNaN(t.getTime())
    ? t.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
};
const ago = (t, now) => {
  if (!t) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s} seconds ago`;
  const m = Math.round(s / 60);
  return m === 1 ? 'a minute ago' : `${m} minutes ago`;
};

const HEADLINE = {
  checking: ['Looking for something new…', 'Checking the portal for a newer version.'],
  latest: ['You are on the newest portal.', 'Everything here is up to date. New versions arrive by themselves.'],
  new: ['A new version is ready for you.', 'Update now to get the latest improvements. Save anything you are typing first.'],
  publishing: ['A new version is on its way.', 'It is still being published. Try again in a few minutes.'],
  error: ['We could not reach the portal.', 'Check your internet connection, then press the dial to try again.'],
  dev: ['Development copy.', 'This copy always runs the latest code.'],
};

// Counts up from 0 when it first appears.
function CountUp({ value }) {
  const reduce = useReducedMotion();
  const [n, setN] = useState(reduce ? value : 0);
  useEffect(() => {
    if (reduce) { setN(value); return undefined; }
    let raf;
    const start = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - start) / 900);
      setN(Math.round(value * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduce]);
  return n;
}

// Slow, faint rings behind the hero: a quiet sense of motion.
function HeroBackdrop() {
  const reduce = useReducedMotion();
  return (
    <Box position="absolute" inset={0} overflow="hidden" pointerEvents="none" aria-hidden="true">
      <Box position="absolute" inset={0} opacity={0.5}
        bgImage="radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)" bgSize="22px 22px" />
      {[520, 760, 1000].map((size, i) => (
        <MotionBox key={size} position="absolute" left={{ base: '-40%', md: '-6%' }} top="50%" w={`${size}px`} h={`${size}px`} mt={`-${size / 2}px`}
          borderRadius="full" border="1px dashed rgba(195,146,44,0.22)"
          animate={reduce ? undefined : { rotate: i % 2 ? -360 : 360 }} transition={{ duration: 120 + i * 40, repeat: Infinity, ease: 'linear' }} />
      ))}
      <Box position="absolute" right="-120px" top="-160px" w="420px" h="420px" borderRadius="full"
        bg="radial-gradient(circle, rgba(195,146,44,0.25), transparent 65%)" />
    </Box>
  );
}

export default function UpdatesPage() {
  const reduce = useReducedMotion();
  const currentUser = useUserStore((s) => s.currentUser);
  const assistant = useAssistantStore((s) => s.status);
  const [check, setCheck] = useState({ status: 'checking' });
  const [checkedAt, setCheckedAt] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [changes, setChanges] = useState(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [updating, setUpdating] = useState(false);
  const [seen] = useState(loadSeen);
  const timelineRef = useRef(null);
  const searchRef = useRef(null);

  const pageBg = useColorModeValue('#F5F7FA', 'gray.900');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const title = useColorModeValue(NAVY, 'white');
  const body = useColorModeValue('gray.600', 'gray.300');
  const subtle = useColorModeValue('gray.500', 'gray.400');

  const canAsk = Boolean(currentUser?.token) && Boolean(assistant) && (assistant.available || assistant.isManager);
  const desktop = isDesktopApp();

  const runCheck = async () => {
    setCheck({ status: 'checking' });
    const [r] = await Promise.all([checkNow(), new Promise((ok) => setTimeout(ok, reduce ? 200 : 1100))]);
    if (r.status === 'new' && sessionStorage.getItem(TRIED_KEY) === r.live) r.status = 'publishing';
    setCheck(r);
    setCheckedAt(Date.now());
  };
  const update = () => { setUpdating(true); applyUpdate(check.live); };
  const pressDial = () => (check.status === 'new' ? update() : runCheck());

  useEffect(() => {
    runCheck();
    fetch(`/portal-guide.json?v=${Date.now()}`, { cache: 'no-store', credentials: 'omit' })
      .then((res) => (res.ok ? res.json() : null))
      .then((g) => setChanges(Array.isArray(g?.changes) ? g.changes.filter((c) => c?.text && !SECRETISH.test(c.text)).slice(0, 80) : []))
      .catch(() => setChanges([]));
    const tick = setInterval(() => setNow(Date.now()), 15000);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { clearInterval(tick); window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Remember what was shown, so next time only newer changes are "New for you".
  useEffect(() => {
    if (!changes?.length) return undefined;
    const remember = () => saveSeen(changes.map((c) => c.text));
    window.addEventListener('pagehide', remember);
    return () => { remember(); window.removeEventListener('pagehide', remember); };
  }, [changes]);

  // Keyboard: U checks or updates, / searches.
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)))) return;
      if (e.key === 'u' || e.key === 'U') { e.preventDefault(); if (check.status !== 'checking') pressDial(); }
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // re-bound each render so it sees the latest status

  const newSet = useMemo(() => (seen && changes ? new Set(changes.filter((c) => !seen.has(c.text)).map((c) => c.text)) : new Set()), [seen, changes]);
  const areaCount = useMemo(() => new Set((changes || []).map((c) => areaOf(c.text).key)).size, [changes]);
  const lastDay = changes?.[0]?.date;

  const ask = (text) => {
    const s = useAssistantStore.getState();
    if (s.streaming) { s.setPanelOpen(true); return; }
    s.newChat();
    s.setPanelOpen(true);
    s.send(`Explain this portal update in simple words: what changed, who it helps, and how I use it. Update: "${text}"`);
  };

  const back = currentUser?.token ? getRoleDashboardPath(currentUser.role) : '/login';
  const code = versionCode(runningScript());
  const built = fmt(builtAt());
  const [headline, sub] = HEADLINE[check.status] || HEADLINE.checking;
  const lastDayLabel = lastDay
    ? (() => {
      const d = new Date(`${lastDay}T12:00:00`); const t = new Date(); t.setHours(12, 0, 0, 0);
      const diff = Math.round((t - d) / 86400000);
      return diff <= 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
    })()
    : '—';

  const stats = [
    { label: 'Improvements', sub: 'in the last 4 months', value: changes ? changes.length : null },
    { label: 'New for you', sub: seen ? 'since your last visit' : 'welcome, first visit', value: changes ? newSet.size : null },
    { label: 'Areas improved', sub: 'across the portal', value: changes ? areaCount : null },
    { label: 'Last update', sub: lastDay ? 'published' : '', text: changes ? lastDayLabel : null },
  ];

  return (
    <Box minH="100vh" bg={pageBg}>
      {/* Hero */}
      <Box position="relative" bg={`linear-gradient(135deg, ${NAVY} 0%, ${NAVY_2} 100%)`} color="white" pb={{ base: 24, md: 28 }} overflow="hidden">
        <HeroBackdrop />
        <Box position="relative" maxW="1180px" mx="auto" px={{ base: 5, md: 8 }}>
          <Flex justify="space-between" align="center" py={5}>
            <Link as={RouterLink} to={back} fontSize="13px" color="whiteAlpha.800" display="inline-flex" alignItems="center" gap={1.5} _hover={{ color: 'white' }}>
              <FiArrowLeft /> {currentUser?.token ? 'Back to my dashboard' : 'Back to sign in'}
            </Link>
            <HStack spacing={2.5}>
              <Image src="/brand/te-desktop-logo.png" alt="" boxSize="28px" />
              <Text fontWeight="700" fontSize="14px" letterSpacing="0.02em">Trade Ethiopia</Text>
            </HStack>
          </Flex>

          <Flex align="center" gap={{ base: 8, md: 14 }} pt={{ base: 4, md: 10 }} direction={{ base: 'column', md: 'row' }} textAlign={{ base: 'center', md: 'left' }}>
            <VersionDial status={check.status} onPress={pressDial} busy={check.status === 'checking' || updating} />
            <Box flex="1" maxW="620px">
              <Text fontSize="12px" fontWeight="700" letterSpacing="0.18em" color={GOLD} textTransform="uppercase">About &amp; updates</Text>
              <MotionBox key={check.status} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
                <Text as="h1" fontFamily={SERIF} fontSize={{ base: '30px', md: '44px' }} lineHeight="1.12" fontWeight="700" mt={3}>{headline}</Text>
                <Text fontSize={{ base: '15px', md: '16.5px' }} color="whiteAlpha.800" mt={3} lineHeight="1.6">{sub}</Text>
              </MotionBox>
              <Flex gap={3} mt={7} wrap="wrap" justify={{ base: 'center', md: 'flex-start' }}>
                {check.status === 'new' ? (
                  <Button onClick={update} isLoading={updating} loadingText="Updating" leftIcon={<FiArrowDown />} bg={GOLD} color="white" _hover={{ bg: '#A97B1F' }} size="lg" borderRadius="10px" px={7}>
                    Update now
                  </Button>
                ) : (
                  <Button onClick={runCheck} isDisabled={check.status === 'checking'} leftIcon={<FiRefreshCw />} bg="white" color={NAVY} _hover={{ bg: '#F1E6CC' }} size="lg" borderRadius="10px" px={7}>
                    Check for updates
                  </Button>
                )}
                <Button onClick={() => timelineRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })} variant="outline" color="white" borderColor="whiteAlpha.500"
                  _hover={{ bg: 'whiteAlpha.100', borderColor: 'white' }} size="lg" borderRadius="10px">
                  See what&apos;s new
                </Button>
              </Flex>
              <HStack mt={5} spacing={3} fontSize="12.5px" color="whiteAlpha.700" justify={{ base: 'center', md: 'flex-start' }} wrap="wrap">
                <Text>{built ? `Version of ${built}` : 'Portal version'}{code ? ` · ${code}` : ''}</Text>
                {checkedAt && <Text>· Checked {ago(checkedAt, now)}</Text>}
                <HStack spacing={1} display={{ base: 'none', md: 'flex' }}><Text>· Press</Text><Kbd color={NAVY} fontSize="10px">U</Kbd></HStack>
              </HStack>
            </Box>
          </Flex>
        </Box>
      </Box>

      {/* Stats, overlapping the hero */}
      <Box maxW="1180px" mx="auto" px={{ base: 5, md: 8 }} mt={{ base: -16, md: -20 }} position="relative">
        <SimpleGrid columns={{ base: 2, md: 4 }} spacing={{ base: 3, md: 4 }}>
          {stats.map((s, i) => (
            <MotionBox key={s.label} bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="14px" p={{ base: 4, md: 5 }}
              boxShadow="0 14px 34px rgba(15,23,42,0.10)" borderTop={`3px solid ${GOLD}`}
              initial={reduce ? false : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.08, duration: 0.5 }}
              whileHover={reduce ? undefined : { y: -4, boxShadow: '0 20px 40px rgba(15,23,42,0.14)' }}>
              <Text fontSize="12px" color={subtle} fontWeight="600" textTransform="uppercase" letterSpacing="0.06em">{s.label}</Text>
              <Text fontFamily={SERIF} fontSize={{ base: '30px', md: '38px' }} fontWeight="700" color={title} lineHeight="1.1" mt={1}>
                {s.text !== undefined ? (s.text ?? '…') : s.value === null ? '…' : <CountUp value={s.value} />}
              </Text>
              <Text fontSize="12px" color={subtle} mt={1}>{s.sub}</Text>
            </MotionBox>
          ))}
        </SimpleGrid>
      </Box>

      {/* Timeline and side panel */}
      <Grid ref={timelineRef} maxW="1180px" mx="auto" px={{ base: 5, md: 8 }} py={{ base: 10, md: 14 }} gap={{ base: 8, lg: 10 }}
        templateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) 320px' }} scrollMarginTop="16px">
        <Box minW={0}>
          {changes === null
            ? <Text color={subtle}>Loading what&apos;s new…</Text>
            : <ChangeTimeline changes={changes} newSet={newSet} canAsk={canAsk} onAsk={ask} searchRef={searchRef} />}
        </Box>

        <VStack align="stretch" spacing={4} position={{ lg: 'sticky' }} top={{ lg: '24px' }} alignSelf="start">
          <Box bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="14px" p={5}>
            <Text fontWeight="700" color={title} mb={3}>Your setup</Text>
            <VStack align="stretch" spacing={3} fontSize="13.5px" color={body}>
              <HStack justify="space-between"><HStack><FiMonitor /><Text>Using</Text></HStack><Text fontWeight="600">{desktop ? 'Desktop app' : 'Web browser'}</Text></HStack>
              <HStack justify="space-between">
                <HStack>{online ? <FiWifi /> : <FiWifiOff />}<Text>Connection</Text></HStack>
                <HStack spacing={1.5}>
                  <MotionBox w="8px" h="8px" borderRadius="full" bg={online ? 'green.400' : 'red.400'}
                    animate={reduce || !online ? undefined : { opacity: [1, 0.35, 1] }} transition={{ duration: 2, repeat: Infinity }} />
                  <Text fontWeight="600">{online ? 'Online' : 'Offline'}</Text>
                </HStack>
              </HStack>
              <HStack justify="space-between"><HStack><FiZap /><Text>Automatic updates</Text></HStack><Text fontWeight="600" color="green.500">On</Text></HStack>
              <HStack justify="space-between"><HStack><FiCheck /><Text>Last checked</Text></HStack><Text fontWeight="600">{checkedAt ? ago(checkedAt, now) : '…'}</Text></HStack>
            </VStack>
          </Box>

          <Box bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="14px" p={5}>
            <Text fontWeight="700" color={title} mb={2}>Good to know</Text>
            <VStack align="stretch" spacing={2.5} fontSize="13px" color={body} lineHeight="1.55">
              <Text>The portal updates by itself within a few minutes of a new version, at a moment when you are not typing.</Text>
              {desktop
                ? <Text>The desktop app installs its own updates. To check now, right-click the Trade Ethiopia icon near the clock and choose <b>Check for updates</b>.</Text>
                : <Text>Want tasks to pop up even when the browser is closed? <Link as={RouterLink} to="/desktop-app" color={GOLD} fontWeight="600">Get the desktop app</Link>.</Text>}
              {canAsk && <Text>Not sure what a change means? Click it and the AI assistant explains it.</Text>}
            </VStack>
          </Box>

          <Box borderWidth="1px" borderStyle="dashed" borderColor={border} borderRadius="14px" p={4} fontSize="12.5px" color={subtle}>
            <Text fontWeight="600" mb={2}>Shortcuts</Text>
            <HStack justify="space-between"><Text>Check or update</Text><Kbd>U</Kbd></HStack>
            <HStack justify="space-between" mt={1.5}><Text>Search changes</Text><Kbd>/</Kbd></HStack>
            {canAsk && <HStack justify="space-between" mt={1.5}><Text>Open the assistant</Text><HStack spacing={1}><Kbd>Alt</Kbd><Text>+</Text><Kbd>A</Kbd></HStack></HStack>}
          </Box>
        </VStack>
      </Grid>
    </Box>
  );
}
