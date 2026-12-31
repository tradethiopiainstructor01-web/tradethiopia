// Navy hero background shared by the About & updates and Desktop app pages:
// a faint dot grid, slow dashed rings and a warm gold glow.
import { Box } from '@chakra-ui/react';
import { motion, useReducedMotion } from 'framer-motion';

const MotionBox = motion(Box);

// Slow, faint rings behind the hero: a quiet sense of motion.
export default function HeroBackdrop() {
  const reduce = useReducedMotion();
  return (
    <Box position="absolute" inset={0} overflow="hidden" pointerEvents="none" aria-hidden="true">
      <Box position="absolute" inset={0} opacity={0.5}
        bgImage="radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)" bgSize="22px 22px" />
      {[520, 760, 1000].map((size, i) => (
        <MotionBox key={size} position="absolute" left={{ base: '-40%', md: '-6%' }} top="50%" w={`${size}px`} h={`${size}px`} mt={`-${size / 2}px`}
          borderRadius="full" border="1px dashed rgba(195,146,44,0.22)"
          animate={reduce ? undefined : { rotate: i % 2 ? -360 : 360 }} transition={{ duration: 120 + i * 40, repeat: Infinity, ease: 'linear' }} />
      ))}
      <Box position="absolute" right="-120px" top="-160px" w="420px" h="420px" borderRadius="full"
        bg="radial-gradient(circle, rgba(195,146,44,0.25), transparent 65%)" />
    </Box>
  );
}

