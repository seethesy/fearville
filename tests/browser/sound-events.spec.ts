// Which sounds each device asks for. The table's sounds play on the
// Storyteller's device only: nightfall starts with its title card, and a
// reload does not replay it. A player's phone asks for no table sound; its
// night prompt vibrates instead. A device plays its own feedback: a tap for
// a press the server accepts, one knock per tab change, the organ with the
// first open's Ember, the reveal as the character card turns, and the
// puzzle's move, refusal and solved sounds, each once. This checks what each
// device asks the player for (the `fearville:sound` window event), not what
// is heard.
import { expect, test, type Page } from '@playwright/test';
import { MOTION } from '../../lib/motion.ts';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  controlTime,
  motionOn,
  nightTaskPlayer,
  openFixture,
  openTab,
  passTime,
  skipTutorials,
  viewAs,
} from './support';
import { openPuzzle, solvePuzzle, type PuzzlePattern } from './puzzles';

type Heard = { event: string; occurrence?: string; at: number };
type Ears = { sounds: Heard[]; vibrations: number; cardAt: number | null };

/** Record every sound this page asks for, every vibration, and when the
 * title card first shows. Each document starts a fresh record. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const ears: Ears = { sounds: [], vibrations: 0, cardAt: null };
    (window as unknown as { ears: Ears }).ears = ears;
    window.addEventListener('fearville:sound', (event) => {
      const { detail } = event as CustomEvent<Omit<Heard, 'at'>>;
      ears.sounds.push({ ...detail, at: performance.now() });
    });
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: () => {
        ears.vibrations++;
        return true;
      },
    });
    new MutationObserver(() => {
      if (ears.cardAt === null && document.querySelector('.title-card'))
        ears.cardAt = performance.now();
    }).observe(document, { childList: true, subtree: true });
  });
}
const ears = (page: Page) =>
  page.evaluate(() => (window as unknown as { ears: Ears }).ears);
const heard = async (page: Page) =>
  (await ears(page)).sounds.map((s) => s.event);
const forget = (page: Page) =>
  page.evaluate(() => {
    const record = (window as unknown as { ears: Ears }).ears;
    record.sounds = [];
    record.vibrations = 0;
    record.cardAt = null;
  });

/** Events the whole table witnesses: only the Storyteller's device asks. */
const TABLE = [
  'game.start',
  'night.start',
  'dusk.start',
  'dawn.announce',
  'phase.change',
  'timer.warning',
  'timer.expire',
  'nomination.open',
  'vote.cast.public',
  'ballot.result',
  'execution.confirm',
  'death.public',
  'death.public.second',
  'declaration.publish',
  'rite.complete',
  'game.end.good',
  'game.end.evil',
];
/** Private arrivals vibrate and never sound. */
const PRIVATE = ['message.received', 'night.choice.request', 'death.private'];

