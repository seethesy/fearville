// Shared steps for the browser smoke suite.
import { AxeBuilder } from '@axe-core/playwright';
import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
  type Route,
  type WebSocketRoute,
} from '@playwright/test';
import { resetSwitch, setSwitch } from '../local-switches.ts';
import { ALLOWED, judge, type Screen } from './accessibility';
import { OPENED_KEY } from '../../lib/first-paint.ts';
import { MOTION, MOTION_OFF_KEY } from '../../lib/motion.ts';

/**
 * Turn the app's animations on for every page this page or browser opens
 * from now on (playwright.config.ts starts each spec with them off). The
 * session counts as already open, so the opening animation does not cover
 * the page for its two seconds; first-open.spec.ts checks that one.
 */
export async function motionOn(target: Page | BrowserContext) {
  await target.addInitScript(
    ({ off, opened }) => {
      localStorage.removeItem(off);
      sessionStorage.setItem(opened, '1');
    },
    { off: MOTION_OFF_KEY, opened: OPENED_KEY },
  );
}

/**
 * Open every page from now on as the iPhone app does: the real adapter
 * (lib/native/capacitor.ts) over an empty stand-in for Capacitor.
 */
export const inTheApp = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(window, {
      Capacitor: {
        isNativePlatform: () => true,
        isPluginAvailable: () => false,
        Plugins: {},
      },
    });
  });

/**
 * Set remote switches for the tests of this file or `describe`, and put them
 * back to how they start afterwards. The Ritual of Divination starts off, so
 * a spec that plays or sets it up turns `rite.ritual` on.
 */
export function withSwitches(switches: Record<string, 'on' | 'off'>) {
  test.beforeAll(async () => {
    const { baseURL } = test.info().project.use;
    for (const [key, value] of Object.entries(switches))
      await setSwitch(baseURL!, key, value);
  });
  test.afterAll(async () => {
    const { baseURL } = test.info().project.use;
    for (const key of Object.keys(switches)) await resetSwitch(baseURL!, key);
  });
}

/**
 * Put the page's time in the spec's hands, before the page opens: from then
 * on {@link passTime} moves it. Until it is moved it runs at its usual pace.
 * One clock serves every page of a browser context, a second tab included.
 */
export async function controlTime(page: Page) {
  await page.clock.install();
}

/**
 * Let `ms` milliseconds pass at once on every page of the browser context
 * ({@link controlTime} first): each timer and animation frame due in that
 * time runs, in order, `Date` and `performance.now` move on, and CSS and
 * scripted animations already playing move on as far. The server's time does
 * not move.
 */
export async function passTime(page: Page, ms: number) {
  await Promise.all(
    page
      .context()
      .pages()
      .map((open) =>
        open.evaluate((by) => {
          for (const animation of document.getAnimations()) {
            if (animation.playState !== 'running') continue;
            // One that follows the scroll position does not run on time.
            if (animation.timeline !== document.timeline) continue;
            const at = Number(animation.currentTime) + by;
            const end = animation.effect?.getComputedTiming().endTime;
            if (at >= Number(end)) animation.finish();
            else animation.currentTime = at;
          }
        }, ms),
      ),
  );
  await page.clock.runFor(ms);
}

/**
 * An accepted dialog shows Done for a moment and then closes. The moment
 * starts when the server answers, so time passes until the dialog is gone.
 * Needs {@link controlTime}.
 */
export async function closesAfterDone(dialog: Locator) {
  await expect(async () => {
    await passTime(dialog.page(), MOTION.done);
    await expect(dialog).toBeHidden({ timeout: 100 });
  }).toPass({ intervals: [50, 100, 100, 250], timeout: 15_000 });
}

/**
 * Rating prompts go to a random sample (lib/feedback/client.ts). Keep
 * Math.random below every sample rate, so this browser is always asked.
 */
export async function askForFeedback(page: Page) {
  await page.addInitScript(() => {
    const random = Math.random;
    Math.random = () => random() * 0.25;
  });
}

