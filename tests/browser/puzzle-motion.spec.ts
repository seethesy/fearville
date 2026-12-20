// Puzzle moves animate: an accepted move glides to its new place in all four
// puzzles, once per move, in the Puzzle Room and in a vigil, and nothing
// glides under Reduce motion (hooks/use-glide.ts).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { box, DESKTOP, metric, openPuzzle, PHONE } from './puzzles';
import {
  closeNightPopups,
  openFixture,
  skipTutorials,
  viewAs,
} from './support';

type Played = {
  glide: string | null;
  className: string;
  first: string;
  duration: number;
};

/**
 * Turn animations back on and record every scripted animation the page
 * starts: the element's glide identity and class, its first transform or
 * opacity, and its length.
 */
async function recordAnimations(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem('fearville-motion');
    const played: unknown[] = [];
    (window as unknown as { played: unknown[] }).played = played;
    const { animate } = Element.prototype as {
      animate: (this: Element, ...args: unknown[]) => Animation;
    };
    Element.prototype.animate = function (keyframes, options) {
      const first = (Array.isArray(keyframes) ? keyframes[0] : {}) as Keyframe;
      played.push({
        glide: (this as HTMLElement).dataset?.glide ?? null,
        className: String((this as HTMLElement).className ?? ''),
        first: `${first.transform ?? first.opacity ?? ''}`,
        duration:
          typeof options === 'number' ? options : Number(options?.duration),
      });
      return animate.call(this, keyframes, options);
    };
  });
}

const played = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { played: Played[] }).played as Played[],
  );
const clearPlayed = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { played: Played[] }).played.length = 0;
  });
/** Glides (a translation back to the resting place) started on a piece. */
const glidesOf = async (page: Page, glide: string) =>
  (await played(page)).filter(
    (entry) => entry.glide === glide && entry.first.startsWith('translate('),
  );

/** The id of the first Escape piece whose arrows show, after selecting it. */
async function movableEscapePiece(page: Page) {
  const pieces = page.locator('.escape-board .escape-piece');
  for (const piece of await pieces.all()) {
    await piece.click();
    const arrow = page.locator('.escape-arrow').first();
    if (await arrow.count())
      return {
        piece,
        id: (await piece.getAttribute('data-glide')) ?? '',
        arrow,
      };
  }
  throw Error('no Escape piece can move');
}

async function settled(locator: Locator) {
  await expect
    .poll(() => locator.evaluate((el) => el.getAnimations().length))
    .toBe(0);
}

