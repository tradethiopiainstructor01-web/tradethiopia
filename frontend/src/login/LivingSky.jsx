// The login page's background: Ethiopian highlands under a sky that follows the
// time of day. Hills shift with the pointer, stars come out at night, golden
// Adey Abeba petals drift by, and the sun hides while a password is typed.
// Drawn in code: there is no image to load.
import { useEffect } from 'react';
import { Box } from '@chakra-ui/react';
import { keyframes } from '@emotion/react';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';

const SKY = {
  morning: { top: '#8FB4D9', mid: '#F6D9A8', low: '#F2A65A', orb: '#FFD27A', x: 700, y: 455, hills: ['#D8B48C', '#A98F86', '#54678A', '#0B2545'] },
  day: { top: '#4E94D0', mid: '#A9D3EE', low: '#F3EBD2', orb: '#FFE08A', x: 730, y: 165, hills: ['#A9BFC4', '#7C9C97', '#3F6A74', '#0F3350'] },
  evening: { top: '#2C2F66', mid: '#B4506A', low: '#F59A4C', orb: '#FFB35C', x: 700, y: 480, hills: ['#9A5F6E', '#6B4766', '#3A3560', '#101F42'] },
  night: { top: '#050F24', mid: '#0B2545', low: '#28487A', orb: '#F3EBD2', x: 730, y: 180, hills: ['#2B4570', '#1C355E', '#112748', '#071730'] },
};

const HILLS = [
  'M-60 690 L90 610 L210 648 L330 560 L480 572 L590 640 L740 552 L900 566 L1010 630 L1140 540 L1300 558 L1500 640 V940 H-60 Z',
  'M-60 730 Q140 620 340 700 T680 684 T1010 712 T1290 654 T1500 700 V940 H-60 Z',
  'M-60 790 Q200 690 440 770 T860 760 T1210 742 T1500 782 V940 H-60 Z',
  'M-60 850 Q240 772 540 832 T1040 822 T1500 842 V940 H-60 Z',
];

// Fixed, so the stars do not jump when the page redraws.
const STARS = Array.from({ length: 70 }, (_, i) => ({ x: (i * 197) % 1440, y: (i * 83) % 500, r: 0.7 + (i % 4) * 0.4, d: (i % 7) * 0.6 }));
const PETALS = [[4, 18, 15, 0], [16, 22, 18, 3], [28, 15, 13, 7], [41, 19, 16, 1], [58, 17, 14, 5], [72, 24, 19, 2], [85, 16, 12, 8], [94, 20, 17, 4]];

const fall = keyframes`
  0% { transform: translate(0, -40px) rotate(0); opacity: 0; }
  15%, 80% { opacity: 0.85; }
  100% { transform: translate(80px, 105vh) rotate(360deg); opacity: 0; }`;
const twinkle = keyframes`0%, 100% { opacity: 0.25; } 50% { opacity: 1; }`;

const Acacia = ({ x, y, s }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-2 4 L-3 -34 L-22 -52 L-20 -54 L-2 -40 L0 -56 L3 -56 L3 -40 L20 -55 L22 -53 L4 -33 L4 4 Z" />
    <ellipse cx="0" cy="-60" rx="42" ry="8" /><ellipse cx="-18" cy="-55" rx="24" ry="6" /><ellipse cx="20" cy="-56" rx="22" ry="6" />
  </g>
);

export default function LivingSky({ phase, hiding, calm }) {
  const still = useReducedMotion();
  const reduce = still || calm; // calm: nothing moves while a 3D design is being prepared
  const sky = SKY[phase];
  const pointer = useMotionValue(0);
  const drift = useSpring(pointer, { stiffness: 50, damping: 18 });
  const far = useTransform(drift, [-1, 1], [8, -8]);
  const mid = useTransform(drift, [-1, 1], [18, -18]);
  const near = useTransform(drift, [-1, 1], [34, -34]);

  useEffect(() => {
    if (reduce) return undefined;
    const move = (e) => pointer.set((e.clientX / window.innerWidth) * 2 - 1);
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [pointer, reduce]);

  const fade = { transition: reduce ? 'none' : 'fill 1.4s ease, opacity 1.4s ease' };
  return (
    <Box position="absolute" inset={0} overflow="hidden" pointerEvents="none" aria-hidden="true">
      <svg viewBox="0 0 1440 900" width="100%" height="100%" preserveAspectRatio="xMidYMax slice" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          {Object.entries(SKY).map(([k, s]) => (
            <linearGradient key={k} id={`login-sky-${k}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={s.top} /><stop offset="0.45" stopColor={s.mid} /><stop offset="0.78" stopColor={s.low} />
            </linearGradient>
          ))}
          <radialGradient id="login-glow"><stop offset="0" stopColor={sky.orb} stopOpacity="0.6" /><stop offset="1" stopColor={sky.orb} stopOpacity="0" /></radialGradient>
        </defs>
        {Object.keys(SKY).map((k) => <rect key={k} width="1440" height="900" fill={`url(#login-sky-${k})`} style={{ ...fade, opacity: k === phase ? 1 : 0 }} />)}

        <g fill="#fff" style={{ ...fade, opacity: phase === 'night' ? 1 : 0 }}>
          {STARS.map((s) => (
            <Box as="circle" key={`${s.x}-${s.y}`} cx={s.x} cy={s.y} r={s.r} opacity={0.7} animation={reduce ? undefined : `${twinkle} 4s ease-in-out ${s.d}s infinite`} />
          ))}
        </g>

        <motion.g initial={false} animate={{ x: sky.x, y: hiding ? 800 : sky.y }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 45, damping: 14 }}>
          <circle r="230" fill="url(#login-glow)" />
          <circle r="58" fill={sky.orb} style={fade} />
          <g fill="#D9CFB4" style={{ ...fade, opacity: phase === 'night' ? 0.7 : 0 }}><circle cx="-18" cy="-12" r="11" /><circle cx="17" cy="14" r="8" /><circle cx="12" cy="-24" r="5" /></g>
        </motion.g>

        <motion.path d={HILLS[0]} fill={sky.hills[0]} style={{ ...fade, x: far }} />
        <motion.path d={HILLS[1]} fill={sky.hills[1]} style={{ ...fade, x: mid }} />
        <motion.path d={HILLS[2]} fill={sky.hills[2]} style={{ ...fade, x: mid }} />
        <motion.g fill={sky.hills[3]} style={{ ...fade, x: near }}>
          <Acacia x={150} y={822} s={1.7} /><Acacia x={620} y={842} s={1.05} /><Acacia x={1240} y={832} s={2} />
          <path d={HILLS[3]} />
        </motion.g>
      </svg>

      {!reduce && PETALS.map(([left, size, seconds, delay]) => (
        <Box key={left} position="absolute" top={0} left={`${left}%`} w={`${size}px`} h={`${size}px`} opacity={0} animation={`${fall} ${seconds}s linear ${delay}s infinite`}>
          <svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 2C8 6 5 12 12 22C19 12 16 6 12 2Z" fill="#FFD33D" /></svg>
        </Box>
      ))}
    </Box>
  );
}
