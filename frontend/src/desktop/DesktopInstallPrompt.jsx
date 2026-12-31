// Invites people on a Windows computer to install the desktop app, until they have used it once.
import { useEffect, useState } from 'react';
import { Box, Button, CloseButton, Flex, HStack, Image, Text, VStack } from '@chakra-ui/react';
import { FiBell, FiDownload, FiPower, FiZap } from 'react-icons/fi';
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

const POINTS = [
  { icon: FiZap, text: 'New tasks pop up the moment they are given' },
  { icon: FiBell, text: 'Click a notification to go straight to it' },
  { icon: FiPower, text: 'Starts with your computer, signed in' },
];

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

  return (
    <Box
      position="fixed" right={{ base: 3, md: 6 }} bottom={{ base: 3, md: 6 }} zIndex={1400}
      w="360px" maxW="calc(100vw - 24px)" borderRadius="16px" overflow="hidden"
      bgGradient="linear(160deg, #062a5e 0%, #001f4d 60%, #00163a 100%)" color="white"
      boxShadow="0 24px 60px rgba(0, 20, 60, 0.45)" borderTop="4px solid #C3922C"
      role="dialog" aria-label="Get the Trade Ethiopia desktop app"
    >
      <CloseButton position="absolute" top={2} right={2} size="sm" color="whiteAlpha.700" _hover={{ color: 'white', bg: 'whiteAlpha.200' }} onClick={later} aria-label="Not now" />
      <Flex p={5} pb={4} gap={4} align="center">
        <Image src="/brand/te-desktop-logo.png" alt="" boxSize="56px" flexShrink={0} filter="drop-shadow(0 6px 14px rgba(195,146,44,0.4))" />
        <Box pr={4}>
          <Text fontSize="11px" fontWeight="800" letterSpacing="1.5px" color="#E2B656" textTransform="uppercase">New · For Windows</Text>
          <Text fontSize="17px" fontWeight="800" lineHeight="1.25">Get the Trade Ethiopia desktop app</Text>
        </Box>
      </Flex>
      <VStack align="stretch" spacing={2} px={5} pb={4}>
        {POINTS.map(({ icon: Icon, text }) => (
          <HStack key={text} spacing={3} fontSize="13px" color="whiteAlpha.900">
            <Box as={Icon} color="#E2B656" flexShrink={0} />
            <Text>{text}</Text>
          </HStack>
        ))}
      </VStack>
      <Box px={5} pb={5}>
        {clicked ? (
          <Text fontSize="13px" color="whiteAlpha.900" bg="whiteAlpha.100" borderRadius="10px" p={3} lineHeight="1.5">
            Open <b>TradeEthiopia-Setup.exe</b> from your downloads. If Windows says it protected your PC, click <b>More info</b> → <b>Run anyway</b>. Then sign in with your usual account.
          </Text>
        ) : (
          <HStack spacing={2}>
            <Button
              as="a" href={downloadUrl} onClick={() => setClicked(true)} flex={1} leftIcon={<FiDownload />}
              bg="#C3922C" color="white" _hover={{ bg: '#b0821f' }} borderRadius="10px" fontWeight="800"
            >
              Download for Windows
            </Button>
            <Button variant="ghost" color="whiteAlpha.800" _hover={{ bg: 'whiteAlpha.200', color: 'white' }} borderRadius="10px" onClick={later}>
              Later
            </Button>
          </HStack>
        )}
      </Box>
    </Box>
  );
}