for (const [name, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    test.use({
      viewport,
      hasTouch: name === 'phone',
      reducedMotion: 'no-preference',
    });

    test('an Escape slide glides about a third of a second and the move count pulses', async ({
      page,
    }) => {
      await recordAnimations(page);
      await openPuzzle(page, 'board');
      const { piece, id, arrow } = await movableEscapePiece(page);
      const before = await box(piece);
      await clearPlayed(page);
      await arrow.click();
      await expect(metric(page, 'Moves')).toHaveText('1');
      const glides = await glidesOf(page, id);
      expect(glides).toHaveLength(1);
      expect(glides[0].duration).toBeGreaterThanOrEqual(250);
      expect(glides[0].duration).toBeLessThanOrEqual(400);
      await expect(page.locator('.puzzle-metrics .metric-tick')).toHaveCount(1);
      await settled(piece);
      const after = await box(piece);
      expect(after.left !== before.left || after.top !== before.top).toBe(true);
    });

    test('ten quick moves all register and the piece ends where they put it', async ({
      page,
    }) => {
      await recordAnimations(page);
      await openPuzzle(page, 'board');
      const { piece, id, arrow } = await movableEscapePiece(page);
      const start = await box(piece);
      const label = (await arrow.getAttribute('aria-label')) ?? '';
      const horizontal = /left|right/.test(label);
      const [there, back] = /right|down/.test(label)
        ? horizontal
          ? ['ArrowRight', 'ArrowLeft']
          : ['ArrowDown', 'ArrowUp']
        : horizontal
          ? ['ArrowLeft', 'ArrowRight']
          : ['ArrowUp', 'ArrowDown'];
      await piece.focus();
      await clearPlayed(page);
      // No waiting between presses: each glide is cut short by the next.
      for (let i = 0; i < 10; i++)
        await page.keyboard.press(i % 2 ? back : there);
      await expect(metric(page, 'Moves')).toHaveText('10');
      // Presses that land in one frame glide once from where the piece is.
      expect((await glidesOf(page, id)).length).toBeGreaterThan(0);
      await settled(piece);
      const end = await box(piece);
      expect(Math.round(end.left)).toBe(Math.round(start.left));
      expect(Math.round(end.top)).toBe(Math.round(start.top));
    });

    test('a Sphinx token flies to its slot, a ring pulses and the count updates', async ({
      page,
    }) => {
      await recordAnimations(page);
      await openPuzzle(page, 'grid');
      await page
        .getByRole('group', { name: 'Characters' })
        .getByRole('button', { name: /^Doctor/ })
        .click();
      await clearPlayed(page);
      await page
        .getByRole('button', { name: 'Put Doctor at the Garden' })
        .click();
      const slot = page.getByRole('button', {
        name: 'Clear Doctor from the Garden',
      });
      await expect(slot).toBeVisible();
      expect(await glidesOf(page, 'character-1')).toHaveLength(1);
      await expect(metric(page, 'Placed')).toHaveText('1 / 10');
      // The placed count shows its new value as the token lands.
      await expect(
        metric(page, 'Placed').locator('.metric-tick[data-landing]'),
      ).toHaveCount(1);
      // The ring pulses as the token lands, then goes.
      await expect
        .poll(async () =>
          (await played(page)).some((entry) =>
            entry.className.includes('glide-ring'),
          ),
        )
        .toBe(true);
      await expect(slot.locator('.glide-ring')).toHaveCount(0);
      // Moving it on flies it from the Garden.
      await page
        .getByRole('group', { name: 'Characters' })
        .getByRole('button', { name: /^Doctor/ })
        .click();
      await page
        .getByRole('button', { name: 'Put Doctor at the Market' })
        .click();
      expect(await glidesOf(page, 'character-1')).toHaveLength(2);
    });

    test('a pour lifts the source vial and carries a drop to the target', async ({
      page,
    }) => {
      await recordAnimations(page);
      await openPuzzle(page, 'lab');
      await page.getByRole('button', { name: 'Hint', exact: true }).click();
      const hint = (await page.locator('.puzzle-hint').textContent()) ?? '';
      const [, from, to] = /Pour vial (\d+) into vial (\d+)/.exec(hint)!;
      const vial = (n: string) =>
        page.locator('.lab-shelves .vial').nth(Number(n) - 1);
      await vial(from).click();
      await clearPlayed(page);
      await vial(to).click();
      await expect(metric(page, 'Moves')).toHaveText('1');
      const entries = await played(page);
      expect(
        entries.some((entry) => entry.className.includes('pour-drop')),
      ).toBe(true);
      expect(
        entries.filter(
          (entry) =>
            entry.className.startsWith('vial') && entry.duration === 320,
        ).length,
      ).toBe(2);
      await expect(page.locator('.pour-drop')).toHaveCount(0);
    });

    test('a changed altar setting lifts its painting and its fill glides to the new choice', async ({
      page,
    }) => {
      await recordAnimations(page);
      await openPuzzle(page, 'ritual', 'browser-1', 'standard');
      const sections = page.getByRole('group', { name: 'Ritual sections' });
      if (await sections.isVisible())
        await sections.getByRole('button', { name: 'Your altar' }).click();
      const row = page
        .getByRole('region', { name: 'Your altar', exact: true })
        .locator('.rite-control-buttons:has(.altar-fill)')
        .first();
      const label = await row
        .locator('button[aria-pressed="false"]')
        .first()
        .textContent();
      const choice = row.getByRole('button', { name: label!, exact: true });
      await clearPlayed(page);
      await choice.click();
      await expect(choice).toHaveAttribute('aria-pressed', 'true');
      const entries = await played(page);
      expect(
        entries.filter(
          (entry) =>
            entry.className === 'altar-fill' &&
            entry.first.startsWith('translate('),
        ),
      ).toHaveLength(1);
      expect(
        entries.some((entry) => entry.className.includes('rite-altar-art')),
      ).toBe(true);
    });
  });

test.describe('reduce motion', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  test('nothing glides: pieces and tokens change place at once', async ({
    page,
  }) => {
    await recordAnimations(page);
    await openPuzzle(page, 'board');
    const { arrow } = await movableEscapePiece(page);
    await arrow.click();
    await expect(metric(page, 'Moves')).toHaveText('1');
    await page.goto('/puzzles?pattern=grid&difficulty=easy&seed=browser-1');
    await page
      .getByRole('group', { name: 'Characters' })
      .getByRole('button', { name: /^Doctor/ })
      .click();
    await page
      .getByRole('button', { name: 'Put Doctor at the Garden' })
      .click();
    await expect(metric(page, 'Placed')).toHaveText('1 / 10');
    expect(await played(page)).toEqual([]);
    expect(
      await page
        .locator('.puzzle-metrics .metric-tick')
        .evaluateAll((els) =>
          els.map((el) => getComputedStyle(el).animationName),
        ),
    ).toEqual(['none', 'none']);
  });
});

