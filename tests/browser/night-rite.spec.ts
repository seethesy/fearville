// One legal move in a Night Rite puzzle changes the board, an Escape vigil
// answers swipes and keys as the Puzzle Room does, and the vigil boards keep
// the Puzzle Room's phone layout: the street, notes and clues of a case and
// the Ritual's altar thumbnails.
import { expect, test, type Page } from '@playwright/test';
import {
  boxOf,
  closeNightPopups,
  controlTime,
  expectAccessible,
  expectNoSidewaysScroll,
  expectWithinWidth,
  motionOn,
  openFixture,
  passTime,
  PHONE,
  skipTutorials,
  viewAs,
} from './support';
import {
  blockedEscapeBlock,
  box,
  boxInView,
  escapeBlock,
  escapeKey,
  freeEscapeBlock,
  pointer,
  readEscape,
  swipeEscape,
} from './puzzles';

/** Every seat of the open fixture, as the point of view switcher names it. */
async function seatNames(page: Page) {
  const pov = page.getByRole('radiogroup', { name: 'Point of view' });
  await expect(pov.getByRole('radio')).not.toHaveCount(0);
  return (
    await pov
      .getByRole('radio')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  ).filter((name): name is string => !!name && name !== 'Storyteller');
}

async function openVigil(page: Page, fixture: string) {
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, fixture);
  return seatNames(page);
}

/** Show a seat whose Escape turn it is (turn order is hidden and shuffled). */
async function openTurn(page: Page, seats: string[]) {
  const rite = page.getByRole('region', { name: 'Night Rite' });
  const pass = rite.getByRole('button', { name: 'Pass' });
  for (const seat of seats) {
    await viewAs(page, seat);
    // The vigil's puzzle opens on its own screen from the night screen.
    await page.getByRole('button', { name: 'Open puzzle' }).click();
    await expect(
      pass.or(rite.getByText('Waiting for your turn')).first(),
    ).toBeVisible();
    if (await pass.isVisible()) return { rite, pass };
  }
  throw Error('no seat has the current Escape Fearville turn');
}

test('a legal Escape Fearville slide changes the board @webkit', async ({
  page,
}) => {
  // Night 2 with only Escape Fearville vigils; the Sandbox Storyteller can
  // act as any seat through the point of view switcher.
  const seats = await openVigil(page, 'rite-board');
  const { rite, pass } = await openTurn(page, seats);
  const board = await readEscape(rite);
  const { block, step, to } = freeEscapeBlock(board);
  await expect(
    rite.getByRole('button', { name: block.label, exact: true }),
  ).toBeVisible();
  await swipeEscape(page, board, block, step, { touch: false, scope: rite });

  // The moved block is one space along, and its old place is empty.
  const way = block.horiz ? 'horizontal' : 'vertical';
  await expect(
    rite.getByRole('button', {
      name: `${block.kind}, ${way}, column ${to.x + 1}, row ${to.y + 1}`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    rite.getByRole('button', { name: block.label, exact: true }),
  ).toHaveCount(0);
  // One slide per turn: the turn passes on.
  await expect(pass).toBeHidden();
});

/** The Night Rite actions called `action` that this page sends. */
function watchSent(page: Page, action: string) {
  // An action goes over the table's socket, or over HTTP without one.
  const sent: string[] = [];
  const keep = (body: unknown) => {
    if (String(body).includes(action)) sent.push(String(body));
  };
  page.on('request', (request) => keep(request.postData()));
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => keep(payload)),
  );
  return sent;
}

/** The moves this page sends, the sounds it asks for and the nudges it plays. */
async function watchMoves(page: Page) {
  const sent = watchSent(page, 'riteBoardMove');
  await motionOn(page);
  await page.addInitScript(() => {
    const log = { sounds: [] as string[], nudged: [] as string[] };
    (window as unknown as { log: typeof log }).log = log;
    window.addEventListener('fearville:sound', (event) =>
      log.sounds.push((event as CustomEvent<{ event: string }>).detail.event),
    );
    const { animate } = Element.prototype as {
      animate: (this: Element, ...args: unknown[]) => Animation;
    };
    Element.prototype.animate = function (keyframes, options) {
      const id = (this as HTMLElement).dataset?.glide;
      const { duration } = (options ?? {}) as KeyframeAnimationOptions;
      if (id && duration === 200) log.nudged.push(id);
      return animate.call(this, keyframes, options);
    };
  });
  const log = () =>
    page.evaluate(
      () =>
        (window as unknown as { log: { sounds: string[]; nudged: string[] } })
          .log,
    );
  return { sent, log };
}

