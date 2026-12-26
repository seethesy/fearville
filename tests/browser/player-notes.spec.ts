// A player's Notes tab: Players, Roles and My notes tabs; a guess picked from
// a role list (a bottom sheet on a phone, a centred dialog on a PC) with
// Maybe or Confirmed; ruled out roles left out of the list; Cursed and
// Feared marks on chosen nights; and a failed save that shows its error with
// a retry.
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import {
  PHONE,
  boxOf,
  closeNightPopups,
  expectAccessible,
  expectNoSidewaysScroll,
  expectWithinWidth,
  onPhone,
  openFixture,
  openTab,
  skipTutorials,
  viewAs,
} from './support';

const WIDE = { width: 1440, height: 900 };

/** Player 1's saved personal notes, read from the server through the
 * Sandbox point of view. */
async function savedText(page: Page) {
  type Seat = {
    players: { id: string; name: string }[];
    notebook: { text?: string } | null;
  };
  const table = (await (await page.request.get('/api/game')).json()) as Seat;
  const me = table.players.find((p) => p.name === 'Player 1')!.id;
  const seat = (await (
    await page.request.get(`/api/game?pov=${me}`)
  ).json()) as Seat;
  return seat.notebook?.text;
}

/** Day 1 (or another fixture) of the Horrors Sandbox, seen as Player 1, on
 * the Notes tab. */
async function openNotes(page: Page, fixture = 'discussion') {
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, fixture);
  await viewAs(page, 'Player 1');
  await openTab(page, 'Notes');
  await expect(page.getByRole('tablist', { name: 'Notes' })).toBeVisible();
}

/** A tab inside Notes. */
const notesTab = (page: Page, name: string) =>
  page
    .getByRole('tablist', { name: 'Notes' })
    .getByRole('tab', { name, exact: true });

const row = (page: Page, name: string) =>
  page.locator('.notes-player-row').filter({ hasText: name });

type SavedNote = {
  confidence: string;
  marks?: { cursed?: number[]; feared?: number[] };
};
type SeatView = {
  players: { id: string; name: string }[];
  notebook: { players: Record<string, SavedNote> } | null;
};

/** Player 1's saved note about `name`, read from the server through the
 * Sandbox point of view. */
async function savedNote(page: Page, name: string) {
  const table = (await (
    await page.request.get('/api/game')
  ).json()) as SeatView;
  const id = (n: string) => table.players.find((p) => p.name === n)!.id;
  const seat = (await (
    await page.request.get(`/api/game?pov=${id('Player 1')}`)
  ).json()) as SeatView;
  return seat.notebook?.players[id(name)];
}

const savedConfidence = async (page: Page, name: string) =>
  (await savedNote(page, name))?.confidence ?? '';