type HostRite = {
  epoch: string;
  squads: {
    members: string[];
    state: {
      type: string;
      blocks?: {
        id: string;
        x: number;
        y: number;
        len: number;
        horiz: boolean;
        key?: boolean;
      }[];
      turn?: { order: string[]; cursor: number; token: string };
    };
  }[];
};

/**
 * The seat whose Escape turn it is, read from the Storyteller's view of the
 * Rite, with a one-cell slide it may make (never the red carriage).
 */
async function serverTurn(page: Page) {
  const riteResponse = await page.request.get('/api/rite');
  const { rite, version } = (await riteResponse.json()) as {
    rite: HostRite;
    version: number;
  };
  const gameResponse = await page.request.get('/api/game');
  const game = (await gameResponse.json()) as {
    night: number;
    players: { id: string; name: string }[];
  };
  for (const squad of rite.squads) {
    const { turn, blocks = [] } = squad.state;
    if (!turn) continue;
    const id = turn.order[turn.cursor % turn.order.length];
    const taken = new Set<string>();
    for (const b of blocks)
      for (let i = 0; i < b.len; i++)
        taken.add(b.horiz ? `${b.x + i},${b.y}` : `${b.x},${b.y + i}`);
    const free = (x: number, y: number) =>
      x >= 0 && x < 6 && y >= 0 && y < 6 && !taken.has(`${x},${y}`);
    for (const b of blocks) {
      if (b.key) continue;
      const steps = b.horiz
        ? [
            [b.x - 1, b.y, b.x - 1],
            [b.x + b.len, b.y, b.x + 1],
          ]
        : [
            [b.x, b.y - 1, b.y - 1],
            [b.x, b.y + b.len, b.y + 1],
          ];
      for (const [cx, cy, to] of steps)
        if (free(cx, cy))
          return {
            name: game.players.find((p) => p.id === id)!.name,
            move: {
              action: 'riteBoardMove',
              version,
              epoch: rite.epoch,
              night: game.night,
              pov: id,
              block: b.id,
              x: b.horiz ? to : b.x,
              y: b.horiz ? b.y : to,
              turn: turn.token,
            },
          };
    }
  }
  throw Error('no Escape turn with a free slide');
}

test.describe('in a vigil', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'no-preference' });

  test('one slide plays one glide on a slow connection, and a move from the server glides too', async ({
    page,
  }) => {
    await recordAnimations(page);
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'rite-board');
    const pov = page.getByRole('radiogroup', { name: 'Point of view' });
    await expect(pov.getByRole('radio')).not.toHaveCount(0);
    const seats = (
      await pov
        .getByRole('radio')
        .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
    ).filter((n): n is string => !!n && n !== 'Storyteller');
    const rite = page.getByRole('region', { name: 'Night Rite' });
    const pass = rite.getByRole('button', { name: 'Pass' });
    let active = '';
    for (const seat of seats) {
      await viewAs(page, seat);
      await page.getByRole('button', { name: 'Open puzzle' }).click();
      await expect(
        pass.or(rite.getByText('Waiting for your turn')).first(),
      ).toBeVisible();
      if (await pass.isVisible()) {
        active = seat;
        break;
      }
    }
    expect(active).not.toBe('');
    // A slow server: the board shows the slide at once, and the answer that
    // confirms it a moment later does not play it again.
    await page.route('**/api/rite', async (route) => {
      if (route.request().method() === 'POST')
        await new Promise((resolve) => setTimeout(resolve, 1200));
      await route.fallback();
    });
    const pieces = rite.locator('.escape-piece');
    let moved = '';
    for (const piece of await pieces.all()) {
      await piece.click();
      for (const arrow of ['←', '→', '↑', '↓']) {
        const id = (await piece.getAttribute('data-glide')) ?? '';
        const label = (await piece.getAttribute('aria-label')) ?? '';
        await clearPlayed(page);
        await rite
          .getByRole('button', { name: `Move selected piece ${arrow}` })
          .click();
        // A legal slide shows at once; a refused one comes back unchanged.
        const now = await rite
          .locator(`.escape-piece[data-glide="${id}"]`)
          .getAttribute('aria-label');
        if (now !== label) {
          moved = id;
          break;
        }
        await expect(rite.locator('.rite-error')).toBeVisible();
      }
      if (moved) break;
    }
    expect(moved, 'a legal slide').not.toBe('');
    expect(await glidesOf(page, moved)).toHaveLength(1);
    // The turn passes once the server answers; still one glide.
    await expect(pass).toBeHidden();
    await page.waitForTimeout(500);
    expect(await glidesOf(page, moved)).toHaveLength(1);
    await page.unroute('**/api/rite');

    // A slide made elsewhere reaches this board from the server and glides
    // the same way: the Storyteller's Sandbox acts for the seat whose turn
    // it now is while this page shows that seat.
    const next = await serverTurn(page);
    await viewAs(page, next.name);
    await page.getByRole('button', { name: 'Open puzzle' }).click();
    await expect(pass).toBeVisible();
    await clearPlayed(page);
    const response = await page.request.post('/api/rite', {
      data: next.move,
      headers: { origin: new URL(page.url()).origin },
    });
    expect(response.ok(), await response.text()).toBe(true);
    await expect(pass).toBeHidden();
    await expect
      .poll(async () => (await glidesOf(page, next.move.block)).length)
      .toBe(1);
  });
});

