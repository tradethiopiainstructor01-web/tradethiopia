// Invites people on a Windows computer to install the desktop app, until they have used it once.
import { useEffect, useState } from 'react';
import { Box, Button, CloseButton, Divider, Flex, HStack, Image, Text, useColorModeValue } from '@chakra-ui/react';
import { FiDownload } from 'react-icons/fi';
import { useLocation } from 'react-router-dom';
import axios from '../services/axiosInstance';
import { useUserStore } from '../store/user';
import { isDesktopApp } from './isDesktopApp';

const LATER_DAYS = 3;
const HIDDEN_ON = ['/', '/login'];
const laterKey = (id) => `te-desktop-later:${id}`;
const installedKey = (id) => `te-desktop-installed:${id}`;

const onWindowsComputer = () => /Windows NT/i.test(navigator.userAgent) && !/Mobile|Tablet/i.test(navigator.userAgent);
const saidLater = (id) => Date.now() - Number(localStorage.getItem(laterKey(id)) || 0) < LATER_DAYS * 86400000;

const NAVY = '#0B2545';
const GOLD = '#C3922C';

export default function DesktopInstallPrompt() {
  const currentUser = useUserStore((s) => s.currentUser);
  const { pathname } = useLocation();
  const userId = currentUser?._id;
  const [downloadUrl, setDownloadUrl] = useState('');
  const [clicked, setClicked] = useState(false);

  const eligible = Boolean(userId && currentUser?.token) && !isDesktopApp() && onWindowsComputer() && !HIDDEN_ON.includes(pathname);

  useEffect(() => {
    setDownloadUrl('');
    setClicked(false);
    if (!eligible || localStorage.getItem(installedKey(userId)) === '1' || saidLater(userId)) return undefined;
    let active = true;
    axios.get('/notifications/desktop/status').then(({ data }) => {
      if (!active) return;
      if (data?.installed) localStorage.setItem(installedKey(userId), '1');
      else if (data?.downloadUrl) setDownloadUrl(data.downloadUrl);
    }).catch(() => {});
    return () => { active = false; };
  }, [eligible, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!eligible || !downloadUrl) return null;

  const later = () => {
    localStorage.setItem(laterKey(userId), String(Date.now()));
    setDownloadUrl('');
  };

  return <InviteCard downloadUrl={downloadUrl} clicked={clicked} onDownload={() => setClicked(true)} onLater={later} />;
}

// A quiet, classic card: light surface, thin gold rule, one clear action.
function InviteCard({ downloadUrl, clicked, onDownload, onLater }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const title = useColorModeValue(NAVY, 'white');
  const body = useColorModeValue('gray.600', 'gray.300');
  const subtle = useColorModeValue('gray.500', 'gray.400');
  const note = useColorModeValue('gray.50', 'whiteAlpha.100');

  return (
    <Box
      position="fixed" right={{ base: 3, md: 6 }} bottom={{ base: 3, md: 6 }} zIndex={1400}
      w="340px" maxW="calc(100vw - 24px)" bg={bg} borderWidth="1px" borderColor={border} borderRadius="10px"
      borderTop={`3px solid ${GOLD}`} boxShadow="0 12px 32px rgba(15, 23, 42, 0.14)"
      role="dialog" aria-label="Trade Ethiopia for Windows"
    >
      <Flex px={5} pt={4} pb={3} gap={3} align="center">
        <Image src="/brand/te-desktop-logo.png" alt="" boxSize="36px" flexShrink={0} />
        <Box flex={1} minW={0}>
          <Text fontSize="15px" fontWeight="700" color={title} lineHeight="1.3">Trade Ethiopia for Windows</Text>
          <Text fontSize="12px" color={subtle}>Desktop app · Free</Text>
        </Box>
        <CloseButton size="sm" color={subtle} onClick={onLater} aria-label="Not now" alignSelf="flex-start" mt={-1} mr={-2} />
      </Flex>

      <Box px={5} pb={4}>
        {clicked ? (
          <Text fontSize="13px" color={body} bg={note} borderRadius="6px" p={3} lineHeight="1.55">
            Open <b>TradeEthiopia-Setup.exe</b> from your downloads. If Windows says it protected your PC, choose <b>More info</b>, then <b>Run anyway</b>. Sign in with your usual account.
          </Text>
        ) : (
          <Text fontSize="13px" color={body} lineHeight="1.55">
            Receive new tasks the moment they are assigned, open them with one click, and stay signed in when your computer starts.
          </Text>
        )}
      </Box>

      {!clicked && (
        <>
          <Divider borderColor={border} />
          <HStack px={5} py={3} justify="flex-end" spacing={2}>
            <Button size="sm" variant="ghost" color={subtle} fontWeight="600" onClick={onLater}>Not now</Button>
            <Button
              as="a" href={downloadUrl} onClick={onDownload} size="sm" leftIcon={<FiDownload />}
              bg={NAVY} color="white" fontWeight="600" borderRadius="6px" px={4}
              _hover={{ bg: '#13345F' }} _active={{ bg: '#081B33' }}
            >
              Download
            </Button>
          </HStack>
        </>
      )}
    </Box>
  );
}