/**
 * Tutorial popups appear on a first visit and cover the table. Skip each one
 * whenever it would block an action. Tutorials queue, so skipping one can
 * open the next in the same moment and the popup never leaves the page:
 * skip until none is left, and don't wait for the first to be gone.
 */
export async function skipTutorials(page: Page) {
  const tutorial = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('button', { name: 'Skip', exact: true }) });
  const skip = tutorial
    .getByRole('button', { name: 'Skip', exact: true })
    .first();
  await page.addLocatorHandler(
    tutorial,
    async () => {
      // The card follows its spotlight while the table scrolls. Enter
      // activates the button without waiting for a stable pointer target.
      // A queued tutorial can replace the current one without a gap.
      for (let queued = 0; queued < 10; queued++) {
        if (!(await skip.isVisible())) return;
        try {
          await skip.press('Enter', { timeout: 2_000 });
        } catch (error) {
          // A timed game event can close the card before the key press.
          if (await skip.isVisible()) throw error;
          return;
        }
      }
      if (await skip.isVisible())
        throw Error('Tutorial queue did not clear after ten skips.');
    },
    { noWaitAfter: true },
  );
}

/**
 * Private night popups (a role's glimpse or introduction) open over the table
 * when the Sandbox Storyteller views a seat. Close them.
 */
export async function closeNightPopups(page: Page) {
  const popup = page.getByRole('dialog', {
    name: /^(The Nightstalker’s glimpse|Your team introduction|Your card, face down)$/,
  });
  await page.addLocatorHandler(popup, async () => {
    await page.keyboard.press('Escape');
  });
}

/**
 * `/api/staging` allows 30 requests a minute per client address (`limited`
 * reads `cf-connecting-ip`, which only Cloudflare sets in production). A
 * shard opens fixtures faster than that, so each open comes from its own
 * address.
 */
function fixtureAddress() {
  return {
    'cf-connecting-ip': `fixture-spec-${Math.random().toString(36).slice(2)}`,
  };
}

/**
 * Reset a named staging fixture (lib/staging/fixtures.ts) through
 * `/api/staging`, which also signs this browser in as its Storyteller, then
 * open the table. Callers wait for the element they need, never for network
 * idle: the table keeps a socket open and polls.
 */
export async function openFixture(page: Page, fixture: string) {
  const response = await page.request.post('/api/staging', {
    data: { action: 'open', fixture },
    headers: fixtureAddress(),
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.goto('/table');
}

/**
 * The `@webkit` tag for the phone run of a test that runs at several widths; a
 * test with one run ends its title with the tag itself. A tagged test also
 * runs in WebKit, Safari's engine, on an iPhone profile (the `webkit` project
 * in playwright.config.ts; CI only). About twenty tests carry it: one or two
 * for each main thing a player or the Storyteller does on a phone.
 *
 * Left out because Linux WebKit cannot run them, not because the app fails:
 * - Music (music): it cannot be relied on to play the app's audio files.
 * - The signed-in home (home-signed-in): it does not send the account's
 *   Secure cookie to the test server, which has no https.
 * - Moving focus with Tab (end-game, nav-shell, phase-banner, role-buttons):
 *   WebKit's Tab skips buttons and links, and an iPhone has no Tab key.
 */
export const onPhone = (phone: boolean) => (phone ? ' @webkit' : '');

/** Phone and desktop sizes for the hub and Puzzle Room checks. */
export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1280, height: 800 };

/** The page itself never scrolls sideways at the current width. */
export async function expectNoSidewaysScroll(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const root = document.scrollingElement!;
        return root.scrollWidth - root.clientWidth;
      }),
    )
    .toBeLessThanOrEqual(0);
}

/**
 * Scan the page as it stands with axe, and fail on faults of serious or
 * critical impact that accessibility-allowlist.json does not name for this
 * screen, or on an entry there that no longer matches. Tutorials must be out
 * of the way first (`skipTutorials`), and the screen loaded.
 */
