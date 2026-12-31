// Which desktop app fits this computer. Plain functions, tested with `node --test`.

/** The published file for each system. */
export const FILES = {
  windows: 'TradeEthiopia-Setup.exe',
  deb: 'TradeEthiopia-amd64.deb',
  appimage: 'TradeEthiopia-x86_64.AppImage',
};

/** 'windows' | 'linux' | null (phones, tablets, Chromebooks, Macs and ARM Linux get no app yet). */
export const detectDesktopOs = (userAgent = '') => {
  const ua = String(userAgent);
  if (/Mobile|Tablet|Android|iPhone|iPad|CrOS/i.test(ua)) return null;
  if (/Windows NT/i.test(ua)) return 'windows';
  if (/Linux/i.test(ua) && !/aarch64|arm/i.test(ua)) return 'linux';
  return null;
};

/** What the card offers on this system, from the server's list of published files. */
export const offerFor = (os, downloads = {}) => {
  if (os === 'windows' && downloads.windows) {
    return { os, name: 'Windows', url: downloads.windows, file: 'TradeEthiopia-Setup.exe' };
  }
  if (os === 'linux' && (downloads.deb || downloads.appimage)) {
    return downloads.deb
      ? { os, name: 'Ubuntu', url: downloads.deb, file: 'TradeEthiopia-amd64.deb', alternative: downloads.appimage || '' }
      : { os, name: 'Linux', url: downloads.appimage, file: 'TradeEthiopia-x86_64.AppImage', alternative: '' };
  }
  return null;
};
