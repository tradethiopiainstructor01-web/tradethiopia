// Light vector artwork for the Desktop app page: sunrise over layered highlands
// with acacia trees, and a woven gold border. Drawn in code, so there is no
// image to download. The layers drift a little as the page scrolls.
import { useRef } from 'react';
import { Box } from '@chakra-ui/react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';

const THEMES = {
  dawn: { sky: ['#F5F7FA', '#FBEBCB', '#F3CF93'], sun: '#F2B84B', hills: ['#D9BE93', '#A89A8C', '#5C6F8A', '#0B2545'], tree: '#0B2545' },
  night: { sky: ['#0B2545', '#1D3F6E', '#8A6A3C'], sun: '#E7C77F', hills: ['#3D4F6E', '#2A426A', '#173358', '#081B33'], tree: '#081B33' },
};

const HILLS = [
  'M0 250 L120 205 L230 228 L330 165 L470 172 L560 215 L700 160 L860 168 L960 210 L1100 150 L1260 162 L1440 215 V420 H0 Z',
  'M0 290 Q160 220 320 270 T640 262 T960 280 T1240 245 T1440 275 V420 H0 Z',
  'M0 330 Q200 268 420 318 T840 312 T1200 300 T1440 326 V420 H0 Z',
  'M0 378 Q240 330 520 366 T1020 360 T1440 372 V420 H0 Z',
];

const Acacia = ({ x, y, s = 1, fill }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill}>
    <path d="M-2 0 L-3 -34 L-22 -52 L-20 -54 L-2 -40 L0 -56 L3 -56 L3 -40 L20 -55 L22 -53 L4 -33 L4 0 Z" />
    <ellipse cx="0" cy="-60" rx="42" ry="8" />
    <ellipse cx="-18" cy="-55" rx="24" ry="6" />
    <ellipse cx="20" cy="-56" rx="22" ry="6" />
  </g>
);

export default function HighlandScene({ theme = 'dawn', height = { base: '220px', md: '400px' } }) {
  const t = THEMES[theme];
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const sunY = useTransform(scrollYProgress, [0, 0.7], reduce ? [0, 0] : [90, -30]);
  const farY = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [24, -8]);
  const midY = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [14, -4]);
  const id = `sky-${theme}`;
  return (
    <Box ref={ref} position="relative" h={height} overflow="hidden" aria-hidden="true" pointerEvents="none">
      <svg viewBox="0 0 1440 420" width="100%" height="100%" preserveAspectRatio="xMidYMax slice" style={{ display: 'block' }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            {t.sky.map((c, i) => <stop key={c} offset={`${i * 45}%`} stopColor={c} />)}
          </linearGradient>
          <radialGradient id={`${id}-glow`}><stop offset="0%" stopColor={t.sun} stopOpacity="0.65" /><stop offset="100%" stopColor={t.sun} stopOpacity="0" /></radialGradient>
        </defs>
        <rect width="1440" height="420" fill={`url(#${id})`} />
        <motion.g style={{ y: sunY }}>
          <circle cx="720" cy="150" r="170" fill={`url(#${id}-glow)`} />
          <circle cx="720" cy="150" r="46" fill={t.sun} />
        </motion.g>
        <motion.path d={HILLS[0]} fill={t.hills[0]} style={{ y: farY }} />
        <motion.path d={HILLS[1]} fill={t.hills[1]} style={{ y: midY }} />
        <path d={HILLS[2]} fill={t.hills[2]} />
        <Acacia x={250} y={362} s={1.25} fill={t.tree} />
        <Acacia x={1130} y={366} s={1.5} fill={t.tree} />
        <Acacia x={1240} y={370} s={0.9} fill={t.tree} />
        <path d={HILLS[3]} fill={t.hills[3]} />
        <rect y="416" width="1440" height="8" fill={t.hills[3]} />
      </svg>
    </Box>
  );
}

const WEAVE = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24"><g fill="none" stroke="#C3922C" stroke-width="1.6"><path d="M0 12 L12 2 L24 12 L12 22 Z"/><path d="M24 12 L36 2 L48 12 L36 22 Z"/></g><g fill="#C3922C"><path d="M7 12 L12 8 L17 12 L12 16 Z"/><path d="M31 12 L36 8 L41 12 L36 16 Z"/></g></svg>');

export function WovenBorder(props) {
  return <Box h="24px" aria-hidden="true" {...props} style={{ backgroundImage: `url("data:image/svg+xml,${WEAVE}")`, backgroundRepeat: 'repeat-x', backgroundPosition: 'center' }} />;
}