test.describe('an Escape vigil on a phone', () => {
  test.use({
    viewport: PHONE,
    hasTouch: true,
    reducedMotion: 'no-preference',
  });

  test('a swipe out of turn nudges the block and sends nothing', async ({
    page,
  }) => {
    const { sent, log } = await watchMoves(page);
    const seats = await openVigil(page, 'rite-board');
    const rite = page.getByRole('region', { name: 'Night Rite' });
    const waiting = rite.getByText('Waiting for your turn');
    for (const seat of seats) {
      await viewAs(page, seat);
      await page.getByRole('button', { name: 'Open puzzle' }).click();
      await expect(
        rite.getByRole('button', { name: 'Pass' }).or(waiting).first(),
      ).toBeVisible();
      if (await waiting.isVisible()) break;
    }
    await expect(waiting).toBeVisible();
    const board = await readEscape(rite);
    const { block, step } = freeEscapeBlock(board);
    const el = escapeBlock(rite, block.id);
    const start = await boxInView(el);
    const cell = Math.min(start.width, start.height);
    const x = start.left + start.width / 2,
      y = start.top + start.height / 2;
    const drive = await pointer(page, true);
    await drive.down(x, y);
    await drive.move(
      x + (block.horiz ? step * cell : 0),
      y + (block.horiz ? 0 : step * cell),
    );
    // It does not travel with the finger.
    expect(await box(el)).toEqual(start);
    await drive.up();
    await expect.poll(async () => (await log()).nudged).toEqual([block.id]);
    await expect(el).toHaveAccessibleName(block.label);
    await expect(rite.locator('[data-refused-by]')).toHaveCount(0);
    expect(sent).toEqual([]);
  });

  test('a blocked swipe is refused on the spot, once, and the turn goes on', async ({
    page,
  }) => {
    const { sent, log } = await watchMoves(page);
    const seats = await openVigil(page, 'rite-board');
    const { rite, pass } = await openTurn(page, seats);
    const board = await readEscape(rite);
    const { block, step } = blockedEscapeBlock(board);
    await swipeEscape(page, board, block, step, { scope: rite });
    await expect(rite.locator('[data-refused-by]')).toHaveCount(1);
    await expect(rite.getByRole('alert')).toHaveCount(0);
    const told = rite.getByText('That slide is blocked.');
    await expect(told).toHaveCount(1);
    expect(await told.evaluate((el) => !!el.closest('.sr-only'))).toBe(true);
    const { sounds, nudged } = await log();
    expect(sounds.filter((event) => event === 'rite.illegal')).toHaveLength(1);
    expect(nudged).toEqual([block.id]);
    await expect(escapeBlock(rite, block.id)).toHaveAccessibleName(block.label);
    await expect(pass).toBeVisible();
    expect(sent).toEqual([]);
  });

  for (const viewport of [PHONE, { width: 320, height: 568 }])
    test(`the board fits a phone of ${viewport.width}px with blocks wide enough to swipe`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const seats = await openVigil(page, 'rite-board');
      const { rite } = await openTurn(page, seats);
      await expectNoSidewaysScroll(page);
      const frame = await boxOf(rite.locator('.escape-frame'));
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.x + frame.width).toBeLessThanOrEqual(viewport.width);
      for (const { id } of (await readEscape(rite)).blocks) {
        const { width, height } = await boxOf(escapeBlock(rite, id));
        expect(Math.min(width, height)).toBeGreaterThanOrEqual(43.95);
      }
    });
});

test.describe('an Escape vigil with a keyboard', () => {
  test.beforeEach(({ page }) => controlTime(page));

  test('arrow presses in a row are one move, sent after a pause; Escape takes them back', async ({
    page,
  }) => {
    const { sent } = await watchMoves(page);
    const seats = await openVigil(page, 'rite-board');
    const { rite, pass } = await openTurn(page, seats);
    const board = await readEscape(rite);
    // Pressed as far as the block goes.
    const { block, room } = freeEscapeBlock(board);
    const el = escapeBlock(rite, block.id);
    const away = async () => {
      for (let i = 0; i < Math.abs(room); i++)
        await page.keyboard.press(escapeKey(block, room));
    };
    const to = block.horiz
      ? { x: block.x + room, y: block.y }
      : { x: block.x, y: block.y + room };

    await el.focus();
    await away();
    await expect(el).toHaveAttribute('data-glide-at', `${to.x},${to.y}`);
    await page.keyboard.press('Escape');
    await expect(el).toHaveAttribute('data-glide-at', `${block.x},${block.y}`);
    await passTime(page, 2_000);
    expect(sent).toEqual([]);

    await away();
    await expect(el).toBeFocused();
    expect(sent).toEqual([]);
    await passTime(page, 1_000);
    await expect(pass).toBeHidden();
    await expect(el).toHaveAttribute('data-glide-at', `${to.x},${to.y}`);
    await expect.poll(() => sent).toHaveLength(1);
    expect(sent[0]).toContain(`"block":"${block.id}","x":${to.x},"y":${to.y}`);
  });
});

