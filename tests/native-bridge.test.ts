import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allowHaptics,
  bridgeVersion,
  capabilities,
  haptic,
  hasCapability,
  isNativeShell,
  nativeCue,
  nativeKeepAwake,
  onLifecycle,
  onPushOpened,
  openShareSheet,
  openSignIn,
  pushPermission,
  registerPush,
  secureStorage,
  share,
  NATIVE_EVENT,
} from '../lib/native/bridge.ts';
import { installCapacitorBridge } from '../lib/native/capacitor.ts';

const g = globalThis as Record<string, unknown>;
const original = {
  window: g.window,
  navigator: g.navigator,
  document: g.document,
};
function setGlobal(name: 'window' | 'navigator' | 'document', value: unknown) {
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
}
function restore() {
  for (const [name, value] of Object.entries(original))
    setGlobal(name as 'window', value);
}
function fakeWindow(native?: unknown) {
  const target = new EventTarget() as EventTarget & Record<string, unknown>;
  if (native) target.FearvilleNative = native;
  setGlobal('window', target);
  return target;
}
function fakeNative(
  caps: string[],
  impl: (method: string, args?: unknown) => unknown = () => undefined,
) {
  const calls: [string, unknown][] = [];
  return {
    calls,
    host: {
      version: 2,
      capabilities: caps,
      call: async (method: string, args?: unknown) => {
        calls.push([method, args]);
        return impl(method, args);
      },
    },
  };
}

test.afterEach(restore);

void test('desktop browser: no shell, every capability is a safe no-op', async () => {
  setGlobal('window', undefined);
  setGlobal('navigator', {});
  assert.equal(isNativeShell(), false);
  assert.equal(bridgeVersion(), 0);
  assert.deepEqual(capabilities(), []);
  assert.equal(await secureStorage.get('account'), null);
  assert.equal(await secureStorage.set('account', 'token'), false);
  assert.equal(await secureStorage.remove('seat:123456'), false);
  assert.doesNotThrow(() => haptic('tap'));
  assert.equal(nativeCue('phase', 0.5), false);
  assert.equal(await nativeKeepAwake(true), false);
  assert.equal(
    await share({ title: 'T', url: 'https://fearville.app/?join=123456' }),
    'unavailable',
  );
  const unsubscribe = onLifecycle(() =>
    assert.fail('no events without a window'),
  );
  assert.doesNotThrow(unsubscribe);
});

void test('browser fallbacks: vibration, Web Share, clipboard, visibility and network', async () => {
  const vibrations: unknown[] = [];
  const shared: unknown[] = [];
  setGlobal('navigator', {
    vibrate: (pattern: unknown) => vibrations.push(pattern),
    share: async (content: unknown) => shared.push(content),
  });
  haptic('tap');
  haptic('error');
  haptic('waiting');
  haptic('alarm');
  assert.deepEqual(vibrations, [10, [30, 40, 30], [80, 100, 80], 350]);
  assert.equal(await share({ title: 'T', url: 'u' }), 'shared');
  assert.equal(shared.length, 1);

  const copied: string[] = [];
  setGlobal('navigator', {
    clipboard: { writeText: async (text: string) => copied.push(text) },
  });
  assert.equal(
    await share({ title: 'T', url: 'https://fearville.app/?join=123456' }),
    'copied',
  );
  assert.deepEqual(copied, ['https://fearville.app/?join=123456']);

  setGlobal('navigator', {
    share: async () => {
      throw Object.assign(new Error('cancel'), { name: 'AbortError' });
    },
  });
  assert.equal(await share({ title: 'T', url: 'u' }), 'cancelled');

  const win = fakeWindow();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  setGlobal('document', doc);
  const events: string[] = [];
  const stop = onLifecycle((e) => events.push(e));
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(new Event('offline'));
  win.dispatchEvent(new Event('online'));
  stop();
  win.dispatchEvent(new Event('online'));
  assert.deepEqual(events, ['pause', 'resume', 'offline', 'online']);
});

