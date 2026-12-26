import '../../app/hub.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider, useAccount } from '@/components/hub/account-context';
import { SoundControls } from '@/components/sound-controls';
import { TableAtmosphere } from '@/components/table-atmosphere';
import { defaultPreferences } from '@/lib/accounts/preferences';

const slider = (name: string) => page.getByRole('slider', { name });
const music = slider('Music volume');
const effects = slider('Sound effects volume');
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
const box = (locator: { element(): Element }) =>
  locator.element().getBoundingClientRect();

// The account's answers, in place of the server: what was posted, and a load
// that a test can hold back.
let posted: Record<string, unknown>[] = [];
let settings: Record<string, unknown> | null = null;
beforeEach(() => {
  posted = [];
  settings = null;
  localStorage.removeItem('fearville-sound-settings');
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url === '/api/accounts' && init?.method === 'POST') {
      posted.push(JSON.parse(init.body as string));
      return Promise.resolve(Response.json({}));
    }
    if (url !== '/api/accounts') return Promise.resolve(Response.json({}));
    return Promise.resolve(
      Response.json(
        settings
          ? {
              account: { id: 'a', name: 'Ava', role: 'player' },
              profile: { settings: { ...defaultPreferences, ...settings } },
            }
          : { account: null },
      ),
    );
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove('larger-text');
  await page.viewport(390, 844);
});

const open = (children = <SoundControls />) =>
  render(<AccountProvider>{children}</AccountProvider>);

test('muting keeps the slider’s place and number, and unmuting gives them back', async () => {
  settings = { music: 35 };
  await open();
  await expect.element(music).toHaveValue('35');
  await expect.element(music).toHaveAttribute('aria-valuetext', '35%');
  await expect
    .element(button('Mute music'))
    .toHaveAccessibleDescription('Music on');
  const icon = button('Mute music').element().innerHTML;

  await button('Mute music').click();
  await expect
    .element(button('Unmute music'))
    .toHaveAccessibleDescription('Music muted');
  await expect.element(music).toHaveValue('35');
  await expect.element(music).toHaveAttribute('aria-valuetext', '35%, muted');
  await expect.element(page.getByText('35%', { exact: true })).toBeVisible();
  // Told without colour: another icon.
  expect(button('Unmute music').element().innerHTML).not.toBe(icon);
  // The other control is its own.
  await expect.element(button('Mute sound effects')).toBeVisible();

  await button('Unmute music').click();
  await expect.element(button('Mute music')).toBeVisible();
  await expect.element(music).toHaveValue('35');
});

test('moving a muted slider unmutes it', async () => {
  settings = { sfxMuted: true };
  await open();
  await expect.element(button('Unmute sound effects')).toBeVisible();
  await effects.fill('72');
  await expect.element(button('Mute sound effects')).toBeVisible();
  await expect.element(effects).toHaveAttribute('aria-valuetext', '72%');
});

test('the keyboard moves the slider and works the button', async () => {
  settings = { music: 40 };
  await open();
  await expect.element(button('Mute music')).toBeVisible();
  await userEvent.keyboard('{Tab}');
  await expect.element(music).toHaveFocus();
  await userEvent.keyboard('{ArrowRight}{ArrowRight}');
  await expect.element(music).toHaveValue('42');
  await userEvent.keyboard('{Tab}{Enter}');
  await expect.element(button('Unmute music')).toHaveFocus();
  await userEvent.keyboard(' ');
  await expect.element(button('Mute music')).toHaveFocus();
});

test('changes reach the account in one request that names only the volumes and mutes', async () => {
  settings = { music: 40, reducedMotion: true };
  await open();
  await expect.element(music).toHaveValue('40');
  await vi.waitFor(() =>
    expect(document.documentElement).toHaveClass('reduce-motion'),
  );
  for (const value of ['45', '50', '55']) await music.fill(value);
  await button('Mute sound effects').click();
  await vi.waitFor(() => expect(posted).toHaveLength(1), { timeout: 3000 });
  expect(posted[0]).toEqual({
    action: 'sound',
    sound: { music: 55, sfx: 60, musicMuted: false, sfxMuted: true },
  });
});

test('closing the controls right after a change still saves it', async () => {
  settings = {};
  const { rerender } = await open();
  await expect.element(button('Mute music')).toBeVisible();
  // Signed in once the account's settings are on screen.
  await expect.element(music).toHaveValue('40');
  await new Promise((resolve) => setTimeout(resolve, 100));
  await button('Mute music').click();
  await rerender(<AccountProvider>{null}</AccountProvider>);
  await vi.waitFor(() => expect(posted).toHaveLength(1), { timeout: 3000 });
});

test('a guest’s mute and volume are kept on the device and nothing is sent', async () => {
  const { unmount } = await open();
  await music.fill('25');
  await button('Mute music').click();
  await vi.waitFor(() =>
    expect(localStorage.getItem('fearville-sound-settings')).toContain(
      '"musicMuted":true',
    ),
  );
  await unmount();
  await open();
  await expect.element(button('Unmute music')).toBeVisible();
  await expect.element(music).toHaveValue('25');
  await new Promise((resolve) => setTimeout(resolve, 700));
  expect(posted).toEqual([]);
});

test('a player in person reads that music plays on the Storyteller’s device', async () => {
  await open(
    <TableAtmosphere night={false} music={false}>
      <SoundControls />
    </TableAtmosphere>,
  );
  await expect
    .element(music)
    .toHaveAccessibleDescription(
      'At this table, music plays only on the Storyteller’s device.',
    );
  await expect.element(effects).not.toHaveAccessibleDescription();
});

test('at 320px with Larger text both controls fit and are large enough to touch', async () => {
  settings = { largerText: true };
  await page.viewport(320, 640);
  await open();
  await vi.waitFor(() =>
    expect(document.documentElement).toHaveClass('larger-text'),
  );
  for (const [range, mute] of [
    [music, button('Mute music')],
    [effects, button('Mute sound effects')],
  ]) {
    const track = box(range);
    const target = box(mute);
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
    expect(track.height).toBeGreaterThanOrEqual(44);
    expect(track.width).toBeGreaterThanOrEqual(150);
    expect(track.right).toBeLessThanOrEqual(target.left);
    expect(target.right).toBeLessThanOrEqual(320);
  }
});

test('an account read that began before a change does not undo it', async () => {
  settings = { largerText: false };
  function Comfort() {
    const { preferences, preview, refresh } = useAccount();
    return (
      <>
        <button onClick={() => preview({ ...preferences, largerText: true })}>
          Larger
        </button>
        <button onClick={() => void refresh().then(() => setReads())}>
          Read
        </button>
        <output>{preferences.largerText ? 'larger' : 'normal'}</output>
      </>
    );
  }
  let reads = 0;
  const setReads = () => reads++;
  await open(
    <>
      <Comfort />
      <SoundControls />
    </>,
  );
  await expect.element(music).toHaveValue('40');
  const answer = globalThis.fetch;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const response = await answer(url, init);
    await held;
    return response;
  });
  await button('Read').click();
  await button('Larger').click();
  release();
  await expect.poll(() => reads).toBe(1);
  await expect.element(page.getByText('larger', { exact: true })).toBeVisible();
  // A read that begins later shows what the account holds.
  await button('Read').click();
  await expect.element(page.getByText('normal', { exact: true })).toBeVisible();
});
