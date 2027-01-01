import '../../app/hub.css';
import '../../app/styles/account.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { PushKeeper } from '@/components/hub/push';
import { SettingsPanel } from '@/components/hub/settings';
import { PushOffer } from '@/components/push-offer';
import { NATIVE_EVENT } from '@/lib/native/bridge';

// The iPhone app's shell and the server, as the page meets them: each test
// says what iOS and the switch answer.
let permission: 'ask' | 'granted' | 'denied';
/** What the player answers to iOS's own question. */
let allows: boolean;
let offered: boolean;
let called: string[];
let posted: unknown[];
let refusal: string | null;

const shell = {
  version: 1,
  capabilities: ['push', 'lifecycle'],
  call: async (method: string) => {
    called.push(method);
    if (method === 'push.permission') return permission;
    if (method !== 'push.register') return undefined;
    if (permission === 'ask') permission = allows ? 'granted' : 'denied';
    return permission === 'granted' && 'token-of-this-phone';
  },
};
const native = window as unknown as { FearvilleNative?: unknown };

beforeEach(() => {
  permission = 'ask';
  allows = true;
  offered = true;
  called = [];
  posted = [];
  refusal = null;
  localStorage.removeItem('fearville-push');
  native.FearvilleNative = shell;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/push') {
      posted.push(JSON.parse(init?.body as string));
      return refusal
        ? Response.json({ error: refusal }, { status: 400 })
        : Response.json({ ok: true });
    }
    if (url !== '/api/accounts') return Response.json({});
    return Response.json({
      account: {
        id: `player-${starts}`,
        name: 'Ava',
        role: 'player',
        handle: 'ava',
      },
      push: offered,
      pending: { requests: 0, invites: 0 },
    });
  });
});
afterEach(() => {
  delete native.FearvilleNative;
  vi.unstubAllGlobals();
});

let starts = 0;
/** The app starts: a page with the offer and the settings. The module keeps
 * who it registered, so each start signs in somebody new. */
async function start() {
  starts++;
  return render(
    <AccountProvider>
      <PushKeeper />
      <PushOffer>Your phone can tell you when a vote opens.</PushOffer>
      <SettingsPanel />
    </AccountProvider>,
  );
}
const offer = page.getByRole('button', { name: 'Turn on notifications' });
const row = page.getByRole('checkbox', { name: 'Notifications on this phone' });
const REGISTERED = { action: 'register', token: 'token-of-this-phone' };

test('iOS asks nothing until the player turns notifications on', async () => {
  await start();
  await expect.element(offer).toBeVisible();
  await expect.element(row).not.toBeChecked();
  expect(called).not.toContain('push.register');
  await offer.click();
  await expect.element(row).toBeChecked();
  await expect.element(offer).not.toBeInTheDocument();
  expect(posted).toEqual([REGISTERED]);
});

test('a no to iOS leaves everything as it was, and the phone’s own settings say why', async () => {
  allows = false;
  await start();
  await offer.click();
  await expect.element(row).toBeDisabled();
  await expect.element(row).not.toBeChecked();
  await expect
    .element(page.getByText(/Off for Fearville in your iPhone’s Settings/))
    .toBeVisible();
  await expect.element(offer).not.toBeInTheDocument();
  expect(posted).toEqual([]);

  // Allowed there later: on once the player is back in the app.
  permission = 'granted';
  window.dispatchEvent(
    new CustomEvent(NATIVE_EVENT, {
      detail: { type: 'lifecycle', state: 'resume' },
    }),
  );
  await expect.element(row).toBeChecked();
  expect(posted).toEqual([REGISTERED]);
});

test('each start registers the phone again, until the player turns it off', async () => {
  permission = 'granted';
  let view = await start();
  await expect.element(row).toBeChecked();
  await row.click();
  await expect.element(row).not.toBeChecked();
  await expect.element(row).toBeEnabled();
  expect(posted).toEqual([REGISTERED, { action: 'forget' }]);

  await view.unmount();
  view = await start();
  await expect.element(row).toBeEnabled();
  await expect.element(row).not.toBeChecked();
  expect(posted).toHaveLength(2);
  await row.click();
  await expect.element(row).toBeChecked();

  // Turned off in the iPhone's settings: the server hears it at the start.
  await view.unmount();
  permission = 'denied';
  await start();
  await expect.element(row).toBeDisabled();
  expect(posted.slice(2)).toEqual([REGISTERED, { action: 'forget' }]);
});

test('a hidden offer stays hidden, and Settings still has the switch', async () => {
  const view = await start();
  await page.getByRole('button', { name: 'Hide' }).click();
  await expect.element(offer).not.toBeInTheDocument();
  await view.unmount();
  await start();
  await expect.element(row).toBeEnabled();
  await expect.element(offer).not.toBeInTheDocument();
  await row.click();
  await expect.element(row).toBeChecked();
});

test('a registration the server refuses says so and can be tried again', async () => {
  refusal = 'Notifications are paused right now.';
  await start();
  await offer.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent(refusal);
  await expect.element(row).not.toBeChecked();
  refusal = null;
  await offer.click();
  await expect.element(row).toBeChecked();
});

test('with the switch off, or outside the app, nothing is offered', async () => {
  offered = false;
  let view = await start();
  const ready = page.getByRole('checkbox', { name: 'Vibration' });
  await expect.element(ready).toBeEnabled();
  await expect.element(row).not.toBeInTheDocument();
  await expect.element(offer).not.toBeInTheDocument();
  await view.unmount();

  offered = true;
  native.FearvilleNative = { ...shell, capabilities: ['lifecycle'] };
  view = await start();
  await expect.element(ready).toBeEnabled();
  await expect.element(row).not.toBeInTheDocument();
  expect(called).toEqual([]);
  expect(posted).toEqual([]);
});