void test('in a shell, each wrapper calls only capabilities the shell declares', async () => {
  const native = fakeNative(
    ['haptics', 'audio', 'secureStorage', 'share', 'keepAwake', 'lifecycle'],
    (method) => (method === 'secureStorage.get' ? 'stored-token' : undefined),
  );
  const win = fakeWindow(native.host);
  setGlobal('navigator', {
    vibrate: () => assert.fail('native haptics replace vibration'),
  });
  setGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  assert.equal(isNativeShell(), true);
  assert.equal(bridgeVersion(), 2);
  assert.equal(await secureStorage.get('account'), 'stored-token');
  assert.equal(await secureStorage.set('seat:123456', 'seat-token'), true);
  haptic('error');
  assert.equal(nativeCue('phase', 4), true);
  assert.equal(await nativeKeepAwake(true), true);
  assert.equal(await share({ title: 'T', url: 'u' }), 'shared');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(native.calls, [
    ['secureStorage.get', { key: 'account' }],
    ['secureStorage.set', { key: 'seat:123456', value: 'seat-token' }],
    ['haptics.play', { kind: 'error' }],
    ['audio.cue', { kind: 'phase', volume: 1 }],
    ['keepAwake.set', { on: true }],
    ['share.open', { title: 'T', url: 'u' }],
  ]);

  const events: string[] = [];
  const stop = onLifecycle((e) => events.push(e));
  win.dispatchEvent(
    new CustomEvent(NATIVE_EVENT, {
      detail: { type: 'lifecycle', state: 'resume' },
    }),
  );
  win.dispatchEvent(
    new CustomEvent(NATIVE_EVENT, {
      detail: { type: 'lifecycle', state: 'bogus' },
    }),
  );
  win.dispatchEvent(
    new CustomEvent(NATIVE_EVENT, { detail: { type: 'push', state: 'pause' } }),
  );
  stop();
  assert.deepEqual(events, ['resume']);
});

void test('an older shell without a capability, or a failing call, falls back safely', async () => {
  const native = fakeNative(['haptics'], () => {
    throw new Error('native failure');
  });
  fakeWindow(native.host);
  const copied: string[] = [];
  setGlobal('navigator', {
    clipboard: { writeText: async (text: string) => copied.push(text) },
  });
  assert.equal(
    nativeCue('error', 0.2),
    false,
    'no audio capability: play web audio',
  );
  assert.equal(
    await nativeKeepAwake(true),
    false,
    'no keepAwake capability: use Wake Lock',
  );
  assert.equal(await secureStorage.get('account'), null);
  assert.equal(await share({ title: 'T', url: 'link' }), 'copied');
  assert.doesNotThrow(() => haptic('tap'));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(
    native.calls.map(([m]) => m),
    ['haptics.play'],
  );

  fakeWindow({
    version: 1,
    capabilities: 'not-a-list',
    call: async () => undefined,
  });
  assert.deepEqual(capabilities(), []);
  fakeWindow({ version: 1, capabilities: ['share'] });
  assert.equal(isNativeShell(), false, 'a host without call() is ignored');
});

void test('the share sheet says when it is missing or did not open, and copies nothing', async () => {
  const content = { title: 'T', text: 'Try it.', url: 'u' };
  setGlobal('window', undefined);
  setGlobal('navigator', {
    clipboard: { writeText: () => assert.fail('the caller decides') },
  });
  assert.equal(await openShareSheet(content), 'unavailable');
  const refuse = (name: string) => async () => {
    throw Object.assign(new Error(name), { name });
  };
  setGlobal('navigator', { share: refuse('NotAllowedError') });
  assert.equal(await openShareSheet(content), 'unavailable');
  setGlobal('navigator', { share: refuse('AbortError') });
  assert.equal(await openShareSheet(content), 'cancelled');
});

void test('the app tells a share sheet that was closed from one that failed', async () => {
  let refusal = '';
  const opened: unknown[] = [];
  const plugins = {
    Share: {
      share: async (content: unknown) => {
        opened.push(content);
        if (refusal) throw new Error(refusal);
      },
    },
  };
  const win = fakeWindow();
  win.Capacitor = {
    isNativePlatform: () => true,
    isPluginAvailable: (name: string) => Object.hasOwn(plugins, name),
    Plugins: plugins,
  };
  setGlobal('navigator', {});
  installCapacitorBridge();
  const content = { title: 'T', text: 'Try it.', url: 'u' };
  assert.equal(await openShareSheet(content), 'shared');
  assert.deepEqual(opened, [content]);
  refusal = 'Share canceled';
  assert.equal(await openShareSheet(content), 'cancelled');
  refusal = "Can't share while sharing is in progress";
  assert.equal(await openShareSheet(content), 'unavailable');
});

void test('a shell that offers system sign-in declares the auth capability', () => {
  fakeWindow(fakeNative(['auth', 'haptics']).host);
  assert.equal(hasCapability('auth'), true);
  fakeWindow(fakeNative(['haptics']).host);
  assert.equal(hasCapability('auth'), false);
});