type Cellular = {
  id: string;
  horiz: boolean;
  x: number;
  y: number;
  len: number;
};

/** The Escape pieces on the board, read from their labels and sizes. */
async function escapeBoard(scope: Locator): Promise<Cellular[]> {
  return scope.locator('.escape-piece').evaluateAll((els) =>
    els.map((el) => {
      const label = el.getAttribute('aria-label') ?? '';
      const [, way, column, row] =
        /(horizontal|vertical), column (\d), row (\d)$/.exec(label) ?? [];
      const style = (el as HTMLElement).style;
      const ratio = parseFloat(style.width) / parseFloat(style.height);
      const horiz = way === 'horizontal';
      return {
        id: (el as HTMLElement).dataset.glide ?? '',
        horiz,
        x: Number(column) - 1,
        y: Number(row) - 1,
        len: Math.round(horiz ? ratio : 1 / ratio),
      };
    }),
  );
}

/** A piece whose next cell along its axis holds another piece. */
function blockedPush(board: Cellular[]) {
  const at = (x: number, y: number) =>
    board.find((q) =>
      q.horiz
        ? q.y === y && x >= q.x && x < q.x + q.len
        : q.x === x && y >= q.y && y < q.y + q.len,
    );
  for (const p of board)
    for (const [cx, cy, key] of p.horiz
      ? [
          [p.x - 1, p.y, 'ArrowLeft'],
          [p.x + p.len, p.y, 'ArrowRight'],
        ]
      : [
          [p.x, p.y - 1, 'ArrowUp'],
          [p.x, p.y + p.len, 'ArrowDown'],
        ]) {
      const q = at(Number(cx), Number(cy));
      if (q && q.id !== p.id)
        return { piece: p.id, key: String(key), blocker: q.id };
    }
  throw Error('no blocked push on this board');
}

const nudgesOf = async (page: Page, glide: string) =>
  (await played(page)).filter(
    (entry) => entry.glide === glide && entry.duration === 200,
  );