export async function expectAccessible(page: Page, screen: Screen) {
  const { violations } = await new AxeBuilder({ page })
    .options({ resultTypes: ['violations'] })
    .analyze();
  const found = violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .flatMap(({ id, impact, help, nodes }) =>
      nodes.map((node) => ({
        rule: id,
        impact: String(impact),
        help,
        target: String(node.target.at(-1)),
      })),
    );
  const matches = await page.evaluate(
    ([targets, selectors]) =>
      targets.map((target) =>
        selectors.filter((selector) =>
          document.querySelector(target)?.matches(selector),
        ),
      ),
    [
      found.map((fault) => fault.target),
      ALLOWED.map((entry) => entry.selector),
    ],
  );
  expect(
    judge(
      screen,
      found.map((fault, i) => ({ ...fault, matches: matches[i] })),
    ),
    `accessibility faults: ${screen}`,
  ).toEqual([]);
}

/** The element's box lies inside the viewport's width. */
export async function expectWithinWidth(locator: Locator) {
  const width = locator.page().viewportSize()!.width;
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  expect(box.x, 'starts left of the screen').toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width, 'ends right of the screen').toBeLessThanOrEqual(
    width + 1,
  );
}

/**
 * Sign this browser in as the staging demo account and create an
 * ordinary lobby, which live players can join (fixture tables are Sandbox
 * tables and refuse them). Lobby creation is limited to 5 a minute per client
 * address (`limited` reads `cf-connecting-ip`, which only Cloudflare sets in
 * production), so each lobby is created from its own address and a shard
 * never waits out the limit. `online` makes it an Online Play table.
 * Returns the lobby code.
 */
export async function createLobby(
  page: Page,
  name: string,
  options: { online?: boolean } = {},
) {
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  const created = await page.request.post('/api/session', {
    data: { action: 'create', name, ...options },
    headers: {
      'cf-connecting-ip': `lobby-spec-${Math.random().toString(36).slice(2)}`,
    },
  });
  expect(created.ok(), await created.text()).toBe(true);
  return ((await created.json()) as { code: string }).code;
}

/** An empty stump of a lobby's ring: a tap sits or moves the player there. */
export const emptySeat = (page: Page, seat: number) =>
  page.getByRole('button', { name: new RegExp(`^Seat ${seat}, empty`) });
/** The viewer's own seat in a lobby's ring; without a number, any seat. */
export const ownSeat = (page: Page, seat?: number) =>
  page.getByRole('button', {
    name: new RegExp(`^Seat ${seat ?? '\\d+'}, .+, you$`),
  });
/** What a player without a seat reads in the lobby. */
export const noSeatYet = (page: Page) =>
  page.getByText('Tap a seat to sit down', { exact: true });

/** Answer the open "Take a seat" popup with a name and go to the table. */
export async function takeSeat(page: Page, name: string) {
  const popup = page.getByRole('dialog');
  await popup
    .getByRole('textbox', { name: 'Your name at the table' })
    .fill(name);
  await popup.getByRole('button', { name: 'Take a seat' }).click();
  await page.waitForURL('**/table');
}

/** Join a lobby as a guest (no account) with its code and a name. */
export async function joinAsGuest(page: Page, code: string, name: string) {
  await page.goto('/?join=' + code);
  await takeSeat(page, name);
}

/**
 * Like {@link openFixture}, with the table's seat count and script
 * (docs/staging.md), for example a 9-seat Standard lobby.
 */
