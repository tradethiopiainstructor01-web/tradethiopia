// Draws the login design chosen by the IT Manager. The sign-in card never waits for it.
import { useEffect, useState } from 'react';
import { Box } from '@chakra-ui/react';
import ClassicBackdrop from './ClassicBackdrop';
import FireworksOverlay from './FireworksOverlay';
import LivingSky from './LivingSky';
import { DEFAULT_THEME, fetchLogin, is3D, isTheme, keepTheme, savedTheme } from './themes';

const SCENES = {
  tower: () => import('./tower/TowerBackdrop'),
  genna: () => import('./stage/GennaBackdrop'),
  coffee: () => import('./stage/CoffeeBackdrop'),
};
const WEAK = 'te-login-3d-off'; // this computer was too slow for 3D: do not try again until the app restarts

const suitable = (theme) => {
  if (!is3D(theme)) return theme;
  let weak = false; try { weak = sessionStorage.getItem(WEAK) === '1'; } catch { /* storage blocked */ }
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return weak || calm || navigator.connection?.saveData ? 'highlands' : theme;
};

const REFRESH_MS = 2 * 60 * 1000;
const asked = (name) => new URLSearchParams(window.location.search).get(name);
const sameDay = (was, now) => (was?.online === now.online && was?.celebration?.text === now.celebration?.text && Boolean(was?.celebration) === Boolean(now.celebration) ? was : now);

/**
 * The design in use: the last one at once, then whatever the server says. `?design=` previews one.
 * Also today's news: how many people are online and if the company celebrates.
 */
export function useLoginTheme() {
  const [preview] = useState(() => { const id = asked('design'); return isTheme(id) ? id : null; });
  const [theme, setTheme] = useState(() => { const id = preview || savedTheme(); return id && suitable(id); });
  const [chosen, setChosen] = useState(() => preview || savedTheme()); // also known when Highlands stands in for it
  const [today, setToday] = useState({ online: null, celebration: null });
  useEffect(() => {
    let gone = false;
    const party = asked('celebrate') === 'preview' ? { text: '', until: null } : null;
    const ask = async (first) => {
      const data = await fetchLogin();
      if (gone) return;
      setToday((was) => sameDay(was, { online: data?.online ?? null, celebration: party || data?.celebration || null }));
      if (!first || preview) return; // the design never changes under someone's hands
      if (data?.theme) { keepTheme(data.theme); setChosen(data.theme); }
      setTheme((was) => (data?.theme ? suitable(data.theme) : was || DEFAULT_THEME));
    };
    ask(true);
    const timer = setInterval(() => { if (!document.hidden) ask(false); }, REFRESH_MS);
    return () => { gone = true; clearInterval(timer); };
  }, [preview]);
  const tooSlow = () => { try { sessionStorage.setItem(WEAK, '1'); } catch { /* storage blocked */ } setTheme('highlands'); };
  return [theme, tooSlow, today, chosen];
}

/**
 * A 3D design is only shown when it is completely ready. Until then, and when it cannot be
 * shown, people see the simple Highlands picture in its place.
 */
export default function LoginBackdrop({ theme, today, phase, hiding, mode, wide, onShown, ...props }) {
  const [scene, setScene] = useState(null);
  const [shown, setShown] = useState(null); // the 3D design that is ready
  const [covered, setCovered] = useState(false); // it has faded in: the simple picture can go
  const solid = is3D(theme);
  useEffect(() => {
    setScene(null); setShown(null); setCovered(false); onShown(false);
    if (!is3D(theme)) return undefined;
    let gone = false;
    SCENES[theme]().then((m) => { if (!gone) setScene({ theme, View: m.default }); }).catch(() => {}); // offline and never opened before: the simple picture stays
    return () => { gone = true; };
  }, [theme]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!shown) return undefined; const t = setTimeout(() => setCovered(true), 1300); return () => clearTimeout(t); }, [shown]);
  const View = solid && scene?.theme === theme ? scene.View : null;
  return (
    <>
      <ClassicBackdrop />
      {(theme === 'highlands' || (solid && !covered)) && <LivingSky phase={phase} hiding={hiding} calm={solid} />}
      {View && <View {...props} theme={theme} phase={phase} hiding={hiding} mode={mode} wide={wide} today={today} onShown={() => { setShown(theme); onShown(true); }} />}
      {/* Keeps the greeting readable, over the 3D design and over the picture before it */}
      {solid && (
        <Box aria-hidden="true" position="fixed" inset={0} pointerEvents="none" transition="opacity .8s ease" opacity={mode === 'login' ? 1 : 0}
          bg={wide ? 'linear-gradient(90deg, rgba(5,16,36,0.72) 0%, rgba(5,16,36,0.42) 26%, transparent 50%)' : 'linear-gradient(180deg, rgba(5,16,36,0.72) 0%, rgba(5,16,36,0.2) 45%, rgba(5,16,36,0.35) 100%)'} />
      )}
      {today.celebration && theme && theme !== 'tower' && <FireworksOverlay held={props.held} />}
    </>
  );
}