void test('the sign-in window waits for a result that arrives after the call answers', async () => {
  const native = fakeNative(['auth'], () => true);
  const win = fakeWindow(native.host);
  const send = (detail: unknown) =>
    win.dispatchEvent(new CustomEvent(NATIVE_EVENT, { detail }));
  const result = openSignIn('https://fearville.app/start');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(native.calls, [
    ['auth.open', { url: 'https://fearville.app/start' }],
  ]);
  send({ type: 'lifecycle', state: 'resume' });
  send({ type: 'signin', code: 'first', error: null });
  send({ type: 'signin', code: 'second', error: null });
  assert.deepEqual(await result, { status: 'returned', code: 'first' });

  fakeWindow(fakeNative(['haptics']).host);
  assert.deepEqual(await openSignIn('https://fearville.app/start'), {
    status: 'failed',
  });
});

void test('nothing vibrates while the player has Vibration off', () => {
  const buzzes: unknown[] = [];
  setGlobal('navigator', { vibrate: (time: unknown) => buzzes.push(time) });
  allowHaptics(false);
  for (const kind of ['tap', 'error', 'waiting', 'alarm'] as const)
    haptic(kind);
  assert.deepEqual(buzzes, []);
  allowHaptics(true);
  haptic('tap');
  assert.deepEqual(buzzes, [10]);
});

void test('the app shell plays each kind with its own plugin call, the waiting one twice', async () => {
  const felt: string[] = [];
  const plugin = {
    impact: async ({ style }: { style: string }) => felt.push(style),
    notification: async ({ type }: { type: string }) => felt.push(type),
    vibrate: async ({ duration }: { duration: number }) =>
      felt.push(`${duration} ms`),
  };
  const page = new EventTarget() as EventTarget & Record<string, unknown>;
  page.Capacitor = {
    isNativePlatform: () => true,
    isPluginAvailable: (name: string) => name === 'Haptics',
    Plugins: { Haptics: plugin },
  };
  setGlobal('window', page);
  installCapacitorBridge();
  for (const kind of ['tap', 'error', 'alarm'] as const) haptic(kind);
  assert.deepEqual(felt.splice(0), ['LIGHT', 'ERROR', '350 ms']);
  haptic('waiting');
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.deepEqual(felt, ['HEAVY', 'HEAVY']);
});

void test('the app registers for notifications, and hands over the table of one that was tapped', async () => {
  const listeners: Record<string, (data: Record<string, unknown>) => void> = {};
  let receive = 'prompt';
  let token = (): void => listeners.registration({ value: 'abc123' });
  const PushNotifications = {
    addListener: (event: string, handler: (typeof listeners)[string]) => {
      listeners[event] = handler;
    },
    checkPermissions: async () => ({ receive }),
    requestPermissions: async () => {
      if (receive === 'prompt') receive = 'granted';
      return { receive };
    },
    // The plugin answers first; the token is an event of its own.
    register: async () => void setTimeout(() => token(), 0),
  };
  const page = fakeWindow();
  page.Capacitor = {
    isNativePlatform: () => true,
    isPluginAvailable: (name: string) => name === 'PushNotifications',
    Plugins: { PushNotifications },
  };
  const opened: string[] = [];
  const stop = onPushOpened((table) => opened.push(table));
  installCapacitorBridge();
  assert.equal(hasCapability('push'), true);
  assert.equal(await pushPermission(), 'ask');
  assert.deepEqual(await registerPush(), {
    status: 'registered',
    token: 'abc123',
  });
  assert.equal(await pushPermission(), 'granted');
  token = () => listeners.registrationError({ error: 'no network' });
  assert.deepEqual(await registerPush(), { status: 'failed' });
  receive = 'denied';
  assert.deepEqual(await registerPush(), { status: 'denied' });

  const tap = (data: unknown) =>
    listeners.pushNotificationActionPerformed({
      actionId: 'tap',
      notification: { data },
    });
  tap({ table: '123456' });
  for (const wrong of [{ table: '/admin' }, { table: 5 }, {}, undefined])
    tap(wrong);
  stop();
  tap({ table: '654321' });
  assert.deepEqual(opened, ['123456']);
});

void test('an app without notifications offers and asks nothing', async () => {
  fakeWindow(fakeNative(['haptics']).host);
  assert.equal(await pushPermission(), null);
  assert.deepEqual(await registerPush(), { status: 'failed' });
});
