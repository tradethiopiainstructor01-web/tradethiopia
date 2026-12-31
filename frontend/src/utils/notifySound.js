// A short, soft notification sound, made in the page (no sound file to load).
// The same gentle chime as the desktop app's cards; errors sound lower.
// Browsers allow sound only after the person has clicked the page once; before that it is silent.

const TUNES = {
  success: [[988, 0], [1319, 0.11]],
  info: [[988, 0], [1319, 0.11]],
  warning: [[880, 0], [880, 0.16]],
  error: [[659, 0], [523, 0.14]],
};
const VOLUME = 0.12;
const QUIET_MS = 1200; // several messages at once make one sound

let context = null;
let lastAt = 0;

export const playNotifySound = (status = 'info') => {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastAt < QUIET_MS) return;
  lastAt = now;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    context = context || new AudioCtx();
    if (context.state === 'suspended') context.resume().catch(() => {});
    const start = context.currentTime + 0.02;
    (TUNES[status] || TUNES.info).forEach(([freq, at]) => {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start + at);
      gain.gain.exponentialRampToValueAtTime(VOLUME, start + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.38);
      osc.connect(gain).connect(context.destination);
      osc.start(start + at);
      osc.stop(start + at + 0.42);
    });
  } catch { /* no sound device */ }
};
