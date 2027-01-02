import test from 'node:test';
import assert from 'node:assert/strict';
import { showDeviceNotification } from '../src/utils/deviceNotification';
import { isDevServerNoise } from '../src/utils/reportClientError';

/** A browser like Chrome on Android: `new Notification()` throws, the service worker works. */
function fakeBrowser(permission: string, answer = permission) {
  const shown: any[] = [];
  let asked = 0;
  class FakeNotification {
    static permission = permission;
    static async requestPermission() { asked++; return answer; }
    constructor() { throw new TypeError("Failed to construct 'Notification': Illegal constructor."); }
  }
  const registration = { showNotification: async (title: string, options: any) => { shown.push({ title, ...options }); } };
  const set = (name: string, value: any) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  set('window', { Notification: FakeNotification });
  set('Notification', FakeNotification);
  set('navigator', { serviceWorker: { ready: Promise.resolve(registration) } });
  return { shown, asked: () => asked, registration };
}

test('Android: shows through the service worker, without the constructor', async () => {
  const b = fakeBrowser('granted');
  await showDeviceNotification('Kondivore', 'Hello', 'daily');
  assert.equal(b.shown.length, 1);
  assert.equal(b.shown[0].body, 'Hello');
  assert.equal(b.shown[0].tag, 'daily');
  assert.equal(b.asked(), 0);
});

test('asks once when never asked, and stays quiet when refused', async () => {
  const yes = fakeBrowser('default', 'granted');
  await showDeviceNotification('Kondivore', 'Hello');
  assert.deepEqual([yes.asked(), yes.shown.length], [1, 1]);
  const no = fakeBrowser('denied');
  await showDeviceNotification('Kondivore', 'Hello');
  assert.deepEqual([no.asked(), no.shown.length], [0, 0]);
});

test('never throws: no Notification (iPhone Safari), or the service worker refuses', async () => {
  const b = fakeBrowser('granted');
  b.registration.showNotification = async () => { throw new TypeError('no'); };
  await showDeviceNotification('Kondivore', 'Hello');
  delete (globalThis as any).Notification;
  (globalThis as any).window = {};
  await showDeviceNotification('Kondivore', 'Hello');
});

test('only the live-reload message is ignored, and only on the development server', () => {
  assert.equal(isDevServerNoise('WebSocket closed without opened.', true), true);
  assert.equal(isDevServerNoise('WebSocket closed without opened.', false), false);
  assert.equal(isDevServerNoise('Voice connection closed', true), false);
});
