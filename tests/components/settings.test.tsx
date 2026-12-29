import '../../app/hub.css';
import '../../app/styles/account.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { AccountSettings } from '@/components/hub/account-settings';
import { SettingsPanel, SignOutButton } from '@/components/hub/settings';
import { defaultPreferences } from '@/lib/accounts/preferences';
import { defaultPrivacy } from '@/lib/social/privacy-options';

const setting = (name: string) =>
  page.getByRole('checkbox', { name, exact: true });
const picker = (name: string) => page.getByRole('radiogroup', { name });
const LOST = 'Not saved. Check your connection and try again.';
/** The row a control stands in, where its own error shows. */
const row = (control: { element(): Element }) =>
  control.element().closest('.setting-row')!;

// The account, in place of the server: it merges what is posted, unless the
// test answers for it.
let signedIn = true;
let posted: Record<string, unknown>[] = [];
let settings: Record<string, unknown> = {};
let privacy: Record<string, unknown> = {};
let answer: (() => Promise<Response>) | null = null;
beforeEach(() => {
  signedIn = true;
  posted = [];
  settings = { ...defaultPreferences };
  privacy = { ...defaultPrivacy };
  answer = null;
  localStorage.removeItem('fearville-sound-settings');
  localStorage.removeItem('fearville:role-tips:account');
  localStorage.removeItem('fearville:keep-awake');
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST' && url !== '/api/accounts/presence') {
      const body = JSON.parse(init.body as string);
      posted.push(body);
      if (answer) {
        const refused = await answer();
        if (!refused.ok) return refused;
      }
      Object.assign(settings, body.settings);
      Object.assign(privacy, body.privacy);
      return Response.json({});
    }
    if (url === '/api/social') return Response.json({ privacy });
    if (url !== '/api/accounts') return Response.json({});
    return Response.json(
      signedIn
        ? {
            account: { id: 'a', name: 'Ava', role: 'player', handle: 'ava' },
            profile: { settings },
            providers: { google: true, apple: true },
            connections: ['google'],
            pending: { requests: 0, invites: 0 },
          }
        : { account: null },
    );
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove('larger-text', 'reduce-motion');
  await page.viewport(390, 844);
});

const open = async (children = <SettingsPanel />) => {
  const view = await render(<AccountProvider>{children}</AccountProvider>);
  await expect.element(setting('Reduce motion')).toBeEnabled();
  return view;
};
/** The page again, as after a reload. */
async function reopen(view: Awaited<ReturnType<typeof open>>) {
  await view.unmount();
  return open();
}

test('every switch saves itself alone, and there is no Save button', async () => {
  const view = await open();
  await expect
    .element(page.getByRole('button', { name: /save/i }))
    .not.toBeInTheDocument();
  const switches = [
    ['Mute when the app is in the background', 'muteInBackground'],
    ['Vibration', 'vibration'],
    ['Reduce motion', 'reducedMotion'],
    ['Larger text', 'largerText'],
    ['Keep screen awake during games', 'keepAwake'],
    ['Show role tips', 'showTips'],
    ['Ask before one-time abilities', 'askOnce'],
    ['Show online status to friends', 'showOnline'],
  ] as const;
  for (const [name, key] of switches) {
    const next = !defaultPreferences[key];
    await setting(name).click();
    expect(posted.splice(0)).toEqual([
      { action: 'settings', settings: { [key]: next } },
    ]);
  }
  await reopen(view);
  for (const [name, key] of switches)
    expect((setting(name).element() as HTMLInputElement).checked, name).toBe(
      !defaultPreferences[key],
    );
});

test('each privacy choice saves itself alone', async () => {
  const view = await open();
  const requests = setting('Receive friend requests');
  const invites = setting('Receive game invitations');
  await expect.element(requests).toBeEnabled();
  await requests.click();
  await invites.click();
  await picker('Record visibility')
    .getByRole('radio', { name: 'Public' })
    .click();
  await picker('Game history visibility')
    .getByRole('radio', { name: 'Only me' })
    .click();
  expect(posted).toEqual(
    [
      { requests: 'nobody' },
      { invites: 'nobody' },
      { stats: 'public' },
      { history: 'private' },
    ].map((choice) => ({ action: 'privacy', privacy: choice })),
  );
  await reopen(view);
  await expect.element(requests).toBeEnabled();
  await expect.element(requests).not.toBeChecked();
  await expect.element(invites).not.toBeChecked();
  for (const [name, choice] of [
    ['Record visibility', 'Public'],
    ['Game history visibility', 'Only me'],
  ]) {
    await expect
      .element(picker(name).getByRole('radio', { name: choice }))
      .toBeChecked();
    // Three choices, one control for each value.
    expect(picker(name).getByRole('radio').elements()).toHaveLength(3);
  }
});

