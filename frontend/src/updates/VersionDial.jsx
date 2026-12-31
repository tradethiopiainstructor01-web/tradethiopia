// The big round dial on the About & updates page. Press it to check for updates;
// it spins while checking, draws a check when up to date, and becomes
// "Update now" when a new version is out. It leans toward the pointer.
import { useState } from 'react';
import { Box, Text } from '@chakra-ui/react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { FiArrowDown, FiRefreshCw, FiWifiOff } from 'react-icons/fi';

const MotionBox = motion(Box);
const GOLD = '#C3922C';
const GOLD_SOFT = '#E7C77F';
const R = 88;
const C = 2 * Math.PI * R;

const LOOK = {
  checking: { ring: GOLD_SOFT, label: 'Checking…', hint: '' },
  latest: { ring: GOLD, label: 'Up to date', hint: 'Press to check again' },
  new: { ring: '#63B3ED', label: 'Update now', hint: 'A new version is ready' },
  publishing: { ring: '#F6AD55', label: 'Almost ready', hint: 'Press to try again' },
  error: { ring: '#FC8181', label: 'Try again', hint: 'Could not reach the portal' },
  dev: { ring: '#A0AEC0', label: 'Development', hint: 'Always the latest code' },
};

export default function VersionDial({ status, onPress, busy }) {
  const reduce = useReducedMotion();
  const [ripples, setRipples] = useState([]);
  const look = LOOK[status] || LOOK.checking;

  // Lean toward the pointer.
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rotY = useSpring(useTransform(px, [-1, 1], [-14, 14]), { stiffness: 160, damping: 14 });
  const rotX = useSpring(useTransform(py, [-1, 1], [12, -12]), { stiffness: 160, damping: 14 });
  const move = (e) => {
    if (reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set(((e.clientX - r.left) / r.width) * 2 - 1);
    py.set(((e.clientY - r.top) / r.height) * 2 - 1);
  };
  const leave = () => { px.set(0); py.set(0); };

  const press = () => {
    if (busy) return;
    setRipples((l) => [...l.slice(-2), Date.now()]);
    onPress();
  };

  return (
    <Box style={{ perspective: 700 }} flexShrink={0}>
      <MotionBox
        as="button"
        type="button"
        onClick={press}
        onPointerMove={move}
        onPointerLeave={leave}
        aria-label={`${look.label}. ${look.hint}`}
        aria-busy={status === 'checking'}
        position="relative"
        w={{ base: '190px', md: '220px' }}
        h={{ base: '190px', md: '220px' }}
        borderRadius="full"
        cursor={busy ? 'progress' : 'pointer'}
        bg="radial-gradient(circle at 35% 30%, rgba(255,255,255,0.16), rgba(255,255,255,0.03) 60%)"
        border="1px solid rgba(255,255,255,0.14)"
        boxShadow="0 24px 60px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.15)"
        style={{ rotateX: rotX, rotateY: rotY, transformStyle: 'preserve-3d' }}
        whileHover={reduce ? undefined : { scale: 1.03 }}
        whileTap={reduce ? undefined : { scale: 0.96 }}
        _focusVisible={{ outline: `3px solid ${GOLD_SOFT}`, outlineOffset: '6px' }}
      >
        {/* Click ripples */}
        <AnimatePresence>
          {ripples.map((id) => (
            <MotionBox
              key={id}
              position="absolute" inset={0} borderRadius="full" border={`2px solid ${GOLD_SOFT}`} pointerEvents="none"
              initial={{ scale: 1, opacity: 0.7 }} animate={{ scale: 1.45, opacity: 0 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
              onAnimationComplete={() => setRipples((l) => l.filter((x) => x !== id))}
            />
          ))}
        </AnimatePresence>

        {/* Soft glow when an update waits */}
        {status === 'new' && !reduce && (
          <MotionBox position="absolute" inset="-14px" borderRadius="full" pointerEvents="none"
            boxShadow="0 0 0 0 rgba(99,179,237,0.55)"
            animate={{ boxShadow: ['0 0 0 0 rgba(99,179,237,0.45)', '0 0 0 22px rgba(99,179,237,0)'] }}
            transition={{ duration: 1.8, repeat: Infinity }} />
        )}

        <svg viewBox="0 0 200 200" width="100%" height="100%" style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
          {/* Hour marks, like a classic watch face */}
          {Array.from({ length: 60 }, (_, i) => {
            const a = (i / 60) * Math.PI * 2;
            const long = i % 5 === 0;
            const r1 = long ? 72 : 76;
            return (
              <line key={i} x1={100 + Math.sin(a) * r1} y1={100 - Math.cos(a) * r1} x2={100 + Math.sin(a) * 79} y2={100 - Math.cos(a) * 79}
                stroke="rgba(255,255,255,0.28)" strokeWidth={long ? 1.6 : 0.7} strokeLinecap="round" />
            );
          })}
          <circle cx="100" cy="100" r={R} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="6" />
          {status === 'checking' ? (
            <motion.circle cx="100" cy="100" r={R} fill="none" stroke={look.ring} strokeWidth="6" strokeLinecap="round"
              strokeDasharray={`${C * 0.22} ${C}`}
              style={{ originX: '50%', originY: '50%' }}
              animate={reduce ? undefined : { rotate: 360 }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }} />
          ) : (
            <motion.circle key={status} cx="100" cy="100" r={R} fill="none" stroke={look.ring} strokeWidth="6" strokeLinecap="round"
              transform="rotate(-90 100 100)"
              initial={{ pathLength: reduce ? 1 : 0 }} animate={{ pathLength: status === 'error' || status === 'publishing' ? 0.6 : 1 }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
          )}
          {status === 'latest' && (
            <motion.path d="M82 86 l12 12 l25 -27" fill="none" stroke={GOLD_SOFT} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"
              initial={{ pathLength: reduce ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.45, duration: 0.5, ease: 'easeOut' }} />
          )}
        </svg>

        <Box position="absolute" inset={0} display="flex" flexDirection="column" alignItems="center" pointerEvents="none" style={{ transform: 'translateZ(30px)' }}
          justifyContent={status === 'latest' ? 'flex-start' : 'center'} pt={status === 'latest' ? '55%' : 0}>
          <Box h="56px" display={status === 'latest' ? 'none' : 'flex'} alignItems="center" justifyContent="center" color="white" fontSize="30px">
            {status === 'new' && (
              <MotionBox animate={reduce ? undefined : { y: [0, 6, 0] }} transition={{ duration: 1.3, repeat: Infinity }}><FiArrowDown /></MotionBox>
            )}
            {(status === 'publishing') && <FiRefreshCw />}
            {status === 'error' && <FiWifiOff />}
          </Box>
          <Text color="white" fontWeight="700" fontSize={{ base: '17px', md: '19px' }} letterSpacing="0.01em" lineHeight="1.2">
            {look.label}
          </Text>
          {look.hint && <Text color="whiteAlpha.700" fontSize="11px" mt={0.5} maxW="70%" textAlign="center" lineHeight="1.3">{look.hint}</Text>}
        </Box>
      </MotionBox>
    </Box>
  );
}
