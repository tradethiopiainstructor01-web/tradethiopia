// The "Desktop app" page: the download for every system, the one for this computer first.
// Open to everyone (it is linked from the login page); it holds no personal data.
import { useEffect, useState } from 'react';
import { Box, Button, Divider, Flex, HStack, Image, Link, Spinner, Text, VStack, useColorModeValue } from '@chakra-ui/react';
import { FiArrowLeft, FiDownload, FiMonitor } from 'react-icons/fi';
import { Link as RouterLink } from 'react-router-dom';
import axios from '../services/axiosInstance';
import { useUserStore } from '../store/user';
import { getRoleDashboardPath } from '../utils/dashboardAccess';
import InstallSteps from './InstallSteps';
import UbuntuInstallGuide from './UbuntuInstallGuide';
import { detectDesktopOs, FILES } from './desktopOs.mjs';
import { isDesktopApp } from './isDesktopApp';

const NAVY = '#0B2545';
const GOLD = '#C3922C';

const SYSTEMS = [
  { key: 'windows', os: 'windows', name: 'Windows', detail: 'Windows 10 and 11', file: FILES.windows },
  { key: 'deb', os: 'linux', name: 'Ubuntu', detail: 'Ubuntu 22.04 or newer, Debian, Linux Mint', file: FILES.deb },
  { key: 'appimage', os: 'linux', name: 'Other Linux', detail: 'Any 64-bit Linux, runs without installing', file: FILES.appimage },
];

const FEATURES = [
  'New tasks appear the moment they are assigned; urgent ones come to the front.',
  'Click a notification to go straight to the task.',
  'Starts with your computer, already signed in, and keeps working without internet.',
  'Updates itself when a new version is out.',
];

export default function DesktopAppPage() {
  const currentUser = useUserStore((s) => s.currentUser);
  const [downloads, setDownloads] = useState(null);
  const [chosen, setChosen] = useState('');
  const os = detectDesktopOs(typeof navigator === 'undefined' ? '' : navigator.userAgent);

  const pageBg = useColorModeValue('#F5F7FA', 'gray.900');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const title = useColorModeValue(NAVY, 'white');
  const body = useColorModeValue('gray.600', 'gray.300');
  const subtle = useColorModeValue('gray.500', 'gray.400');
  const note = useColorModeValue('gray.50', 'whiteAlpha.100');

  useEffect(() => {
    axios.get('/notifications/desktop/downloads')
      .then(({ data }) => setDownloads(data?.downloads || {}))
      .catch(() => setDownloads({}));
  }, []);

  // This computer's system first; Ubuntu users see the .deb before the AppImage.
  const ordered = [...SYSTEMS].sort((a, b) => Number(b.os === os) - Number(a.os === os));
  const primary = ordered.find((s) => s.os === os && downloads?.[s.key]);
  const others = ordered.filter((s) => s !== primary);
  const back = currentUser?.token ? getRoleDashboardPath(currentUser.role) : '/login';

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
              <Text fontSize="22px" fontWeight="700" color={title} lineHeight="1.25">Trade Ethiopia desktop app</Text>
              <Text fontSize="13px" color={subtle}>Free · For Windows and Ubuntu</Text>
            </Box>
          </Flex>

          <VStack align="stretch" spacing={2} px={{ base: 5, md: 8 }} pb={6}>
            {FEATURES.map((f) => (
              <HStack key={f} align="flex-start" spacing={3} fontSize="14px" color={body}>
                <Box w="6px" h="6px" mt="8px" borderRadius="full" bg={GOLD} flexShrink={0} />
                <Text>{f}</Text>
              </HStack>
            ))}
          </VStack>

          <Divider borderColor={border} />

          <Box px={{ base: 5, md: 8 }} py={6}>
            {isDesktopApp() && (
              <Text fontSize="14px" color={body}>You are using the desktop app now. It updates itself, so there is nothing to download.</Text>
            )}
            {!isDesktopApp() && downloads === null && <HStack color={subtle} fontSize="14px"><Spinner size="sm" /><Text>Finding the right download…</Text></HStack>}

            {!isDesktopApp() && downloads && primary && (
              <Box>
                <Text fontSize="12px" fontWeight="700" letterSpacing="1px" textTransform="uppercase" color={subtle} mb={2}>For this computer</Text>
                <Flex align={{ base: 'stretch', sm: 'center' }} direction={{ base: 'column', sm: 'row' }} gap={4} justify="space-between">
                  <Box>
                    <Text fontSize="16px" fontWeight="700" color={title}>{primary.name}</Text>
                    <Text fontSize="13px" color={subtle}>{primary.detail}</Text>
                  </Box>
                  <Button
                    as="a" href={downloads[primary.key]} onClick={() => setChosen(primary.file)} leftIcon={<FiDownload />}
                    bg={NAVY} color="white" fontWeight="600" borderRadius="6px" px={6} _hover={{ bg: '#13345F' }} _active={{ bg: '#081B33' }}
                  >
                    Download
                  </Button>
                </Flex>
              </Box>
            )}

            {!isDesktopApp() && downloads && !primary && (
              <HStack spacing={3} color={body} fontSize="14px" align="flex-start">
                <Box as={FiMonitor} mt="3px" flexShrink={0} />
                <Text>The desktop app is for Windows and Ubuntu computers. On this device, keep using the website — open it on your work computer to install the app.</Text>
              </HStack>
            )}

            {chosen && (
              <Text fontSize="13px" color={body} bg={note} borderRadius="6px" p={3} mt={4} lineHeight="1.6">
                <InstallSteps file={chosen} />
              </Text>
            )}
          </Box>

          {!isDesktopApp() && downloads && (
            <>
              <Divider borderColor={border} />
              <Box px={{ base: 5, md: 8 }} py={5}>
                <Text fontSize="12px" fontWeight="700" letterSpacing="1px" textTransform="uppercase" color={subtle} mb={3}>
                  {primary ? 'Other systems' : 'Downloads'}
                </Text>
                <VStack align="stretch" spacing={3}>
                  {others.map((s) => (
                    <Flex key={s.key} justify="space-between" align="center" gap={3}>
                      <Box minW={0}>
                        <Text fontSize="14px" fontWeight="600" color={title}>{s.name}</Text>
                        <Text fontSize="12px" color={subtle}>{s.detail}</Text>
                      </Box>
                      {downloads[s.key] ? (
                        <Button as="a" href={downloads[s.key]} onClick={() => setChosen(s.file)} size="sm" variant="outline" leftIcon={<FiDownload />} fontWeight="600" borderRadius="6px">
                          Download
                        </Button>
                      ) : (
                        <Text fontSize="12px" color={subtle}>Coming soon</Text>
                      )}
                    </Flex>
                  ))}
                </VStack>
              </Box>
            </>
          )}

          {!isDesktopApp() && downloads?.deb && (
            <>
              <Divider borderColor={border} />
              <Box px={{ base: 5, md: 8 }} py={5}>
                <UbuntuInstallGuide startOpen={os === 'linux'} />
              </Box>
            </>
          )}
        </Box>

        <Text fontSize="12px" color={subtle} textAlign="center" mt={5}>
          The installer is not code-signed yet, so Windows may ask you to confirm the first time. It is safe: it comes from Trade Ethiopia&apos;s own release page.
        </Text>
      </Box>
    </Box>
  );
}
