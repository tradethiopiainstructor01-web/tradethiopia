// Step-by-step install for Ubuntu, with the mouse only (no terminal).
// Open by itself on Ubuntu computers; folded away on others.
import { useState } from 'react';
import { Box, Collapse, Flex, HStack, Text, VStack, useColorModeValue } from '@chakra-ui/react';
import { FiChevronDown, FiChevronUp } from 'react-icons/fi';
import { FILES } from './desktopOs.mjs';

const GOLD = '#C3922C';

const STEPS = [
  <>Click <b>Download</b> next to Ubuntu above. The file <b>{FILES.deb}</b> is saved to your <b>Downloads</b> folder.</>,
  <>Open the <b>Files</b> app and go to <b>Downloads</b>.</>,
  <><b>Double-click</b> {FILES.deb}. The <b>App Center</b> opens.</>,
  <>Click <b>Install</b> and type your computer password when asked.</>,
  <>Open <b>Trade Ethiopia</b> from your apps (press the <b>Super</b> key and type “Trade”). Sign in with your usual account.</>,
];

export default function UbuntuInstallGuide({ startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  const body = useColorModeValue('gray.600', 'gray.300');
  const subtle = useColorModeValue('gray.500', 'gray.400');
  const numBg = useColorModeValue('#FBF5E9', 'whiteAlpha.200');
  const note = useColorModeValue('gray.50', 'whiteAlpha.100');

  return (
    <Box>
      <Flex
        as="button" type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        w="100%" justify="space-between" align="center" textAlign="left"
      >
        <Text fontSize="12px" fontWeight="700" letterSpacing="1px" textTransform="uppercase" color={subtle}>
          Installing on Ubuntu
        </Text>
        <Box as={open ? FiChevronUp : FiChevronDown} color={subtle} />
      </Flex>

      <Collapse in={open} animateOpacity>
        <VStack as="ol" align="stretch" spacing={3} mt={4} listStyleType="none">
          {STEPS.map((step, i) => (
            <HStack as="li" key={i} align="flex-start" spacing={3} fontSize="14px" color={body}>
              <Flex
                w="24px" h="24px" flexShrink={0} borderRadius="full" bg={numBg} color={GOLD}
                align="center" justify="center" fontSize="12px" fontWeight="700"
              >
                {i + 1}
              </Flex>
              <Text pt="2px" lineHeight="1.55">{step}</Text>
            </HStack>
          ))}
        </VStack>

        <Box bg={note} borderRadius="6px" p={3} mt={4} fontSize="13px" color={body} lineHeight="1.6">
          <Text>
            <b>Opens in Archive Manager instead?</b> Right-click the file, choose{' '}
            <b>Open With</b>, then <b>App Center</b> (on older Ubuntu: <b>Software Install</b>).
          </Text>
          <Text mt={2}>You only do this once. After that the app updates itself.</Text>
        </Box>

        <Text fontSize="12px" color={subtle} mt={3}>
          Prefer the terminal? <code>sudo apt install ./Downloads/{FILES.deb}</code>
        </Text>
      </Collapse>
    </Box>
  );
}
