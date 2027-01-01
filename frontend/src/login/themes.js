// The login page designs the IT Manager can choose from. Each design is its own small file,
// so a computer only downloads the one in use.
import axiosInstance from '../services/axiosInstance';

export const LOGIN_THEMES = [
  { id: 'tower', name: 'Tower 3D', text: 'Trade Ethiopia Tower in a living 3D city, with a tour of every department and a helicopter to fly.', weight: 'Uses the graphics card. Weak computers get Highlands by themselves.' },
  { id: 'genna', name: 'Genna', text: 'Ethiopian Christmas night in Lalibela: the rock church of Saint George, candles and people in white.', weight: 'Uses the graphics card. Weak computers get Highlands at night, with the Genna greeting.' },
  { id: 'coffee', name: 'Coffee journey', text: 'Ethiopian coffee on its way from a farm in Yirgacheffe to a coffee shop abroad.', weight: 'Uses the graphics card. Weak computers get Highlands by themselves.' },
  { id: 'highlands', name: 'Highlands', text: 'Drawn hills and acacia trees under a sky that follows the time in Addis Ababa.', weight: 'Light on every computer.' },
  { id: 'classic', name: 'Classic', text: 'A calm navy and gold page with nothing moving.', weight: 'The lightest.' },
];
export const DEFAULT_THEME = 'highlands';
/** Designs drawn by the graphics card. Highlands stands in until they are ready. */
export const is3D = (id) => ['tower', 'genna', 'coffee'].includes(id);
export const isTheme = (id) => LOGIN_THEMES.some((t) => t.id === id);

const KEY = 'te-login-theme';
/** The design this computer used last: shown at once, also without internet. */
export const savedTheme = () => { try { const id = localStorage.getItem(KEY); return isTheme(id) ? id : null; } catch { return null; } };
export const keepTheme = (id) => { try { localStorage.setItem(KEY, id); } catch { /* storage blocked */ } };

const FRESH_MS = 10 * 60 * 1000; // without internet a saved answer comes back: an old number is not shown
/** Asks the server about the login page: the design, how many people are online and today's celebration. Null when it cannot be reached. */
export const fetchLogin = async () => {
  try {
    const { data } = await axiosInstance.get('/portal-settings/login', { skipAuth: true, skipAuthRedirect: true, timeout: 6000 });
    const fresh = Math.abs(Date.now() - new Date(data?.at || 0).getTime()) < FRESH_MS;
    const party = data?.celebration;
    return {
      theme: isTheme(data?.theme) ? data.theme : null,
      online: fresh && Number.isInteger(data?.online) ? data.online : null,
      celebration: party && new Date(party.until).getTime() > Date.now() ? { text: String(party.text || ''), until: party.until } : null,
    };
  } catch { return null; }
};
export const CELEBRATION_TEXT_MAX = 60; // the same as in backend/services/celebration.js
export const saveCelebration = async (on, text) => (await axiosInstance.put('/portal-settings/celebration', { on, text })).data.celebration;
export const saveTheme = async (theme) => (await axiosInstance.put('/portal-settings/login', { theme })).data;