export async function openSizedFixture(
  page: Page,
  fixture: string,
  options: {
    seats?: number;
    script?: 'horrors' | 'horrorsPlus' | 'holyMoonStars' | 'celestialsPlus';
  },
) {
  const response = await page.request.post('/api/staging', {
    data: { action: 'open', fixture, ...options },
    headers: fixtureAddress(),
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.goto('/table');
}

/**
 * Give the table a timer the Sandbox never runs: rewrite each view the page
 * receives, by the socket or by the polling fallback, so its phase clock
 * has `deadline` seconds left (0 for none) or `remaining` seconds kept while
 * paused, out of two minutes. The Storyteller's view gains the timer
 * controls a timed phase has.
 */
export async function withTimer(
  page: Page,
  timer: () => { deadline: number; remaining: number },
) {
  const patch = (view: Record<string, unknown>) => {
    const { deadline, remaining } = timer();
    const now = Number(view.serverNow) || Date.now();
    view.deadline = deadline ? now + deadline * 1000 : null;
    view.remaining = remaining;
    view.timerLength = 120;
    if (view.host && Array.isArray(view.controls)) {
      const token = { key: 'phaseToken', label: '', type: 'hidden', value: '' };
      view.controls = [
        ...view.controls,
        deadline
          ? {
              action: 'pause',
              title: 'Pause timer',
              description: 'Pause for everyone.',
              fields: [token],
            }
          : {
              action: 'resume',
              title: 'Resume timer',
              description: 'Continue the shared countdown.',
              fields: [token],
            },
        {
          action: 'extend',
          title: 'Change the time',
          description: 'Add seconds to this timer, or take them off.',
          fields: [
            token,
            { key: 'seconds', label: 'Seconds', type: 'number', value: 15 },
          ],
        },
      ];
    }
    return view;
  };
  await rewriteViews(page, patch);
}

/** Pass each view the page receives, by socket or by polling, through `patch`. */
export async function rewriteViews(
  page: Page,
  patch: (view: Record<string, unknown>) => Record<string, unknown>,
) {
  await page.route('**/api/game?*', async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const view = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: patch(view) });
  });
  await page.routeWebSocket(/\/api\/table\/socket/, (ws: WebSocketRoute) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        data?: Record<string, unknown>;
        serverNow?: number;
      };
      if (frame.type === 'view' && frame.data) {
        frame.data.serverNow ??= frame.serverNow;
        patch(frame.data);
        ws.send(JSON.stringify(frame));
        return;
      }
      ws.send(message);
    });
  });
}

/**
 * The element takes taps over at least 44 px of height, a
 * comfortable target. Taps are hit-tested 22 px above and below its centre,
 * so a target enlarged by a pseudo-element (the seat chart's Claim buttons)
 * counts as well as the element's own box.
 */
export async function expectTapHeight(locator: Locator) {
  await expect(locator).toBeVisible();
  const hits = await locator.evaluate((el) => {
    // Centred, so a fixed header or tab bar never covers it.
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    return [-21.5, 0, 21.5].map((dy) => {
      const hit = document.elementFromPoint(x, y + dy);
      return !!hit && (hit === el || el.contains(hit));
    });
  });
  expect(hits, 'taps 22 px above, at and below the centre').toEqual([
    true,
    true,
    true,
  ]);
}

/** The smallest phone width the day checks cover. */
export const SMALL_PHONE = { width: 320, height: 640 };

export type Box = { x: number; y: number; width: number; height: number };

/** The visible element's bounding box (it must be rendered). */
export async function boxOf(locator: Locator): Promise<Box> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, 'element has no box').not.toBeNull();
  return box!;
}

/** True when two boxes share more than a hairline of area. */
export function overlaps(a: Box, b: Box, tolerance = 1) {
  return (
    a.x + a.width - tolerance > b.x &&
    b.x + b.width - tolerance > a.x &&
    a.y + a.height - tolerance > b.y &&
    b.y + b.height - tolerance > a.y
  );
}

/** No two of the named boxes overlap. */
export function expectNoOverlap(boxes: [string, Box][]) {
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      expect(
        overlaps(boxes[i][1], boxes[j][1]),
        `${boxes[i][0]} overlaps ${boxes[j][0]}`,
      ).toBe(false);
}

/**
 * Switch the Sandbox Storyteller's point of view to a seat (or back
 * to "Storyteller") and wait until the table shows it. Works for the native
 * "Point of view" select and for a radiogroup of the same name. Close any
 * open dialog first: a modal hides the switcher.
 */