for (const viewport of [PHONE, WIDE]) {
  const phone = viewport === PHONE;
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport });

    test(`notes open on three tabs, and a guess comes from the role list with Maybe or Confirmed${onPhone(phone)}`, async ({
      page,
    }) => {
      await openNotes(page);
      // No notebook card: no privacy paragraph and no saving line.
      await expect(page.getByText('Notes save automatically.')).toHaveCount(0);
      await expect(page.getByText(/^Private during play\./)).toHaveCount(0);
      await expect(
        page.getByRole('tablist', { name: 'Notes' }).getByRole('tab'),
      ).toHaveText(['Players', 'Roles', 'My notes']);

      const player = row(page, 'Player 2');
      await player.click();
      await expect(player).toHaveAttribute('aria-expanded', 'true');
      if (phone) await expectAccessible(page, 'notes');
      const trigger = page.getByRole('button', {
        name: 'Role guess for Player 2: No guess',
      });
      const sure = page.getByRole('group', { name: 'How sure about Player 2' });
      const maybe = sure.getByRole('button', { name: 'Maybe' });
      const confirmed = sure.getByRole('button', { name: 'Confirmed' });

      // The role list: a search, a filter by side, and the roles as tiles.
      const dialog = page.getByRole('dialog', { name: 'Player 2’s role' });
      const list = dialog.getByRole('group', { name: 'Role for Player 2' });
      await trigger.click();
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole('group', { name: 'Side' }).getByRole('button'),
      ).toHaveText(['All', 'Villagers', 'Travelers', 'Haunts', 'Horrors']);
      // Nothing to take off while no role is noted.
      await expect(
        dialog.getByRole('button', { name: 'No guess' }),
      ).toHaveCount(0);
      const box = await boxOf(dialog);
      if (phone) {
        // A sheet on the bottom edge, the full width of the phone.
        expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThan(2);
        expect(box.x).toBeLessThan(1);
        expect(box.width).toBeGreaterThan(viewport.width - 2);
      } else {
        // A dialog in the middle of the screen.
        expect(
          Math.abs(box.x + box.width / 2 - viewport.width / 2),
        ).toBeLessThan(2);
        expect(box.y + box.height).toBeLessThan(viewport.height - 20);
      }

      // Escape and a tap outside close it.
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await trigger.click();
      await expect(dialog).toBeVisible();
      await page.mouse.click(4, 4);
      await expect(dialog).toBeHidden();

      // A choice closes it; a new guess starts as Maybe.
      await trigger.click();
      const names = await list.getByRole('button').allTextContents();
      const longest = names.reduce((a, b) => (b.length > a.length ? b : a));
      await list.getByRole('button', { name: longest, exact: true }).click();
      await expect(dialog).toBeHidden();
      const picked = page.getByRole('button', {
        name: `Role guess for Player 2: ${longest}`,
      });
      await expect(picked).toBeVisible();
      await expect(maybe).toHaveAttribute('aria-pressed', 'true');

      // The guess, Maybe and Confirmed share one row; a long name is cut off
      // with an ellipsis.
      const [g, m, c] = await Promise.all([
        boxOf(picked),
        boxOf(maybe),
        boxOf(confirmed),
      ]);
      for (const b of [m, c])
        expect(
          Math.abs(b.y + b.height / 2 - (g.y + g.height / 2)),
        ).toBeLessThan(2);
      expect(g.x + g.width).toBeLessThanOrEqual(m.x + 1);
      expect(m.x + m.width).toBeLessThanOrEqual(c.x + 1);
      await expectWithinWidth(confirmed);
      const name = picked.locator('.notes-role-name');
      expect(
        await name.evaluate((el) => getComputedStyle(el).textOverflow),
      ).toBe('ellipsis');
      if (phone)
        expect(
          await name.evaluate((el) => el.scrollWidth > el.clientWidth),
        ).toBe(true);
      await expectNoSidewaysScroll(page);

      // Confirmed replaces Maybe, and the closed row shows the guess.
      await confirmed.click();
      await expect(confirmed).toHaveAttribute('aria-pressed', 'true');
      await expect(maybe).toHaveAttribute('aria-pressed', 'false');
      await player.click();
      await expect(player).toHaveAttribute('aria-expanded', 'false');
      await expect(player.locator('.notes-guess')).toHaveText(
        `${longest}, confirmed`,
      );

      // The guess was saved: it is still there after a reload.
      await expect
        .poll(() => savedConfidence(page, 'Player 2'))
        .toBe('confirmed');
      await page.reload();
      await viewAs(page, 'Player 1');
      await openTab(page, 'Notes');
      await expect(row(page, 'Player 2').locator('.notes-guess')).toHaveText(
        `${longest}, confirmed`,
      );
    });

    test('a role ruled out leaves the role list, and the tab last opened stays open', async ({
      page,
    }) => {
      await openNotes(page);
      await notesTab(page, 'Roles').click();
      const first = page
        .getByRole('button', { name: /: Possible\. Change status$/ })
        .first();
      const role = (await first.getAttribute('aria-label'))!.split(':')[0];
      await first.click();
      await page
        .getByRole('button', { name: `${role}: In play. Change status` })
        .click();
      await expect(
        page.getByRole('button', { name: `${role}: Ruled out. Change status` }),
      ).toBeVisible();

      // Back to Notes from another tab: Roles is still the one shown.
      await openTab(page, 'Game');
      await openTab(page, 'Notes');
      await expect(notesTab(page, 'Roles')).toHaveAttribute(
        'aria-selected',
        'true',
      );

      await notesTab(page, 'Players').click();
      await row(page, 'Player 3').click();
      await page
        .getByRole('button', { name: 'Role guess for Player 3: No guess' })
        .click();
      const dialog = page.getByRole('dialog', { name: 'Player 3’s role' });
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole('button', { name: 'Judge', exact: true }),
      ).toBeVisible();
      await expect(
        dialog.getByRole('button', { name: role, exact: true }),
      ).toHaveCount(0);
      await expect(dialog).toContainText('1 ruled out role is hidden.');
    });

    test(`the roles filter by mark, sit four across and open their ability${onPhone(phone)}`, async ({
      page,
    }) => {
      if (phone) await page.setViewportSize({ width: 320, height: 600 });
      await openNotes(page);
      await notesTab(page, 'Roles').click();
      const tile = (name: string) =>
        page.getByRole('button', { name: new RegExp(`^${name}: `) });
      await tile('Doctor').click();
      await tile('Judge').click();
      await tile('Judge').click();
      await expect(tile('Judge')).toHaveAccessibleName(
        'Judge: Ruled out. Change status',
      );

      const filters = page
        .getByRole('group', { name: 'Show roles' })
        .getByRole('button');
      await expect(filters).toHaveText([
        /^In play 1$/,
        /^Possible \d+$/,
        /^Ruled out 1$/,
      ]);
      if (phone) {
        // The filters fill the row and four tiles fit it, names whole.
        const tiles = page.locator('.notes-roles .role-tile');
        const row = await boxOf(page.locator('.notes-filter').first());
        const [first, fourth, fifth, last] = await Promise.all([
          boxOf(tiles.nth(0)),
          boxOf(tiles.nth(3)),
          boxOf(tiles.nth(4)),
          boxOf(filters.last()),
        ]);
        expect(last.x + last.width).toBeCloseTo(row.x + row.width, 0);
        expect(fourth.y).toBe(first.y);
        expect(fifth.y).toBeGreaterThan(first.y);
        const cut = await page
          .locator('.notes-roles .role-tile-name')
          .evaluateAll((names) =>
            names
              .filter((el) => el.scrollWidth > el.clientWidth + 1)
              .map((el) => el.textContent),
          );
        expect(cut).toEqual([]);
        await expectNoSidewaysScroll(page);
      }

      // Two filters show both marks; none shows every role again.
      await filters.nth(0).click();
      await expect(page.locator('.notes-roles .role-tile')).toHaveCount(1);
      await filters.nth(2).click();
      await expect(page.locator('.notes-roles .role-tile')).toHaveCount(2);
      await filters.nth(0).click();
      await filters.nth(2).click();

      // The ability opens over Notes, with the same three marks under it.
      await page.getByRole('button', { name: 'Read ability' }).click();
      const sheet = page.getByRole('dialog', { name: 'Judge' });
      await expect(sheet).toContainText('Every night');
      await sheet.getByRole('button', { name: 'In play' }).click();
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(tile('Judge')).toHaveAccessibleName(
        'Judge: In play. Change status',
      );
      await expect(notesTab(page, 'Roles')).toBeVisible();
    });

    test(`Cursed and Feared mark a player on chosen nights, shown on the closed row${onPhone(phone)}`, async ({
      page,
    }) => {
      // Night 2: the night picker offers Night 1 and Night 2.
      await openNotes(page, 'night-2-no-rite');
      const player = row(page, 'Player 2');
      await player.click();
      const cursed = page.getByRole('button', { name: 'Cursed', exact: true });
      const feared = page.getByRole('button', { name: 'Feared', exact: true });
      await expect(cursed).toBeVisible();
      await expect(feared).toBeVisible();

      await cursed.click();
      const cursedOn = page.getByRole('group', { name: 'Cursed on' });
      await expect(cursedOn.getByRole('checkbox')).toHaveText([
        'Night 1',
        'Night 2',
      ]);
      await cursedOn.getByRole('checkbox', { name: 'Night 1' }).click();
      await cursedOn.getByRole('checkbox', { name: 'Night 2' }).click();
      const cursedMarked = page.getByRole('button', {
        name: 'Cursed on nights 1 and 2',
        exact: true,
      });
      await expect(cursedMarked).toBeVisible();

      await feared.click();
      const fearedOn = page.getByRole('group', { name: 'Feared on' });
      await fearedOn.getByRole('checkbox', { name: 'Night 1' }).click();
      await fearedOn.getByRole('checkbox', { name: 'Night 2' }).click();
      // A night is cleared by picking it again.
      await fearedOn.getByRole('checkbox', { name: 'Night 1' }).click();
      await expect(
        fearedOn.getByRole('checkbox', { name: 'Night 1' }),
      ).not.toBeChecked();
      const fearedMarked = page.getByRole('button', {
        name: 'Feared on night 2',
        exact: true,
      });
      await expect(fearedMarked).toBeVisible();

      // The mark buttons stay inside the screen (they wrap when both carry
      // nights on a phone).
      await expectWithinWidth(cursedMarked);
      await expectWithinWidth(fearedMarked);
      await expectNoSidewaysScroll(page);

      // The closed row: a small chip each, one under the other below the
      // guess, with the full wording for screen readers.
      await player.click();
      await expect(player).toHaveAttribute('aria-expanded', 'false');
      await expect(player).toContainText('Cursed on nights 1 and 2');
      await expect(player).toContainText('Feared on night 2');
      const chips = player.locator('.notes-chips > *');
      await expect(chips).toHaveCount(3);
      const [guess, curse, fear] = await Promise.all(
        [0, 1, 2].map((at) => boxOf(chips.nth(at))),
      );
      expect(curse.y).toBeGreaterThanOrEqual(guess.y + guess.height);
      expect(fear.y).toBeGreaterThanOrEqual(curse.y + curse.height);
      // Nothing in the closed row is cut off.
      const status = player.locator('.notes-player-name small');
      expect(
        await status.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);

      // Saved to the server and shown again after a reload.
      await expect
        .poll(async () => (await savedNote(page, 'Player 2'))?.marks)
        .toEqual({ cursed: [1, 2], feared: [2] });
      await page.reload();
      await viewAs(page, 'Player 1');
      await openTab(page, 'Notes');
      await expect(row(page, 'Player 2')).toContainText(
        'Cursed on nights 1 and 2',
      );
    });

    test('notes save over HTTP while the table connection cannot open, and as the page is hidden', async ({
      page,
    }) => {
      let blocked = false;
      const open = new Set<WebSocketRoute>();
      await page.routeWebSocket(
        /\/api\/table\/socket/,
        (ws: WebSocketRoute) => {
          if (blocked) return void ws.close();
          // Messages pass both ways untouched.
          ws.connectToServer();
          open.add(ws);
        },
      );
      const saves: string[] = [];
      page.on('request', (request) => {
        if (
          request.method() === 'POST' &&
          new URL(request.url()).pathname === '/api/game' &&
          request.postData()?.includes('"saveNotebook"')
        )
          saves.push(request.postData()!);
      });
      await openNotes(page);
      await notesTab(page, 'My notes').click();
      const text = page.getByRole('textbox', { name: 'Personal notes' });

      // Connected: a save goes over the table connection, not HTTP.
      await text.fill('First thought.');
      await expect
        .poll(async () => (await savedText(page)) ?? '')
        .toBe('First thought.');
      expect(saves).toEqual([]);

      // The connection drops and cannot come back: the next save is posted
      // at once and reaches the server.
      blocked = true;
      for (const ws of open) void ws.close();
      await expect(page.getByText('Reconnecting…')).toBeVisible();
      await text.fill('Second thought.');
      await expect.poll(() => saves.length).toBe(1);
      await expect
        .poll(async () => (await savedText(page)) ?? '')
        .toBe('Second thought.');
      await expect(page.locator('.notes-error')).toHaveCount(0);

      // Connected again: typing and hiding the page before the save's short
      // wait is over posts the notes, since only a request outlives the page.
      blocked = false;
      await expect(page.locator('output.error')).toHaveCount(0, {
        timeout: 20_000,
      });
      await text.fill('Last thought.');
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', {
          value: 'hidden',
          configurable: true,
        });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect.poll(() => saves.length).toBe(2);
      expect(saves[1]).toContain('Last thought.');
      await expect
        .poll(async () => (await savedText(page)) ?? '')
        .toBe('Last thought.');
    });

    test('a failed save shows its error and Retry saving notes until a save succeeds', async ({
      page,
    }) => {
      let fail = true;
      // Answer the notebook's saves with a refusal while `fail` is set.
      await page.routeWebSocket(
        /\/api\/table\/socket/,
        (ws: WebSocketRoute) => {
          const server = ws.connectToServer();
          server.onMessage((message) => ws.send(message));
          ws.onMessage((message) => {
            try {
              const frame = JSON.parse(String(message)) as {
                type?: string;
                id?: string;
                command?: { action?: string };
              };
              if (
                fail &&
                frame.type === 'action' &&
                frame.command?.action === 'saveNotebook'
              ) {
                ws.send(
                  JSON.stringify({
                    type: 'ack',
                    id: frame.id,
                    ok: false,
                    status: 503,
                    error: 'Notes could not sync.',
                  }),
                );
                return;
              }
            } catch {
              /* Not JSON (a ping): pass it on. */
            }
            server.send(message);
          });
        },
      );
      await openNotes(page);
      await notesTab(page, 'My notes').click();
      const text = page.getByRole('textbox', { name: 'Personal notes' });
      await text.fill('Player 4 claimed Judge.');
      const alert = page
        .getByRole('alert')
        .filter({ hasText: 'Notes could not sync.' });
      const retry = page.getByRole('button', { name: 'Retry saving notes' });
      await expect(alert).toBeVisible();
      await expect(retry).toBeVisible();
      // Typing while saves keep failing leaves the error and Retry in place.
      await page.evaluate(() => {
        const box = document.querySelector('.notes-error');
        const w = window as unknown as { errorGone?: boolean };
        w.errorGone = false;
        new MutationObserver(() => {
          if (!box?.isConnected || !box.querySelector('button'))
            w.errorGone = true;
        }).observe(document.body, { childList: true, subtree: true });
      });
      await text.press('End');
      await text.pressSequentially(' Twice.');
      await expect(text).toHaveValue('Player 4 claimed Judge. Twice.');
      expect(
        await page.evaluate(
          () => (window as unknown as { errorGone?: boolean }).errorGone,
        ),
      ).toBe(false);
      fail = false;
      await retry.click();
      await expect(alert).toBeHidden();
      await expect(retry).toBeHidden();
    });
  });
}