test.describe('vigil boards on a phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  test('a case shows its street, notes and own clues, and only evil seats hold forged ones @webkit', async ({
    page,
  }) => {
    const seats = await openVigil(page, 'rite-grid');
    const rite = page.getByRole('region', { name: 'Night Rite' });
    const forged: string[] = [];
    const plain: string[] = [];
    for (const seat of seats) {
      await viewAs(page, seat);
      await page.getByRole('button', { name: 'Open puzzle' }).click();
      const street = rite.getByRole('group', {
        name: 'The street, from west to east',
      });
      await expect(street).toBeVisible();
      await expectWithinWidth(street);
      await expect(
        rite.getByRole('button', { name: 'Submit for tonight' }),
      ).toBeVisible();
      await expect(rite.getByRole('region', { name: 'Notes' })).toBeVisible();
      const clues = rite.getByRole('region', { name: 'Clues', exact: true });
      await expect(clues).toBeVisible();
      const extra = clues.getByRole('heading', {
        name: 'Extra clues · Evil only',
      });
      ((await extra.count()) ? forged : plain).push(seat);
      if (forged.length && plain.length) break;
    }
    // Forged clues reach evil seats only, so some seats show them and some
    // do not (lib/rite/view.ts; tests/rite.test.ts checks who).
    expect(forged.length, 'a seat with forged clues').toBeGreaterThan(0);
    expect(plain.length, 'a seat without forged clues').toBeGreaterThan(0);
  });

  test('a player drags a suspect, and the notes stay on their device', async ({
    page,
  }) => {
    const sent = watchSent(page, 'rite');
    const seats = await openVigil(page, 'rite-grid');
    await viewAs(page, seats[0]);
    await page.getByRole('button', { name: 'Open puzzle' }).click();
    const rite = page.getByRole('region', { name: 'Night Rite' });
    // A square and a clue first: nothing is sent for either.
    const id = await rite
      .locator('.case-square:not([data-shows])')
      .first()
      .getAttribute('data-square');
    const square = rite.locator(`[data-square="${id}"]`);
    await square.click();
    await expect(square).toHaveAttribute('data-shows', 'x');
    await rite.locator('button.case-clue').first().click();
    await expect(
      rite.locator('button.case-clue[aria-pressed="true"]'),
    ).toHaveCount(1);
    expect(sent).toEqual([]);

    const piece = rite
      .getByRole('group', { name: 'Suspects' })
      .getByRole('button')
      .first();
    const name = await piece.getAttribute('aria-label');
    const from = await boxInView(piece);
    const to = await box(rite.locator('[data-place="2"]'));
    const finger = await pointer(page, true);
    await finger.down(
      (from.left + from.right) / 2,
      (from.top + from.bottom) / 2,
    );
    await finger.move((to.left + to.right) / 2, to.bottom - 60);
    await finger.move((to.left + to.right) / 2, to.bottom - 50);
    await finger.up();
    await expect(
      rite.getByRole('button', { name: `House, suspect, ${name}` }),
    ).toBeVisible();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toContain('"riteNotes"');
    expect(sent[0]).not.toMatch(/squares|marked/);
    // They are still here after a reload.
    await page.reload();
    await viewAs(page, seats[0]);
    await page.getByRole('button', { name: 'Open puzzle' }).click();
    await expect(square).toHaveAttribute('data-shows', 'x');
    await expect(
      rite.locator('button.case-clue[aria-pressed="true"]'),
    ).toHaveCount(1);
  });

  test('each Ritual altar control shows its painting as a thumbnail beside its picker', async ({
    page,
  }) => {
    const seats = await openVigil(page, 'rite-ritual');
    await viewAs(page, seats[0]);
    await page.getByRole('button', { name: 'Open puzzle' }).click();
    const rite = page.getByRole('region', { name: 'Night Rite' });
    const controls = rite.locator('.altar-scene .altar-control');
    await expect(controls).toHaveCount(3);
    await expectAccessible(page, 'night rite');
    for (const control of await controls.all()) {
      const art = await boxOf(control.locator('.rite-altar-art'));
      expect(art.width).toBeLessThanOrEqual(72);
      const pick = await boxOf(
        control
          .locator(
            '.rite-control-buttons, .rite-offering-slots, .rite-art-control > span',
          )
          .first(),
      );
      expect(pick.x).toBeGreaterThanOrEqual(art.x + art.width);
    }
  });
});

test.describe('vigil boards on a wide screen', () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

  test('a case shows its street and every open clue at once', async ({
    page,
  }) => {
    const seats = await openVigil(page, 'rite-grid');
    await viewAs(page, seats[0]);
    await page.getByRole('button', { name: 'Open puzzle' }).click();
    const rite = page.getByRole('region', { name: 'Night Rite' });
    const street = await boxOf(rite.locator('.case-street'));
    const clues = await boxOf(
      rite.getByRole('region', { name: 'Clues', exact: true }),
    );
    expect(street.width).toBeGreaterThan(400);
    // Beside the street or under it, never over it.
    expect(
      clues.y >= street.y + street.height || clues.x >= street.x + street.width,
    ).toBe(true);
  });
});