export async function viewAs(page: Page, name: string) {
  const select = page.getByRole('combobox', { name: 'Point of view' });
  const radios = page.getByRole('radiogroup', { name: 'Point of view' });
  await expect(select.or(radios)).toBeVisible();
  if (await select.isVisible()) await select.selectOption({ label: name });
  else await radios.getByRole('radio', { name, exact: true }).click();
  // A dialog that opens for the new seat hides the toolbar from the
  // accessibility tree, so match its text rather than its role.
  await expect(
    page.getByText(
      name === 'Storyteller' ? 'Storyteller view' : `Viewing as ${name}`,
      { exact: true },
    ),
  ).toBeAttached();
  // The toolbar changes at once; the table's tabs change only when the new
  // view arrives, which the sidebar's identity line shows.
  await expect(page.locator('.table-header .table-identity')).toHaveText(
    name === 'Storyteller' ? 'STORYTELLER' : name,
  );
}

/** The Storyteller's lanterns at night, one for each task. */
export const nightPath = (page: Page) =>
  page.getByRole('list', { name: 'Tonight’s order' }).locator(':scope > li');

/** A task's lantern, e.g. "Succubus", whoever holds the role. */
export const lantern = (page: Page, task: string) =>
  nightPath(page).filter({
    has: page.locator('h3, .night-name > strong').getByText(task, {
      exact: true,
    }),
  });

/** The open task: everything it needs, in the gold frame. */
export const openTask = (page: Page, task: string) =>
  page.getByRole('region', { name: new RegExp(`^${task}( · |$)`) });

/** The seat that acts in a Storyteller night task, read from its lantern. */
export async function nightTaskPlayer(page: Page, task: string) {
  const item = lantern(page, task);
  await expect(item).toHaveCount(1);
  return /Player \d+/.exec(
    (await item
      .locator('.night-card-head p, .night-name > small')
      .textContent()) ?? '',
  )![0];
}

/** The Storyteller resolves the open Monster task with this victim. */
export async function killTonight(page: Page, victim: string) {
  const monster = openTask(page, 'Monster');
  await monster
    .getByRole('group', { name: 'Chosen player' })
    .getByRole('button', { name: new RegExp(`^${victim}(?!\\d)`) })
    .click();
  await monster.getByRole('button', { name: 'Resolve' }).click();
  await expect(lantern(page, 'Monster')).toContainText('Done');
}

/** Skip the open task, through the question it asks first. */
export async function skipNightTask(page: Page, task: string) {
  await openTask(page, task)
    .getByRole('button', { name: 'Skip', exact: true })
    .click();
  const confirm = page.getByRole('alertdialog', {
    name: new RegExp(`^Skip ${task}( · Player \\d+)?\\?$`),
  });
  await confirm.getByRole('button', { name: 'Skip task' }).click();
  await expect(openTask(page, task)).toHaveCount(0);
}

/**
 * Night 2 without the Night Rite: the Monster kills `victim`, the rest of the
 * night is skipped and the feared neighbor chosen, so one tap announces it.
 */
export async function readyDawn(page: Page, victim: string) {
  await killTonight(page, victim);
  for (const task of ['Succubus', 'Judge', 'Tracker'])
    await skipNightTask(page, task);
  await page.getByRole('button', { name: 'Go to dawn' }).click();
  await page
    .getByRole('group', { name: 'Which neighbor is feared next night?' })
    .getByRole('button')
    .first()
    .click();
  const announce = page.getByRole('button', { name: 'Announce 1 death' });
  await expect(announce).toBeEnabled();
  return announce;
}

/**
 * Tab and Shift+Tab keep focus inside an open dialog.
 * Presses each key `presses` times and checks the focused element after
 * every press.
 */
export async function expectFocusTrapped(dialog: Locator, presses = 30) {
  const page = dialog.page();
  const inside = () =>
    dialog.evaluate((el) => el.contains(document.activeElement));
  await expect(dialog).toBeVisible();
  for (const key of ['Tab', 'Shift+Tab'])
    for (let i = 0; i < presses; i++) {
      await page.keyboard.press(key);
      expect(await inside(), `${key} press ${i + 1} left the dialog`).toBe(
        true,
      );
    }
}

