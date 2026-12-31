// The login page designs the IT Manager can choose from. Each design is its own small file,
// so a computer only downloads the one in use.
import axiosInstance from '../services/axiosInstance';

export const LOGIN_THEMES = [
  { id: 'tower', name: 'Tower 3D', text: 'Trade Ethiopia Tower in a living 3D city, with a tour of the building and a helicopter to fly.', weight: 'Uses the graphics card. Weak computers get Highlands by themselves.' },
  { id: 'highlands', name: 'Highlands', text: 'Drawn hills and acacia trees under a sky that follows the time in Addis Ababa.', weight: 'Light on every computer.' },
  { id: 'classic', name: 'Classic', text: 'A calm navy and gold page with nothing moving.', weight: 'The lightest.' },
];
export const DEFAULT_THEME = 'highlands';
export const isTheme = (id) => LOGIN_THEMES.some((t) => t.id === id);

const KEY = 'te-login-theme';
/** The design this computer used last: shown at once, also without internet. */
export const savedTheme = () => { try { const id = localStorage.getItem(KEY); return isTheme(id) ? id : null; } catch { return null; } };
export const keepTheme = (id) => { try { localStorage.setItem(KEY, id); } catch { /* storage blocked */ } };

/** Asks the server which design is chosen. Null when it cannot be reached. */
export const fetchTheme = async () => {
  try {
    const { data } = await axiosInstance.get('/portal-settings/login', { skipAuth: true, skipAuthRedirect: true, timeout: 6000 });
    return isTheme(data?.theme) ? data.theme : null;
  } catch { return null; }
};
export const saveTheme = async (theme) => (await axiosInstance.put('/portal-settings/login', { theme })).data;
