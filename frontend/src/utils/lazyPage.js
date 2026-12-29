import { lazy } from 'react';

// After a deploy, a tab still running the old version asks for page files that no
// longer exist. Reload once to pick up the new version, and keep the loading screen
// up meanwhile instead of showing a render error. A second failure is a real error.
const KEY = 'te-reloaded-after-deploy';

export default function lazyPage(factory) {
  return lazy(() => factory()
    .then((mod) => {
      if (!mod || mod.default === undefined) throw new Error('The page did not load.');
      return mod;
    })
    .catch((err) => {
      if (!sessionStorage.getItem(KEY)) {
        sessionStorage.setItem(KEY, '1');
        window.location.reload();
        return new Promise(() => {}); // wait for the reload
      }
      throw err;
    }));
}
