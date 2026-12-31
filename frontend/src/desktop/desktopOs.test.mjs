import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDesktopOs, offerFor } from './desktopOs.mjs';

const UA = {
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  ubuntuFirefox: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  linuxChrome: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  raspberry: 'Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

test('each computer is matched with its own app', () => {
  assert.equal(detectDesktopOs(UA.windowsEdge), 'windows');
  assert.equal(detectDesktopOs(UA.ubuntuFirefox), 'linux');
  assert.equal(detectDesktopOs(UA.linuxChrome), 'linux');
  ['android', 'chromebook', 'mac', 'raspberry'].forEach((k) => assert.equal(detectDesktopOs(UA[k]), null, k));
});

test('Ubuntu gets the .deb (AppImage as the alternative); nothing is offered before it is published', () => {
  const all = { windows: 'w.exe', deb: 'u.deb', appimage: 'l.AppImage' };
  assert.equal(offerFor('windows', all).url, 'w.exe');
  assert.deepEqual(offerFor('linux', all), { os: 'linux', name: 'Ubuntu', url: 'u.deb', file: 'TradeEthiopia-amd64.deb', alternative: 'l.AppImage' });
  assert.equal(offerFor('linux', { appimage: 'l.AppImage' }).name, 'Linux');
  assert.equal(offerFor('linux', { windows: 'w.exe' }), null, 'a Windows-only release does not invite Ubuntu users');
  assert.equal(offerFor('windows', { deb: 'u.deb' }), null);
  assert.equal(offerFor(null, all), null);
});
