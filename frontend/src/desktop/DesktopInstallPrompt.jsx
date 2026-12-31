// Invites people on a Windows or Ubuntu computer to install the desktop app made for it.
// - A card, until the person has used the app once ("Not now" hides it for 3 days).
// - Otherwise a small round "Desktop app" button in the corner that opens the Desktop
//   app page (/desktop-app) with every download.
// - Nothing at all once the person has the app (it checked in within the last 30 days).
//   The Desktop app page stays reachable from the login page, for another computer.
import { useEffect, useState } from 'react';
import { Box, Button, CloseButton, Divider, Flex, HStack, IconButton, Image, Text, Tooltip, useColorModeValue } from '@chakra-ui/react';
import { FiDownload, FiMonitor } from 'react-icons/fi';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import axios from '../services/axiosInstance';
import { useUserStore } from '../store/user';
import { isDesktopApp } from './isDesktopApp';
import { detectDesktopOs, offerFor } from './desktopOs.mjs';
import InstallSteps from './InstallSteps';

const LATER_DAYS = 3;
const HIDDEN_ON = ['/', '/login', '/desktop-app'];
const laterKey = (id) => `te-desktop-later:${id}`;
const installedKey = (id) => `te-desktop-installed:${id}`;

const saidLater = (id) => Date.now() - Number(localStorage.getItem(laterKey(id)) || 0) < LATER_DAYS * 86400000;

const NAVY = '#0B2545';
const GOLD = '#C3922C';

export default function DesktopInstallPrompt() {
  const currentUser = useUserStore((s) => s.currentUser);
  const { pathname } = useLocation();
  const userId = currentUser?._id;
  const [offer, setOffer] = useState(null);
  const [showCard, setShowCard] = useState(false);
  const [clicked, setClicked] = useState('');

  const os = detectDesktopOs(typeof navigator === 'undefined' ? '' : navigator.userAgent);
  const eligible = Boolean(userId && currentUser?.token) && !isDesktopApp() && Boolean(os) && !HIDDEN_ON.includes(pathname);

  useEffect(() => {
    setOffer(null);
    setShowCard(false);
    setClicked('');
    if (!eligible) return undefined;
    let active = true;
    axios.get('/notifications/desktop/status').then(({ data }) => {
      if (!active) return;
      if (data?.installed) {
        // Already has the app: no card and no button.
        localStorage.setItem(installedKey(userId), '1');
        return;
      }
      const found = offerFor(os, data?.downloads || { windows: data?.downloadUrl });
      setOffer(found);
      setShowCard(Boolean(found) && localStorage.getItem(installedKey(userId)) !== '1' && !saidLater(userId));
    }).catch(() => {});
    return () => { active = false; };
  }, [eligible, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!eligible || !offer) return null;

  const later = () => {
    localStorage.setItem(laterKey(userId), String(Date.now()));
    setShowCard(false);
  };

  return showCard
    ? <InviteCard offer={offer} clicked={clicked} onDownload={setClicked} onLater={later} />
    : <DesktopAppButton name={offer.name} />;
}

// Until the app is installed: opens the page with every download.
function DesktopAppButton({ name }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.600');
  const color = useColorModeValue(NAVY, 'gray.100');
  return (
    <Tooltip label={`Get the desktop app for ${name}`} placement="left" hasArrow>
      <IconButton
        as={RouterLink} to="/desktop-app" aria-label={`Get the desktop app for ${name}`} icon={<FiMonitor />}
        position="fixed" right={{ base: 3, md: 6 }} bottom={{ base: 3, md: 6 }} zIndex={1300}
        size="md" isRound bg={bg} color={color} borderWidth="1px" borderColor={border}
        boxShadow="0 6px 18px rgba(15, 23, 42, 0.14)" opacity={0.85}
        _hover={{ opacity: 1, borderColor: GOLD, transform: 'translateY(-1px)' }} transition="all .15s"
      />
    </Tooltip>
  );
}

// A quiet, classic card: light surface, thin gold rule, one clear action.
function InviteCard({ offer, clicked, onDownload, onLater }) {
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
      role="dialog" aria-label={`Trade Ethiopia for ${offer.name}`}
    >
      <Flex px={5} pt={4} pb={3} gap={3} align="center">
        <Image src="/brand/te-desktop-logo.png" alt="" boxSize="36px" flexShrink={0} />
        <Box flex={1} minW={0}>
          <Text fontSize="15px" fontWeight="700" color={title} lineHeight="1.3">Trade Ethiopia for {offer.name}</Text>
          <Text fontSize="12px" color={subtle}>Desktop app · Free</Text>
        </Box>
        <CloseButton size="sm" color={subtle} onClick={onLater} aria-label="Not now" alignSelf="flex-start" mt={-1} mr={-2} />
      </Flex>

      <Box px={5} pb={4}>
        {clicked ? (
          <Text fontSize="13px" color={body} bg={note} borderRadius="6px" p={3} lineHeight="1.55">
            <InstallSteps file={clicked} />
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
            {offer.alternative && (
              <Button as="a" href={offer.alternative} onClick={() => onDownload('TradeEthiopia-x86_64.AppImage')} size="sm" variant="link" color={subtle} fontWeight="500" fontSize="12px" mr="auto">
                Other Linux? AppImage
              </Button>
            )}
            <Button size="sm" variant="ghost" color={subtle} fontWeight="600" onClick={onLater}>Not now</Button>
            <Button
              as="a" href={offer.url} onClick={() => onDownload(offer.file)} size="sm" leftIcon={<FiDownload />}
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