for (const [name, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`${name}, refused moves`, () => {
    test.use({
      viewport,
      hasTouch: name === 'phone',
      reducedMotion: 'no-preference',
    });

    test('a blocked Escape slide nudges toward the blocker and outlines it, with no red flash', async ({
      page,
    }) => {
      await recordAnimations(page);
      await openPuzzle(page, 'board');
      const board = page.locator('.escape-board');
      const push = blockedPush(await escapeBoard(board));
      const piece = board.locator(`[data-glide="${push.piece}"]`);
      const blocker = board.locator(`[data-glide="${push.blocker}"]`);
      await piece.focus();
      await clearPlayed(page);
      await page.keyboard.press(push.key);
      await expect(blocker).toHaveAttribute('data-refused-by', '');
      expect(await nudgesOf(page, push.piece)).toHaveLength(1);
      // Only the blocker is outlined, and the board itself does not flash.
      await expect(page.locator('[data-refused-by]')).toHaveCount(1);
      await expect(page.locator('.rite-flash')).toHaveCount(0);
      await expect(page.locator('.puzzle-feedback')).toContainText(
        'That slide is blocked',
      );
      await expect(metric(page, 'Moves')).toHaveText('0');
      // The outline goes after about 0.6 seconds.
      await expect(blocker).not.toHaveAttribute('data-refused-by', '', {
        timeout: 2000,
      });
    });

    test('a refused pour nudges the source and outlines the vial that cannot take it', async ({
      page,
    }) => {
      await recordAnimations(page);
      await openPuzzle(page, 'lab');
      const vials = page.locator('.lab-shelves .vial');
      const tops = await vials.evaluateAll((els) =>
        els.map((el) => {
          const body = (el.getAttribute('aria-label') ?? '').split(': ')[1];
          const layers = body === 'empty' ? [] : body.split(', ');
          return {
            top: layers.at(-1)?.split(' ')[0] ?? '',
            full: layers.length >= 4,
            empty: !layers.length,
          };
        }),
      );
      let pair: [number, number] | null = null;
      for (const [a, source] of tops.entries())
        for (const [b, target] of tops.entries())
          if (
            !pair &&
            a !== b &&
            !source.empty &&
            !target.empty &&
            (target.full || target.top !== source.top)
          )
            pair = [a, b];
      expect(pair, 'an impossible pour').not.toBeNull();
      await vials.nth(pair![0]).click();
      await clearPlayed(page);
      await vials.nth(pair![1]).click();
      await expect(vials.nth(pair![1])).toHaveAttribute('data-refused-by', '');
      const entries = await played(page);
      expect(
        entries.filter(
          (entry) =>
            entry.className.startsWith('vial') && entry.duration === 200,
        ),
      ).toHaveLength(1);
      await expect(page.locator('.puzzle-feedback')).toContainText(
        'That pour is not possible',
      );
    });
  });

test.describe('refused moves under Reduce motion', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  test('only the outline shows', async ({ page }) => {
    await recordAnimations(page);
    await openPuzzle(page, 'board');
    const board = page.locator('.escape-board');
    const push = blockedPush(await escapeBoard(board));
    await board.locator(`[data-glide="${push.piece}"]`).focus();
    await page.keyboard.press(push.key);
    await expect(
      board.locator(`[data-glide="${push.blocker}"]`),
    ).toHaveAttribute('data-refused-by', '');
    expect(await played(page)).toEqual([]);
  });
});

test.describe('refused moves in a vigil', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'no-preference' });

  test('a slide out of turn nudges in place and outlines nothing; a refused slide is still announced', async ({
    page,
  }) => {
    await recordAnimations(page);
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'rite-board');
    const pov = page.getByRole('radiogroup', { name: 'Point of view' });
    await expect(pov.getByRole('radio')).not.toHaveCount(0);
    const seats = (
      await pov
        .getByRole('radio')
        .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
    ).filter((n): n is string => !!n && n !== 'Storyteller');
    const rite = page.getByRole('region', { name: 'Night Rite' });
    const pass = rite.getByRole('button', { name: 'Pass' });
    let waiting = false,
      turn = false;
    for (const seat of seats) {
      if (waiting && turn) break;
      await viewAs(page, seat);
      await page.getByRole('button', { name: 'Open puzzle' }).click();
      const waits = rite.getByText('Waiting for your turn');
      await expect(pass.or(waits).first()).toBeVisible();
      const piece = rite.locator('.escape-piece').first();
      const id = (await piece.getAttribute('data-glide')) ?? '';
      if (!waiting && (await waits.isVisible())) {
        waiting = true;
        await piece.focus();
        await clearPlayed(page);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowDown');
        await expect
          .poll(async () => (await nudgesOf(page, id)).length)
          .toBe(2);
        // A shake in place: sideways only, and nothing is outlined.
        for (const entry of await nudgesOf(page, id))
          expect(entry.first).toBe('translateX(0px)');
        await expect(rite.locator('[data-refused-by]')).toHaveCount(0);
      }
      if (!turn && (await pass.isVisible())) {
        turn = true;
        // Across its axis: the server refuses, the alert says so, and the
        // piece nudges the way it was pushed with nothing outlined.
        const board = await escapeBoard(rite);
        const across = board.find((p) => p.id === id)!;
        await piece.click();
        await clearPlayed(page);
        await rite
          .getByRole('button', {
            name: `Move selected piece ${across.horiz ? '↓' : '→'}`,
          })
          .click();
        await expect(rite.getByRole('alert')).toBeVisible();
        expect(await nudgesOf(page, id)).toHaveLength(1);
        await expect(rite.locator('[data-refused-by]')).toHaveCount(0);
        await expect(page.locator('.night-rite.rite-flash')).toHaveCount(0);
      }
    }
    expect(waiting && turn).toBe(true);
  });
});
