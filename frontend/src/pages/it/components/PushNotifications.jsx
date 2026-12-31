import React, { useEffect, useState } from 'react';
import { Box, Button, Flex, HStack, Icon, IconButton, Text, useColorModeValue, useToast } from '@chakra-ui/react';
import { FiBell, FiX } from 'react-icons/fi';
import { useUserStore } from '../../../store/user';
import { getPushState, turnPushOff, turnPushOn } from '../utils/pushNotifications';
import { isDesktopApp } from '../../../desktop/isDesktopApp';

const TEXT = {
  on: 'On for this device. You will see new tasks even when the website is closed.',
  off: 'See new tasks on this device even when the website is closed.',
  blocked: 'Blocked in this browser. Click the icon next to the website address, allow notifications, then reload the page.',
  unsupported: 'This browser cannot show notifications. Use Chrome, Edge or Firefox on a computer or Android phone.',
};

/** `banner`: a one-line invitation, only while notifications are off. Otherwise the full setting. */
export default function PushNotifications({ banner = false }) {
  const toast = useToast();
  const currentUser = useUserStore((s) => s.currentUser);
  const bg = useColorModeValue('green.50', 'rgba(45,106,79,0.22)');
  const cardBg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.200', 'gray.700');
  const muted = useColorModeValue('gray.600', 'gray.400');
  const hideKey = `it-push-later:${currentUser?._id}`;
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(() => sessionStorage.getItem(hideKey) === '1');

  useEffect(() => {
    if (!currentUser?._id || !currentUser?.token) return undefined;
    let active = true;
    getPushState(currentUser).catch(() => 'off').then((s) => { if (active) setState(s); });
    return () => { active = false; };
  }, [currentUser?._id, currentUser?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = async (action) => {
    setBusy(true);
    try {
      setState(await action(currentUser));
    } catch (error) {
      toast({ status: 'error', title: 'Could not change notifications', description: error?.response?.data?.message || (error?.response ? 'The server could not save this device.' : error?.name === 'NotAllowedError' ? 'This browser refused. Allow notifications for this site, then try again.' : 'Check your connection and try again.'), duration: 5000 });
    } finally {
      setBusy(false);
    }
  };

  // The desktop app shows its own notifications.
  if (isDesktopApp() || !state || (banner && (state !== 'off' || hidden))) return null;

  return (
    <Flex align="center" gap={3} bg={banner ? bg : cardBg} border="1px solid" borderColor={border} borderRadius="xl" px={4} py={banner ? 2 : 4} mb={banner ? 4 : 0}>
      <Icon as={FiBell} color="#2d6a4f" _dark={{ color: 'green.300' }} />
      <Box flex="1">
        {!banner && <Text fontSize="sm" fontWeight="800">Task notifications</Text>}
        <Text fontSize="13px" color={banner ? undefined : muted}>{TEXT[state]}</Text>
      </Box>
      <HStack spacing={1} flexShrink={0}>
        {state === 'off' && <Button size="sm" colorScheme="green" isLoading={busy} onClick={() => change(turnPushOn)}>Turn on</Button>}
        {state === 'on' && <Button size="sm" variant="outline" isLoading={busy} onClick={() => change(turnPushOff)}>Turn off</Button>}
        {banner && <IconButton size="sm" variant="ghost" icon={<FiX />} aria-label="Not now" onClick={() => { sessionStorage.setItem(hideKey, '1'); setHidden(true); }} />}
      </HStack>
    </Flex>
  );
}
