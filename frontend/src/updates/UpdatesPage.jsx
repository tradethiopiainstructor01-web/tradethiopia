// "About & updates": the portal version running here, a button to check for a
// newer one and update at once, and what changed recently. Opened from the
// profile menu ("Check for updates") on every dashboard.
import { useEffect, useState } from 'react';
import { Box, Button, Divider, Flex, HStack, Image, Link, Spinner, Text, VStack, useColorModeValue } from '@chakra-ui/react';
import { FiArrowLeft, FiCheckCircle, FiDownloadCloud, FiRefreshCw, FiWifiOff } from 'react-icons/fi';
import { Link as RouterLink } from 'react-router-dom';
import { useUserStore } from '../store/user';
import { getRoleDashboardPath } from '../utils/dashboardAccess';
import { isDesktopApp } from '../desktop/isDesktopApp';
import { TRIED_KEY, applyUpdate, builtAt, checkNow, runningScript, versionCode } from './portalUpdate';

// Release notes that might mention secrets are left out.
const SECRETISH = /secret|password|passwd|token|api[ _-]?key|credential|\.env\b/i;

const NAVY = '#0B2545';
const GOLD = '#C3922C';

const fmt = (d) => {
  const t = d ? new Date(d) : null;
  return t && !Number.isNaN(t.getTime())
    ? t.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
};
const fmtDay = (d) => {
  const t = d ? new Date(`${d}T12:00:00`) : null;
  return t && !Number.isNaN(t.getTime()) ? t.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }) : d;
};