/**
 * Open a table tab by its sidebar label. On a phone the Storyteller's bar
 * holds three tabs and More, which lists the rest (Controls, Recap, Rules).
 */
export async function openTab(page: Page, name: string) {
  // The table's own tabs, not the tabs inside a tab (Notes has My notes).
  const tab = page
    .getByRole('tablist', { name: 'Game navigation' })
    .getByRole('tab', { name });
  const more = page.getByRole('button', { name: 'More', exact: true });
  await expect(tab.or(more).first()).toBeVisible();
  if (await tab.isVisible()) {
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    return;
  }
  await more.click();
  await page
    .getByRole('menuitemradio', { name: name.replace('Session ', '') })
    .click();
  await expect(more).toHaveAttribute('data-current', 'true');
}

/**
 * Open the Storyteller's in-play Seats tab and return a player's row: a
 * table row on a PC, and on a phone the button that opens their sheet.
 */
export async function seatRow(page: Page, name: string) {
  await openTab(page, 'Seats');
  return page
    .getByRole('tabpanel', { name: 'Seats' })
    .locator('tbody tr, .seat-item')
    .filter({ has: page.getByText(name, { exact: true }) });
}

/** Open a player's sheet from their row in the Seats tab. */
export async function openSeat(page: Page, name: string) {
  const row = await seatRow(page, name);
  const edit = row.getByRole('button', { name: /^Edit seat \d+ · / });
  await ((await edit.count()) ? edit : row).click();
  const sheet = page.getByRole('dialog', { name, exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}

/**
 * Save an open player's sheet. With another role or life (`asks`) it asks one
 * question first.
 */
export async function saveSeat(page: Page, sheet: Locator, asks = false) {
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  if (asks)
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Save', exact: true })
      .click();
  await expect(sheet).toBeHidden();
}

/**
 * Open a step of the Storyteller's Setup tab (the lobby's second tab): Roles,
 * Seats, Setup or Night Rite.
 */
export async function openSetupStep(page: Page, name: string) {
  await openTab(page, 'Setup');
  const step = page
    .getByRole('navigation', { name: 'Setup steps' })
    .getByRole('button', { name: new RegExp(`^${name},`) });
  await step.click();
  await expect(step).toHaveAttribute('aria-current', 'step');
}

/**
 * Choose from one of the Roles step's dropdowns ("Script" or "Preset"): open
 * it, pick the option and wait for the button to name it.
 */
export async function chooseFromDropdown(
  page: Page,
  label: 'Script' | 'Preset',
  option: string,
) {
  const roles = page.getByRole('region', { name: 'Roles step' });
  const trigger = roles.getByRole('button', {
    name: new RegExp(`^${label}: `),
  });
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await roles
    .getByRole('radiogroup', { name: label })
    .getByRole('radio', { name: option, exact: true })
    .click();
  await expect(trigger).toHaveAccessibleName(`${label}: ${option}`);
}

/**
 * In the Seats step, place every role (and, unless `curses` is false, every
 * curse) still in To place, one at a time: tap its chip, then the first
 * player without a role, or for a curse the first one it may go on. Opens
 * the Seats step first.
 */
export async function placeRoleSet(page: Page, { curses = true } = {}) {
  await openSetupStep(page, 'Seats');
  const step = page.getByRole('region', { name: 'Seats step' });
  const chips = step
    .getByRole('region', { name: 'To place' })
    .getByRole('button', {
      name: curses ? /, not placed$/ : /(?<! curse), not placed$/,
    });
  for (let left = await chips.count(); left > 0; left--) {
    const name = (await chips.first().getAttribute('aria-label'))!;
    await chips.first().click();
    // A role goes to a player without one, a curse to one without a curse:
    // their role takes it.
    await (
      name.includes(' curse, ')
        ? step.locator('[data-place-chip^="role:"][aria-label^="Place "]')
        : step.locator('button.place-here')
    )
      .first()
      .click();
    await expect(chips).toHaveCount(left - 1);
  }
}

/**
 * Rewrite every view the page receives, by the socket or by the polling
 * fallback, with `patch` (for what the Sandbox never does, such as running a
 * timer). Call `page.unrouteAll({ behavior: 'ignoreErrors' })` before the
 * test ends so a poll in flight does not read a disposed response.
 */
/** The player tiles of a night choice in the Tonight card. */
export const choiceTiles = (page: Page, label: string | RegExp) =>
  page
    .getByRole('region', { name: 'Tonight' })
    .getByRole('group', { name: label });

/** One tile of a night choice: its name may go on with the viewer's note. */
export const playerTile = (choose: Locator, name: string) =>
  choose
    .getByRole('button')
    .filter({ has: choose.page().getByText(name, { exact: true }) });

/** The names on the tiles that can be chosen, once one can be. */
export async function openTiles(choose: Locator) {
  const open = choose.getByRole('button', { disabled: false });
  await expect(open.first()).toBeVisible();
  return open.locator('strong').allInnerTexts();
}

export async function patchViews(
  page: Page,
  patch: (view: Record<string, unknown>) => void,
  /** Drop the socket's deltas, so the page only changes on whole views. */
  {
    dropDeltas = false,
    answer,
  }: {
    dropDeltas?: boolean;
    /** Answer an action in the server's place: an error, '' for taken, or
     * null to pass it on; 'drop' cuts the connection. */
    answer?: (command: Record<string, unknown>) => string | null;
  } = {},
) {
  await page.route('**/api/game?*', async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const view = (await response.json()) as Record<string, unknown>;
    patch(view);
    await route.fulfill({ response, json: view });
  });
  await page.routeWebSocket(/\/api\/table\/socket/, (ws: WebSocketRoute) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        id?: string;
        command?: Record<string, unknown>;
      };
      const error =
        frame.type === 'action' ? answer?.(frame.command ?? {}) : null;
      if (error === undefined || error === null) server.send(message);
      else if (error === 'drop') void ws.close();
      else
        ws.send(
          JSON.stringify({
            type: 'ack',
            id: frame.id,
            ok: !error,
            status: error ? 400 : 200,
            ...(error ? { error } : {}),
          }),
        );
    });
    server.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        data?: Record<string, unknown>;
        serverNow?: number;
      };
      if (frame.type === 'view' && frame.data) {
        frame.data.serverNow ??= frame.serverNow;
        patch(frame.data);
        ws.send(JSON.stringify(frame));
        return;
      }
      if (dropDeltas && frame.type === 'delta') return;
      ws.send(message);
    });
  });
}

