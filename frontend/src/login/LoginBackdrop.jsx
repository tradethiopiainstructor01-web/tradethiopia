// Draws the login design chosen by the IT Manager. The sign-in card never waits for it.
import { useEffect, useState } from 'react';
import ClassicBackdrop from './ClassicBackdrop';
import FireworksOverlay from './FireworksOverlay';
import { DEFAULT_THEME, fetchLogin, isTheme, keepTheme, savedTheme } from './themes';

const LOADERS = {
  tower: () => import('./tower/TowerBackdrop'),
  highlands: () => import('./LivingSky'),
  classic: async () => ({ default: ClassicBackdrop }),
};
const WEAK = 'te-login-3d-off'; // this computer was too slow for 3D: do not try again until the app restarts

const suitable = (theme) => {
  if (theme !== 'tower') return theme;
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
  const [today, setToday] = useState({ online: null, celebration: null });
  useEffect(() => {
    let gone = false;
    const party = asked('celebrate') === 'preview' ? { text: '', until: null } : null;
    const ask = async (first) => {
      const data = await fetchLogin();
      if (gone) return;
      setToday((was) => sameDay(was, { online: data?.online ?? null, celebration: party || data?.celebration || null }));
      if (!first || preview) return; // the design never changes under someone's hands
      if (data?.theme) keepTheme(data.theme);
      setTheme((was) => (data?.theme ? suitable(data.theme) : was || DEFAULT_THEME));
    };
    ask(true);
    const timer = setInterval(() => { if (!document.hidden) ask(false); }, REFRESH_MS);
    return () => { gone = true; clearInterval(timer); };
  }, [preview]);
  const tooSlow = () => { try { sessionStorage.setItem(WEAK, '1'); } catch { /* storage blocked */ } setTheme('highlands'); };
  return [theme, tooSlow, today];
}

export default function LoginBackdrop({ theme, today, ...props }) {
  const [shown, setShown] = useState(null);
  useEffect(() => {
    if (!theme) return undefined;
    let gone = false;
    LOADERS[theme]()
      .then((m) => { if (!gone) setShown({ theme, View: m.default }); })
      .catch(() => { if (!gone) setShown({ theme, View: ClassicBackdrop }); }); // offline and never opened before
    return () => { gone = true; };
  }, [theme]);
  const View = shown?.View;
  return (
    <>
      <ClassicBackdrop />
      {View && View !== ClassicBackdrop && <View {...props} today={today} />}
      {today.celebration && shown && shown.theme !== 'tower' && <FireworksOverlay held={props.held} />}
    </>
  );
}