export default function UpdatesPage() {
  const currentUser = useUserStore((s) => s.currentUser);
  const [check, setCheck] = useState({ status: 'checking' });
  const [changes, setChanges] = useState(null);
  const [updating, setUpdating] = useState(false);

  const pageBg = useColorModeValue('#F5F7FA', 'gray.900');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const title = useColorModeValue(NAVY, 'white');
  const body = useColorModeValue('gray.600', 'gray.300');
  const subtle = useColorModeValue('gray.500', 'gray.400');
  const note = useColorModeValue('gray.50', 'whiteAlpha.100');

  const runCheck = async () => {
    setCheck({ status: 'checking' });
    const [r] = await Promise.all([checkNow(), new Promise((ok) => setTimeout(ok, 600))]);
    // Already reloaded for this version and still on the old one: it is still being published.
    if (r.status === 'new' && sessionStorage.getItem(TRIED_KEY) === r.live) r.status = 'publishing';
    setCheck(r);
  };

  useEffect(() => {
    runCheck();
    fetch(`/portal-guide.json?v=${Date.now()}`, { cache: 'no-store', credentials: 'omit' })
      .then((res) => (res.ok ? res.json() : null))
      .then((g) => setChanges(Array.isArray(g?.changes) ? g.changes.filter((c) => c?.text && !SECRETISH.test(c.text)).slice(0, 12) : []))
      .catch(() => setChanges([]));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const update = () => { setUpdating(true); applyUpdate(check.live); };

  const back = currentUser?.token ? getRoleDashboardPath(currentUser.role) : '/login';
  const code = versionCode(runningScript());
  const built = fmt(builtAt());

  const byDay = [];
  for (const c of changes || []) {
    const last = byDay[byDay.length - 1];
    if (last && last.date === c.date) last.items.push(c.text);
    else byDay.push({ date: c.date, items: [c.text] });
  }

  const STATUS = {
    checking: { icon: <Spinner size="sm" />, text: 'Checking for updates…', color: subtle },
    latest: { icon: <FiCheckCircle />, text: 'You have the newest version.', color: 'green.500' },
    new: { icon: <FiDownloadCloud />, text: 'A new version is ready.', color: 'blue.500' },
    publishing: { icon: <FiRefreshCw />, text: 'A new version is still being published. Try again in a few minutes.', color: 'orange.400' },
    error: { icon: <FiWifiOff />, text: 'Could not check right now. Check your internet connection and try again.', color: 'red.400' },
    dev: { icon: <FiCheckCircle />, text: 'This is a development copy; it always runs the latest code.', color: subtle },
  };
  const s = STATUS[check.status] || STATUS.checking;

  return (
    <Box minH="100vh" bg={pageBg} py={{ base: 8, md: 14 }} px={4}>
      <Box maxW="680px" mx="auto">
        <Link as={RouterLink} to={back} fontSize="13px" color={subtle} display="inline-flex" alignItems="center" gap={1} mb={6}>
          <FiArrowLeft /> {currentUser?.token ? 'Back to my dashboard' : 'Back to sign in'}
        </Link>

        <Box bg={cardBg} borderWidth="1px" borderColor={border} borderTop={`3px solid ${GOLD}`} borderRadius="10px" boxShadow="0 12px 32px rgba(15, 23, 42, 0.08)">
          <Flex px={{ base: 5, md: 8 }} pt={7} pb={5} gap={4} align="center">
            <Image src="/brand/te-desktop-logo.png" alt="" boxSize="52px" flexShrink={0} />
            <Box>
              <Text as="h1" fontSize="22px" fontWeight="700" color={title} lineHeight="1.25">About & updates</Text>
              <Text fontSize="13px" color={subtle}>
                Trade Ethiopia portal{built ? ` · Version of ${built}` : ''}{code ? ` · ${code}` : ''}
              </Text>
            </Box>
          </Flex>

          <Box px={{ base: 5, md: 8 }} pb={6}>
            <Flex bg={note} borderRadius="8px" p={4} gap={4} align={{ base: 'stretch', sm: 'center' }} direction={{ base: 'column', sm: 'row' }}>
              <HStack flex="1" spacing={3} color={s.color} role="status" aria-live="polite">
                <Box fontSize="20px" flexShrink={0}>{s.icon}</Box>
                <Text fontSize="14px" fontWeight="600">{s.text}</Text>
              </HStack>
              {check.status === 'new' ? (
                <Button size="sm" leftIcon={<FiDownloadCloud />} bg={NAVY} color="white" _hover={{ bg: '#13345F' }} onClick={update} isLoading={updating} loadingText="Updating" flexShrink={0}>
                  Update now
                </Button>
              ) : (
                <Button size="sm" variant="outline" leftIcon={<FiRefreshCw />} onClick={runCheck} isDisabled={check.status === 'checking'} flexShrink={0}>
                  Check for updates
                </Button>
              )}
            </Flex>
            <Text fontSize="12.5px" color={subtle} mt={3} lineHeight="1.6">
              The portal also updates by itself within a few minutes of a new version, at a moment when you are not typing.
              {check.status === 'new' ? ' Updating reloads the page; save anything you are writing first.' : ''}
            </Text>

            {isDesktopApp() && (
              <Text fontSize="12.5px" color={subtle} mt={2} lineHeight="1.6">
                <b>Desktop app:</b> the app installs its own updates. To check now, right-click the Trade Ethiopia icon near the clock and choose <i>Check for updates</i>.
              </Text>
            )}
          </Box>

          <Divider borderColor={border} />

          <Box px={{ base: 5, md: 8 }} py={6}>
            <Text fontSize="15px" fontWeight="700" color={title} mb={3}>What&apos;s new</Text>
            {changes === null && <HStack color={subtle} fontSize="14px"><Spinner size="sm" /><Text>Loading…</Text></HStack>}
            {changes && !byDay.length && <Text fontSize="14px" color={subtle}>No recent changes to show.</Text>}
            <VStack align="stretch" spacing={4}>
              {byDay.map((d) => (
                <Box key={d.date}>
                  <Text fontSize="12px" fontWeight="600" color={subtle} textTransform="uppercase" letterSpacing="0.04em" mb={1.5}>{fmtDay(d.date)}</Text>
                  <VStack align="stretch" spacing={1.5}>
                    {d.items.map((t) => (
                      <HStack key={t} align="flex-start" spacing={3} fontSize="14px" color={body}>
                        <Box w="6px" h="6px" mt="8px" borderRadius="full" bg={GOLD} flexShrink={0} />
                        <Text>{t}</Text>
                      </HStack>
                    ))}
                  </VStack>
                </Box>
              ))}
            </VStack>
            <Text fontSize="12.5px" color={subtle} mt={5}>
              Questions about a new feature? Ask the AI assistant (Alt+A), if it is turned on for you.
            </Text>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
