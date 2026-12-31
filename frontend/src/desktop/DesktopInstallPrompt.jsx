// Invites people on a Windows or Ubuntu computer to install the desktop app made for it,
// until they have used it once.
import { useEffect, useState } from 'react';
import { Box, Button, CloseButton, Divider, Flex, HStack, Image, Text, useColorModeValue } from '@chakra-ui/react';
import { FiDownload } from 'react-icons/fi';
import { useLocation } from 'react-router-dom';
import axios from '../services/axiosInstance';
import { useUserStore } from '../store/user';
import { isDesktopApp } from './isDesktopApp';
import { detectDesktopOs, offerFor } from './desktopOs.mjs';

const LATER_DAYS = 3;
const HIDDEN_ON = ['/', '/login'];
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
  const [clicked, setClicked] = useState('');

  const os = detectDesktopOs(typeof navigator === 'undefined' ? '' : navigator.userAgent);
  const eligible = Boolean(userId && currentUser?.token) && !isDesktopApp() && Boolean(os) && !HIDDEN_ON.includes(pathname);

  useEffect(() => {
    setOffer(null);
    setClicked('');
    if (!eligible || localStorage.getItem(installedKey(userId)) === '1' || saidLater(userId)) return undefined;
    let active = true;
    axios.get('/notifications/desktop/status').then(({ data }) => {
      if (!active) return;
      if (data?.installed) localStorage.setItem(installedKey(userId), '1');
      else setOffer(offerFor(os, data?.downloads || { windows: data?.downloadUrl }));
    }).catch(() => {});
    return () => { active = false; };
  }, [eligible, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!eligible || !offer) return null;

  const later = () => {
    localStorage.setItem(laterKey(userId), String(Date.now()));
    setOffer(null);
  };

  return <InviteCard offer={offer} clicked={clicked} onDownload={setClicked} onLater={later} />;
}

// A quiet, classic card: light surface, thin gold rule, one clear action.
// What to do after the download, for the file that was chosen.
function AfterDownload({ file }) {
  if (file.endsWith('.exe')) {
    return <>Open <b>{file}</b> from your downloads. If Windows says it protected your PC, choose <b>More info</b>, then <b>Run anyway</b>. Sign in with your usual account.</>;
  }
  if (file.endsWith('.deb')) {
    return <>Open <b>{file}</b> from your Downloads folder and choose <b>Install</b> in the App Center. Or, in a terminal: <code>sudo apt install ./Downloads/{file}</code>. Then open <b>Trade Ethiopia</b> from your apps and sign in.</>;
  }
  return <>Right-click <b>{file}</b> in your Downloads folder, choose <b>Properties</b>, turn on <b>Allow executing file as program</b>, then open it and sign in.</>;
}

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
            <AfterDownload file={clicked} />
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
