// Draws the login design chosen by the IT Manager. The sign-in card never waits for it.
import { useEffect, useState } from 'react';
import ClassicBackdrop from './ClassicBackdrop';
import { DEFAULT_THEME, fetchTheme, isTheme, keepTheme, savedTheme } from './themes';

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

/** The design in use: the last one at once, then whatever the server says. `?design=` previews one. */
export function useLoginTheme() {
  const [preview] = useState(() => { const id = new URLSearchParams(window.location.search).get('design'); return isTheme(id) ? id : null; });
  const [theme, setTheme] = useState(() => { const id = preview || savedTheme(); return id && suitable(id); });
  useEffect(() => {
    if (preview) return undefined;
    let gone = false;
    fetchTheme().then((id) => {
      if (gone) return;
      if (id) keepTheme(id);
      setTheme((was) => (id ? suitable(id) : was || DEFAULT_THEME));
    });
    return () => { gone = true; };
  }, [preview]);
  const tooSlow = () => { try { sessionStorage.setItem(WEAK, '1'); } catch { /* storage blocked */ } setTheme('highlands'); };
  return [theme, tooSlow];
}

export default function LoginBackdrop({ theme, ...props }) {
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
      {View && View !== ClassicBackdrop && <View {...props} />}
    </>
  );
}
