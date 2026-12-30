import React from 'react';
import { Box, Collapse, Flex, HStack, Icon, Text, useColorModeValue } from '@chakra-ui/react';
import { FiChevronDown } from 'react-icons/fi';

// Set by "Write today's stand-up" so My day opens with the stand-up unfolded.
export const OPEN_STANDUP_KEY = 'it-open-standup';

/** A card that stays folded to one line until the user opens it. */
export default function FoldCard({ title, icon, summary, isOpen, onToggle, children }) {
  const bg = useColorModeValue('white', 'gray.800');
  const border = useColorModeValue('gray.100', 'gray.700');
  const hover = useColorModeValue('gray.50', 'whiteAlpha.50');
  return (
    <Box bg={bg} border="1px solid" borderColor={border} borderRadius="2xl" boxShadow="xs" overflow="hidden">
      <Flex as="button" type="button" w="100%" textAlign="left" align="center" gap={3} px={4} py={3} _hover={{ bg: hover }} aria-expanded={isOpen} onClick={onToggle}>
        <HStack flex="1" minW={0} flexWrap="wrap">
          <Icon as={icon} color="#2d6a4f" />
          <Text fontWeight="800" fontSize="sm">{title}</Text>
          {summary}
        </HStack>
        <Icon as={FiChevronDown} transform={isOpen ? 'rotate(180deg)' : undefined} transition="transform 0.15s" />
      </Flex>
      <Collapse in={isOpen} animateOpacity unmountOnExit>
        <Box px={4} pb={4}>{children}</Box>
      </Collapse>
    </Box>
  );
}
