// Light fireworks for the designs without the 3D tower. Off when animations are turned off.
import { useEffect, useRef } from 'react';
import { Box } from '@chakra-ui/react';

const COLOURS = ['#ffc240', '#39d97c', '#ff5a4a', '#ffe9b8', '#6aa5ff'];

export default function FireworksOverlay({ held }) {
  const ref = useRef(null);
  useEffect(() => {
    if (held || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const canvas = ref.current; const g = canvas.getContext('2d'); let frame = 0; let last = 0; let next = 0; let sparks = [];
    const size = () => { canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight; };
    size(); window.addEventListener('resize', size);
    const draw = (now) => {
      frame = requestAnimationFrame(draw); if (document.hidden || now - last < 30) return;
      const dt = Math.min(0.06, (now - last) / 1000); last = now; const { width: w, height: h } = canvas;
      if (now > next) {
        next = now + 1100 + Math.random() * 1500; const x = w * (0.08 + Math.random() * 0.84); const y = h * (0.08 + Math.random() * 0.3); const colour = COLOURS[Math.floor(Math.random() * COLOURS.length)]; const v = Math.min(w, h) * (0.2 + Math.random() * 0.12);
        for (let k = 0; k < 56; k += 1) { const a = (k / 56) * 6.283; const s = v * (k % 2 ? 1 : 0.62); sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, colour }); }
      }
      g.clearRect(0, 0, w, h); const drag = Math.exp(-dt * 1.9);
      sparks = sparks.filter((s) => s.life > 0);
      sparks.forEach((s) => { const x = s.x; const y = s.y; s.vx *= drag; s.vy = s.vy * drag + 42 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt / 2; g.globalAlpha = Math.max(0, s.life); g.strokeStyle = s.colour; g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(s.x + 0.1, s.y); g.stroke(); });
      g.globalAlpha = 1;
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', size); };
  }, [held]);
  return <Box as="canvas" ref={ref} aria-hidden="true" position="fixed" inset={0} w="100%" h="100%" pointerEvents="none" />;
}