/** A second device at the same Sandbox table, seeing it as `seat`. */
async function playerDevice(owner: Page, seat: string) {
  const page = await owner.context().newPage();
  await listen(page);
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.goto('/table');
  await viewAs(page, seat);
  return page;
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const card = (page: Page) => page.getByTestId('title-card');

/** The day ends with no nomination: the Execution review, then the night. */
async function startNight(page: Page) {
  await page.getByRole('button', { name: 'Close nominations' }).click();
  await expect(heading(page)).toHaveText('Execution review');
  await page.getByRole('button', { name: 'Start the night' }).click();
}

type Piece = {
  id: string;
  key: boolean;
  horiz: boolean;
  x: number;
  y: number;
  len: number;
};
const LABEL = /^(.*), (\S+), (horizontal|vertical), column (\d), row (\d)$/;

/** The Escape board's pieces, read from their labels and sizes. */
async function readBoard(page: Page): Promise<Piece[]> {
  const pieces = page.locator('.escape-board .escape-piece');
  await expect(pieces.first()).toBeVisible();
  const out: Piece[] = [];
  for (const piece of await pieces.all()) {
    const m = LABEL.exec((await piece.getAttribute('aria-label')) ?? '');
    if (!m) continue;
    const horiz = m[3] === 'horizontal';
    const ratio = await piece.evaluate((el) => {
      const s = (el as HTMLElement).style;
      return parseFloat(s.width) / parseFloat(s.height);
    });
    out.push({
      id: m[2],
      key: m[1] === 'Red carriage',
      horiz,
      x: Number(m[4]) - 1,
      y: Number(m[5]) - 1,
      len: Math.round(horiz ? ratio : 1 / ratio),
    });
  }
  return out;
}

/** Cells a piece can slide towards higher columns or rows. */
function forwardRoom(board: Piece[], p: Piece) {
  const taken = new Set<string>();
  for (const q of board)
    if (q.id !== p.id)
      for (let i = 0; i < q.len; i++)
        taken.add(q.horiz ? `${q.x + i},${q.y}` : `${q.x},${q.y + i}`);
  let room = 0;
  for (let c = (p.horiz ? p.x : p.y) + p.len; c < 6; c++) {
    if (taken.has(p.horiz ? `${c},${p.y}` : `${p.x},${c}`)) break;
    room++;
  }
  return room;
}
const pieceById = (page: Page, id: string) =>
  page.locator(`.escape-board .escape-piece[aria-label*=", ${id}, "]`);

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });
    test.beforeEach(({ page }) => controlTime(page));

    test.describe('the table', () => {
      // The title card is a moment, and every spec starts past the moments.
      test.beforeEach(({ context }) => motionOn(context));

      test('nightfall sounds on the Storyteller’s device with its title card and on no player’s; a reload does not replay it', async ({
        page,
      }) => {
        await listen(page);
        await skipTutorials(page);
        await closeNightPopups(page);
        await openFixture(page, 'nomination');
        await expect(heading(page)).toHaveText('Nominations');
        const player = await playerDevice(page, 'Player 3');
        await forget(page);
        await forget(player);

        await startNight(page);
        await expect(card(page)).toBeVisible();
        await expect(card(player)).toBeVisible();
        await expect.poll(() => heard(page)).toContain('night.start');
        const storyteller = await ears(page);
        // The phase change to the Execution review, then nightfall, each
        // once and named after its event.
        expect(storyteller.sounds.map((s) => s.event)).toEqual([
          'phase.change',
          'night.start',
        ]);
        const nightfall = storyteller.sounds[1];
        expect(nightfall.occurrence).toMatch(/:night:2$/);
        // It starts with the card.
        expect(storyteller.cardAt).not.toBeNull();
        expect(
          Math.abs(nightfall.at - storyteller.cardAt!),
        ).toBeLessThanOrEqual(50);
        // The player's phone asks for no table sound.
        const phone = await heard(player);
        expect(phone.filter((e) => TABLE.includes(e))).toEqual([]);

        // A tap skips the card on the Storyteller's device.
        await card(page).click();
        await expect(card(page)).toHaveCount(0);
        await expect(heading(page)).toHaveText('Night 2');

        // A reload during the night replays nothing.
        await page.reload();
        await expect(heading(page)).toHaveText('Night 2');
        await passTime(page, 3_000);
        expect(await heard(page)).not.toContain('night.start');
        await player.close();
      });

      test('a night prompt vibrates the player’s phone and sounds on neither device', async ({
        page,
      }) => {
        await skipTutorials(page);
        await closeNightPopups(page);
        // Learn which seat the Judge holds in this deal, then deal it again.
        await openFixture(page, 'nomination');
        await startNight(page);
        await card(page).click();
        const judge = await nightTaskPlayer(page, 'Judge');

        await listen(page);
        await openFixture(page, 'nomination');
        await expect(heading(page)).toHaveText('Nominations');
        const player = await playerDevice(page, judge);
        await forget(page);
        await forget(player);
        await startNight(page);
        await expect(card(player)).toBeVisible();
        await passTime(player, 2_500);
        await expect(
          player.getByRole('region', { name: 'Tonight' }),
        ).toBeVisible();
        await expect
          .poll(async () => (await ears(player)).vibrations)
          .toBeGreaterThan(0);
        const phone = await heard(player);
        expect(
          phone.filter((e) => TABLE.includes(e) || PRIVATE.includes(e)),
        ).toEqual([]);
        expect(await heard(page)).not.toContain('night.choice.request');
        await player.close();
      });
    });

    test.describe('this device', () => {
      test('a nomination the server accepts asks for one tap', async ({
        page,
      }) => {
        await listen(page);
        await skipTutorials(page);
        await closeNightPopups(page);
        await openFixture(page, 'nomination');
        await viewAs(page, 'Player 3');
        await page.getByRole('button', { name: 'Make a nomination' }).click();
        const dialog = page.getByRole('dialog', { name: 'Make a nomination' });
        await dialog
          .getByRole('radiogroup', { name: 'Nominee' })
          .getByRole('radio', { name: 'Player 5', exact: true })
          .click();
        await forget(page);
        await dialog.getByRole('button', { name: 'Make a nomination' }).click();
        await expect(
          page.getByRole('heading', { name: 'Player 5 is nominated' }),
        ).toBeVisible();
        await expect.poll(() => heard(page)).toContain('ui.tap');
        await passTime(page, 1_000);
        // One tap, and the phase change is the table's, not this phone's.
        expect(await heard(page)).toEqual(['ui.tap']);
      });

      test('a tab change asks for one knock and no tap', async ({ page }) => {
        await listen(page);
        await skipTutorials(page);
        await closeNightPopups(page);
        await openFixture(page, 'discussion');
        // A tab's first-visit tutorial hands focus back: visit both once.
        await openTab(page, 'Seats');
        await openTab(page, 'Game');
        // Past the knock's minimum gap, which drops a change sooner.
        await passTime(page, 300);
        await forget(page);
        await openTab(page, 'Seats');
        await expect.poll(() => heard(page)).toEqual(['page.change']);
        await passTime(page, 1_000);
        expect(await heard(page)).toEqual(['page.change']);
      });

      test('the character card asks for the reveal as it turns, and a reload does not', async ({
        page,
      }) => {
        await listen(page);
        await skipTutorials(page);
        await closeNightPopups(page);
        await openFixture(page, 'discovery');
        await viewAs(page, 'Player 3');
        const reveal = page.getByRole('button', {
          name: 'Reveal my character',
        });
        await expect(reveal).toBeVisible();
        expect(await heard(page)).not.toContain('role.reveal');
        await reveal.click();
        await expect(
          page.getByRole('dialog', { name: 'Your character' }),
        ).toHaveAttribute('data-phase', 'face');
        expect(
          (await heard(page)).filter((e) => e === 'role.reveal'),
        ).toHaveLength(1);

        await page.reload();
        await viewAs(page, 'Player 3');
        await expect(reveal).toBeVisible();
        await passTime(page, 1_000);
        expect(await heard(page)).not.toContain('role.reveal');
      });

      test('quick puzzle moves ask for the move sound no more often than its gap, and a refused move for the refusal once', async ({
        page,
      }) => {
        await listen(page);
        await openPuzzle(page, 'board');
        const board = await readBoard(page);
        // Pressed there and back ten times: each press is a move.
        const free = board.find((p) => !p.key && forwardRoom(board, p) > 0)!;
        expect(free, 'a piece with room to slide').toBeTruthy();
        const [forward, back] = free.horiz
          ? ['ArrowRight', 'ArrowLeft']
          : ['ArrowDown', 'ArrowUp'];
        await pieceById(page, free.id).focus();
        await forget(page);
        for (let i = 0; i < 5; i++) {
          await page.keyboard.press(forward);
          await page.keyboard.press(back);
        }
        const moves = (await ears(page)).sounds.filter(
          (s) => s.event === 'rite.move.escape',
        );
        expect(moves.length).toBeGreaterThan(0);
        expect(moves.length).toBeLessThanOrEqual(10);
        for (let i = 1; i < moves.length; i++)
          expect(moves[i].at - moves[i - 1].at).toBeGreaterThanOrEqual(89);

        // A piece with no room ahead is refused, once for the press.
        const stuck = board.find((p) => !p.key && forwardRoom(board, p) === 0);
        expect(stuck, 'a piece with no room ahead').toBeTruthy();
        await passTime(page, 400);
        await pieceById(page, stuck!.id).focus();
        await forget(page);
        await page.keyboard.press(stuck!.horiz ? 'ArrowRight' : 'ArrowDown');
        await expect.poll(() => heard(page)).toEqual(['rite.illegal']);
      });
    });

    test.describe('a solved puzzle', () => {
      test.beforeEach(({ context }) => motionOn(context));
      const SOLVED = 'puzzle.solved';

      for (const pattern of ['lab', 'grid', 'ritual'] as PuzzlePattern[])
        test(`${pattern}: the solved sound plays once`, async ({ page }) => {
          await listen(page);
          await openPuzzle(page, pattern);
          await solvePuzzle(page, pattern);
          await expect.poll(() => heard(page)).toContain(SOLVED);
          await passTime(page, 3_000);
          const sounds = await heard(page);
          expect(sounds.filter((e) => e === SOLVED)).toHaveLength(1);
        });

      for (const motion of ['no-preference', 'reduce'] as const)
        test(`board: the last slide lands with its own sound, then the solved sound plays once (motion: ${motion})`, async ({
          page,
        }) => {
          await page.emulateMedia({ reducedMotion: motion });
          await listen(page);
          await openPuzzle(page, 'board');
          await solvePuzzle(page, 'board');
          await passTime(page, 3_000);
          await expect(
            page.getByRole('region', { name: 'Solved' }),
          ).toBeVisible();
          const { sounds } = await ears(page);
          expect(sounds.slice(-2).map((s) => s.event)).toEqual([
            'rite.move.escape',
            SOLVED,
          ]);
          expect(sounds.filter((s) => s.event === SOLVED)).toHaveLength(1);
          const [landing, solved] = sounds.slice(-2);
          if (motion === 'no-preference')
            // The block lands, the centre's glow goes, and the harp starts.
            expect(solved.at - landing.at).toBeGreaterThanOrEqual(
              MOTION.glide + MOTION.endingGlow - 50,
            );
          // Opening the page again plays neither sound.
          await page.reload();
          await expect(
            page.getByRole('button', { name: 'Hint', exact: true }),
          ).toBeVisible();
          await passTime(page, 3_000);
          expect(await heard(page)).not.toContain(SOLVED);
        });
    });

    test.describe('the first open', () => {
      test.use({ storageState: { cookies: [], origins: [] } });

      test('the first open of a session asks for the organ with the Ember, and a later visit does not', async ({
        page,
      }) => {
        await listen(page);
        await page.goto('/');
        await expect(page.locator('.first-open')).toBeVisible();
        await expect.poll(() => heard(page)).toContain('app.open');
        await page.reload();
        await expect(
          page.getByRole('textbox', { name: 'Session code' }),
        ).toBeVisible();
        await passTime(page, 1_000);
        expect(await heard(page)).not.toContain('app.open');
      });
    });
  });