test('a change that cannot be saved goes back and says why beside its control', async () => {
  await open();
  await expect.element(setting('Receive friend requests')).toBeEnabled();
  answer = () => Promise.reject(new TypeError('Failed to fetch'));
  for (const [name, on] of [
    ['Reduce motion', false],
    ['Show role tips', true],
    ['Receive friend requests', true],
  ] as const) {
    const control = setting(name);
    await control.click();
    await vi.waitFor(() =>
      expect(row(control).querySelector('[role="alert"]')).toHaveTextContent(
        LOST,
      ),
    );
    expect((control.element() as HTMLInputElement).checked, name).toBe(on);
  }
  const record = picker('Record visibility');
  await record.getByRole('radio', { name: 'Only me' }).click();
  await vi.waitFor(() =>
    expect(row(record).querySelector('[role="alert"]')).toHaveTextContent(LOST),
  );
  await expect
    .element(record.getByRole('radio', { name: 'Friends' }))
    .toBeChecked();
  expect(document.documentElement).not.toHaveClass('reduce-motion');

  // The server's own reason, and it leaves with the next try that works.
  answer = () =>
    Promise.resolve(Response.json({ error: 'Slow down.' }, { status: 429 }));
  await setting('Reduce motion').click();
  await expect.element(page.getByText('Slow down.')).toBeVisible();
  answer = null;
  await setting('Reduce motion').click();
  await expect.element(page.getByText('Slow down.')).not.toBeInTheDocument();
  await expect.element(setting('Reduce motion')).toBeChecked();
});

test('on, off and on quickly ends on, also after the page opens again', async () => {
  const view = await open();
  const release: (() => void)[] = [];
  answer = () =>
    new Promise((resolve) => release.push(() => resolve(Response.json({}))));
  const calm = setting('Reduce motion');
  for (let tap = 0; tap < 3; tap++) await calm.click();
  expect(posted).toHaveLength(1);
  release.shift()!();
  await new Promise((resolve) => setTimeout(resolve, 50));
  // The first request already said on.
  expect(posted).toHaveLength(1);
  // Off and on again while the off is under way: the on follows it.
  await calm.click();
  await calm.click();
  expect(posted).toHaveLength(2);
  release.shift()!();
  await vi.waitFor(() => expect(posted).toHaveLength(3));
  release.shift()!();
  await vi.waitFor(() => expect(settings.reducedMotion).toBe(true));
  expect(posted.map((body) => body.settings)).toEqual([
    { reducedMotion: true },
    { reducedMotion: false },
    { reducedMotion: true },
  ]);
  answer = null;
  await reopen(view);
  await expect.element(calm).toBeChecked();
});

test('a guest’s settings stay on the device, and nothing is sent', async () => {
  signedIn = false;
  localStorage.setItem('fearville:keep-awake', 'false');
  const view = await open();
  await expect
    .element(setting('Keep screen awake during games'))
    .not.toBeChecked();
  await setting('Show role tips').click();
  await setting('Reduce motion').click();
  await setting('Larger text').click();
  await expect.element(setting('Ask before one-time abilities')).toBeChecked();
  await setting('Ask before one-time abilities').click();
  await reopen(view);
  await expect
    .element(setting('Ask before one-time abilities'))
    .not.toBeChecked();
  await expect.element(setting('Show role tips')).not.toBeChecked();
  await expect.element(setting('Reduce motion')).toBeChecked();
  await expect.element(setting('Larger text')).toBeChecked();
  expect(posted).toEqual([]);
  await expect
    .element(page.getByRole('heading', { name: 'Privacy' }))
    .not.toBeInTheDocument();
  await expect
    .element(setting('Show online status to friends'))
    .not.toBeInTheDocument();
});

test('only a signed-in player can sign out, and can retry after an error', async () => {
  const button = page.getByRole('button', { name: 'Sign out' });
  const view = await open(
    <>
      <SettingsPanel />
      <SignOutButton />
    </>,
  );
  await expect.element(button).toBeEnabled();
  answer = async () => Response.json({ error: 'Try again.' }, { status: 503 });
  await button.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Try again.');
  expect(posted).toEqual([{ action: 'signout' }]);
  await expect.element(button).toBeEnabled();
  await view.unmount();
  signedIn = false;
  await open(
    <>
      <SettingsPanel />
      <SignOutButton />
    </>,
  );
  await expect.element(page.getByText(/Sign in to keep/)).toBeVisible();
  await expect.element(button).not.toBeInTheDocument();
});

test('deleting the account waits for the typed DELETE, behind the one red button', async () => {
  const act = vi.fn(() => Promise.resolve());
  await open(
    <AccountSettings email="ava@example.com" busy={false} error="" act={act} />,
  );
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await expect.element(signOut).toBeEnabled();
  expect(row(signOut).previousElementSibling).toBeNull();
  expect(row(signOut).nextElementSibling).toHaveTextContent('ava@example.com');
  expect(document.querySelectorAll('.danger')).toHaveLength(1);
  await page.getByRole('button', { name: 'Delete account' }).click();
  const dialog = page.getByRole('alertdialog');
  const confirm = dialog.getByRole('button', { name: 'Delete account' });
  const typed = dialog.getByRole('textbox', { name: 'Type DELETE to confirm' });
  for (const text of ['', 'delete', 'DELET']) {
    await typed.fill(text);
    await expect.element(confirm).toBeDisabled();
  }
  await typed.fill('DELETE');
  // Closed and opened again, it has to be typed again.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect.element(confirm).toBeDisabled();
  expect(act).not.toHaveBeenCalled();
  await typed.fill('DELETE');
  await confirm.click();
  expect(act).toHaveBeenCalledExactlyOnceWith('delete', 'DELETE');
});

test('at 320px with Larger text every control fits and is large enough to touch', async () => {
  settings.largerText = true;
  await page.viewport(320, 640);
  await open();
  await expect.element(setting('Receive friend requests')).toBeEnabled();
  expect(document.documentElement).toHaveClass('larger-text');
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  for (const target of document.querySelectorAll('.check-setting, .bubble')) {
    const { left, right, height } = target.getBoundingClientRect();
    expect(height, target.textContent!).toBeGreaterThanOrEqual(44);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(320);
  }
});
