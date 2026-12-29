// The alarm at 0:00 at a real table in one room: every player's phone rings,
// the Storyteller's device does not, no volume or mute quiets it, and it
// stops once the Storyteller adds time or starts the next phase. A phone that
// opens the table late rings from its first tap. What is measured is the
// looping sound each page starts and stops, not what is heard.
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  createLobby,
  openTab,
  skipTutorials,
} from './support';
import type { GameView } from '../../lib/game/view.ts';
import { dealRoles, startPicks } from '../start-picks.ts';

/** Each write comes from its own address, so no limit is waited out. */
const address = () => ({
  'cf-connecting-ip': `alarm-spec-${Math.random().toString(36).slice(2)}`,
});
const read = async (request: APIRequestContext) =>
  (await (await request.get('/api/game')).json()) as GameView;
async function act(
  request: APIRequestContext,
  command: Record<string, unknown>,
): Promise<GameView> {
  const { version } = await read(request);
  const response = await request.post('/api/game', {
    data: { ...command, version },
    headers: address(),
  });
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { game: GameView }).game;
}

type Bell = { from: number; to: number | null; level: number };

/** Record each looping sound the page starts, when, and when it stops. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const bells: Bell[] = [];
    (window as unknown as { bells: Bell[] }).bells = bells;
    const mine = new WeakMap<AudioNode, Bell>();
    const levels = new WeakMap<AudioNode, GainNode>();
    const real = (of: object, method: string) =>
      Reflect.get(of, method) as (...args: unknown[]) => unknown;
    const connect = real(AudioNode.prototype, 'connect');
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (to[0] instanceof GainNode) levels.set(this, to[0]);
      return Reflect.apply(connect, this, to);
    } as typeof AudioNode.prototype.connect;
    const start = real(AudioBufferSourceNode.prototype, 'start');
    const stop = real(AudioBufferSourceNode.prototype, 'stop');
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) {
        const level = levels.get(this)?.gain.value ?? 1;
        const bell: Bell = { from: Date.now(), to: null, level };
        mine.set(this, bell);
        bells.push(bell);
      }
      Reflect.apply(start, this, args);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      const bell = mine.get(this);
      if (bell) bell.to = Date.now();
      Reflect.apply(stop, this, args);
    };
  });
}
const bells = (page: Page) =>
  page.evaluate(() => (window as unknown as { bells: Bell[] }).bells);
const ringing = async (page: Page) =>
  (await bells(page)).filter((bell) => bell.to === null).length;

test('at 0:00 the players’ phones ring and the Storyteller’s device does not, until time is added or the next phase starts', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  await listen(page);
  const code = await createLobby(page, 'Alarm Storyteller');
  const seats: BrowserContext[] = [];
  try {
    for (const seat of [1, 2, 3, 4, 5]) {
      const context = await browser.newContext({ viewport: PHONE });
      seats.push(context);
      const joined = await context.request.post('/api/session', {
        data: { action: 'join', name: `Seat ${seat}`, code },
        headers: address(),
      });
      expect(joined.ok(), await joined.text()).toBe(true);
      await act(context.request, { action: 'claimSeat', seat });
    }
    let state = await read(page.request);
    const storyteller = async (command: Record<string, unknown>) => {
      state = await act(page.request, command);
      return state;
    };
    await dealRoles(state, storyteller);
    await storyteller({
      action: 'configure',
      nightChoice: 5,
      discovery: 25,
      discussion: 120,
      nomination: 60,
      defense: 60,
      voting: 60,
    });
    await storyteller({ action: 'start', ...startPicks(state) });
    // The first night is over once its choices have closed.
    await expect
      .poll(
        async () => {
          const { version } = await read(page.request);
          const dawn = await page.request.post('/api/game', {
            data: { action: 'dawn', override: true, version },
            headers: address(),
          });
          return dawn.ok() ? 'dawn' : await dawn.text();
        },
        { timeout: 15_000, intervals: [1_000] },
      )
      .toBe('dawn');
    const started = await read(page.request);
    expect(started.phase).toBe('discovery');
    const end = started.deadline! + (Date.now() - started.serverNow);

    // Two phones, both tapped, one with every sound muted.
    const [ann, ben] = await Promise.all(
      [0, 1].map(async (seat) => {
        const phone = await seats[seat].newPage();
        await listen(phone);
        await skipTutorials(phone);
        await closeNightPopups(phone);
        await phone.goto('/table');
        await openTab(phone, 'Notes');
        return phone;
      }),
    );
    await page.goto('/table');
    await openTab(page, 'Seats');
    await ann.getByRole('button', { name: 'Settings' }).first().click();
    for (const name of ['Mute music', 'Mute sound effects'])
      await ann.getByRole('button', { name }).click();
    await expect(
      ann.getByText('players’ phones ring at full volume'),
    ).toBeVisible();
    expect(await ringing(ann)).toBe(0);

    // Time is up: both ring within a second, over the open Settings too.
    for (const phone of [ann, ben]) {
      await expect.poll(() => ringing(phone), { timeout: 40_000 }).toBe(1);
      const [bell] = await bells(phone);
      expect(bell.level).toBe(1);
      expect(Math.abs(bell.from - end)).toBeLessThan(1_000);
    }
    await expect(ben.getByText('Time’s up').first()).toBeVisible();
    expect(await bells(page)).toEqual([]);

    // A phone opened now is silent until its first tap.
    const late = await seats[2].newPage();
    await listen(late);
    // Playwright's own look at a page counts as a tap to the browser, so the
    // app goes by the taps it sees itself, as in a browser without this API.
    await late.addInitScript(() =>
      Object.defineProperty(navigator, 'userActivation', { value: undefined }),
    );
    await late.goto('/table');
    await expect(late.getByText('Time’s up').first()).toBeVisible();
    expect(await bells(late)).toEqual([]);
    // Closing its popups is a tap too, so they stay open until here.
    await skipTutorials(late);
    await closeNightPopups(late);
    await openTab(late, 'Notes');
    await expect.poll(() => ringing(late)).toBe(1);

    // Added time stops every phone within a second.
    const quiet = async () => {
      const at = Date.now();
      for (const phone of [ann, ben, late]) {
        await expect.poll(() => ringing(phone)).toBe(0);
        expect((await bells(phone)).at(-1)!.to! - at).toBeLessThan(1_000);
      }
    };
    const phaseToken = `${started.day}:${started.night}:discovery`;
    await storyteller({ action: 'extend', seconds: 5, phaseToken });
    await quiet();

    // Those seconds run out too, and the next phase ends the ringing.
    for (const phone of [ann, ben, late])
      await expect.poll(() => ringing(phone), { timeout: 15_000 }).toBe(1);
    await storyteller({ action: 'advance', phaseToken });
    await quiet();
    expect((await read(page.request)).phase).toBe('discussion');
    // One bell for each time it rang: it never stopped to start again.
    expect(await bells(ben)).toHaveLength(2);
    expect(await bells(page)).toEqual([]);
  } finally {
    for (const seat of seats) await seat.close();
  }
});
