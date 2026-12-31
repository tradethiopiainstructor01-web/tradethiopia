// Every pop-up message in the portal, in the style of a Telegram notification: a light card at
// the bottom right with the round logo, a bold title, the message, and a soft chime.
// It stays a few seconds (longer while the mouse is on it). Pass `sound: false` to toast() for silence.
import { useEffect } from 'react';
import { Box, CloseButton, Flex, Image, Text, useColorModeValue } from '@chakra-ui/react';
import { playNotifySound } from '../utils/notifySound';

const MARKS = {
  success: { color: '#16A34A', path: <polyline points="20 6 9 17 4 12" /> },
  error: { color: '#DC2626', path: <><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></> },
  warning: { color: '#D97706', path: <><line x1="12" y1="7" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></> },
  info: { color: '#2563EB', path: <><line x1="12" y1="11" x2="12" y2="17" /><line x1="12" y1="7" x2="12.01" y2="7" /></> },
  loading: { color: '#64748B', path: <circle cx="12" cy="12" r="3" /> },
};

export default function NotificationToast({ title, description, status = 'info', onClose, isClosable, sound }) {
  const mark = MARKS[status] || MARKS.info;
  const bg = useColorModeValue('white', '#1E293B');
  const border = useColorModeValue('rgba(15,23,42,0.08)', 'rgba(255,255,255,0.08)');
  const titleColor = useColorModeValue('#0F172A', 'white');
  const textColor = useColorModeValue('#475569', '#CBD5E1');
  const muted = useColorModeValue('#94A3B8', '#64748B');

  useEffect(() => {
    if (sound !== false && status !== 'loading') playNotifySound(status);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Box
      role={status === 'error' ? 'alert' : 'status'}
      bg={bg}
      borderWidth="1px"
      borderColor={border}
      borderRadius="14px"
      boxShadow="0 10px 30px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.06)"
      w="360px"
      maxW="calc(100vw - 24px)"
      px={3.5}
      py={3}
      my={1}
      sx={{ '&:hover .te-toast-close': { opacity: 1 } }}
    >
      <Flex align="center" gap={3}>
        <Box position="relative" flexShrink={0}>
          <Image src="/brand/te-desktop-logo.png" alt="" boxSize="42px" borderRadius="full" bg="#0B2545" objectFit="cover" />
          <Flex
            position="absolute" right="-2px" bottom="-2px" w="18px" h="18px" borderRadius="full"
            bg={mark.color} color="white" align="center" justify="center" border="2px solid" borderColor={bg}
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
              {mark.path}
            </svg>
          </Flex>
        </Box>

        <Box flex="1" minW={0}>
          <Flex align="baseline" gap={2}>
            <Text flex="1" minW={0} noOfLines={1} fontWeight="700" fontSize="14px" color={titleColor} lineHeight="1.3">
              {title || 'Trade Ethiopia'}
            </Text>
            <Text fontSize="11px" color={muted} flexShrink={0}>now</Text>
          </Flex>
          {description && (
            <Text fontSize="13px" color={textColor} mt="2px" lineHeight="1.4" noOfLines={2}>
              {description}
            </Text>
          )}
        </Box>

        {isClosable !== false && (
          <CloseButton
            className="te-toast-close"
            size="sm"
            color={muted}
            opacity={0.6}
            transition="opacity .15s"
            _hover={{ color: titleColor, bg: 'blackAlpha.50' }}
            onClick={onClose}
            alignSelf="flex-start"
            mt="-4px"
            mr="-6px"
            aria-label="Close"
          />
        )}
      </Flex>
    </Box>
  );
}