/**
 * Have the table read its view again, as it does when its page is shown
 * again. A page already waiting for a view asks for no second one, so this
 * repeats until a request has gone out.
 */
export async function refetch(page: Page) {
  let asked = false;
  const watch = (request: { url: () => string }) => {
    if (request.url().includes('/api/game?')) asked = true;
  };
  page.on('request', watch);
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    expect(asked).toBe(true);
  }).toPass({ intervals: [50] });
  page.off('request', watch);
}

/**
 * Make the table page throw the next time it renders, as a bug in it would:
 * every view it reads has a player that is not there, and the table's socket,
 * which would bring a sound one, stays closed. Returns the way back.
 */
export async function breakTable(page: Page) {
  const reads = '**/api/game?*',
    socket = /\/api\/table\/socket/;
  let broken = true;
  await page.route(reads, async (route: Route) => {
    if (!broken || route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const view = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...view, players: [null] } });
  });
  await page.routeWebSocket(socket, (ws: WebSocketRoute) => {
    if (broken) void ws.close();
    else ws.connectToServer();
  });
  return () => {
    broken = false;
  };
}

/**
 * Make the site's own frame throw as well as the page in it: the account the
 * navigation shell shows has a name that cannot be shown.
 */
export async function breakShell(page: Page) {
  await page.route('**/api/accounts', async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const state = (await response.json()) as Record<string, unknown>;
    await route.fulfill({
      response,
      json: { ...state, account: { id: 'a', role: 'player', name: {} } },
    });
  });
}
