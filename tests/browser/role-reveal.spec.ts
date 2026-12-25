// A player's character card with motion on: it arrives back up, turns to
// its face about a second after the press, and Hide turns it back. Its
// back and the Reveal button are the same for every role until it turns;
// a reload closes it; Escape closes it like Hide; and with Reduce motion it
// opens face up with nothing rising or turning.
import { expect, test, type Page } from '@playwright/test';
import { MOTION } from '../../lib/motion.ts';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  controlTime,
  expectNoSidewaysScroll,
  expectWithinWidth,
  motionOn,
  openFixture,
  passTime,
  skipTutorials,
  viewAs,
} from './support';

type Snapshot = { phase: string; card: string; button: string };

declare global {
  interface Window {
    revealSnapshot?: Snapshot;
    /** How long after the press the card's face was up, in page time. */
    faceUpAfter?: number;
  }
}

/** The card's rise and turn, and its turn back on Hide. */
const RISE_AND_TURN = MOTION.revealRise + MOTION.revealTurn;

/**
 * Presses Reveal and records the card as it first appears: its phase, its
 * markup and the button's, without ids (which differ by render).
 */
async function pressReveal(page: Page): Promise<Snapshot> {
  await page.evaluate(() => {
    const clean = (html: string) =>
      html.replace(/\s(id|aria-[a-z]+by|aria-controls)="[^"]*"/g, '');
    const button = document.querySelector<HTMLButtonElement>(
      'button[data-tutorial="character-reveal"]',
    )!;
    const start = performance.now();
    delete window.revealSnapshot;
    delete window.faceUpAfter;
    const observer = new MutationObserver(() => {
      const card = document.querySelector<HTMLElement>('.role-reveal');
      if (!card) return;
      window.revealSnapshot ??= {
        phase: card.dataset.phase ?? '',
        card: clean(card.outerHTML),
        button: clean(button.outerHTML),
      };
      if (card.dataset.phase !== 'face') return;
      observer.disconnect();
      window.faceUpAfter = performance.now() - start;
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-phase'],
    });
    button.click();
  });
  await expect
    .poll(() => page.evaluate(() => window.revealSnapshot ?? null))
    .not.toBeNull();
  return (await page.evaluate(() => window.revealSnapshot))!;
}

const card = (page: Page) =>
  page.getByRole('dialog', { name: 'Your character' });
const team = (page: Page) => page.getByText(/^\w+ team$/);
const reveal = (page: Page) =>
  page.getByRole('button', { name: 'Reveal my character' });

/** Lets the card rise and turn; its face is up. */
async function faceUp(page: Page) {
  await passTime(page, RISE_AND_TURN);
  await expect(card(page)).toHaveAttribute('data-phase', 'face');
}

/** Lets the card turn back; it is gone. */
async function turnedBack(page: Page) {
  await passTime(page, RISE_AND_TURN);
  await expect(card(page)).toHaveCount(0);
}

async function openAsPlayer(page: Page, name: string) {
  await motionOn(page);
  await controlTime(page);
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, 'discovery');
  await viewAs(page, name);
  await expect(reveal(page)).toBeVisible();
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('the card arrives back up, turns to its face and turns back on Hide', async ({
      page,
    }) => {
      await openAsPlayer(page, 'Player 3');
      await expect(team(page)).toHaveCount(0);

      const first = await pressReveal(page);
      // It arrives back up, with no role content anywhere in the page.
      expect(first.phase).toBe('rising');
      expect(first.card).toContain('Keep your screen to yourself.');
      expect(first.card).not.toMatch(/ team</);
      await faceUp(page);
      const turned = await page.evaluate(() => window.faceUpAfter);
      expect(turned, 'face up about a second after the press').toBeGreaterThan(
        900,
      );
      expect(turned).toBeLessThan(2000);
      const hide = card(page).getByRole('button', { name: 'Hide character' });
      await expect(hide).toBeFocused();
      await expect(team(page)).toBeVisible();
      await expectWithinWidth(card(page).locator('.role-reveal-face'));
      await expectNoSidewaysScroll(page);

      // Hide turns it back, then closes it with the character hidden.
      await hide.click();
      await expect(card(page)).toHaveAttribute('data-phase', 'hiding');
      await turnedBack(page);
      await expect(team(page)).toHaveCount(0);
      await expect(reveal(page)).toBeFocused();

      // Escape closes it the same way.
      await reveal(page).click();
      await expect(card(page)).toBeVisible();
      await faceUp(page);
      await page.keyboard.press('Escape');
      await turnedBack(page);
      await expect(reveal(page)).toBeFocused();

      // A reload while it is open returns to the page with it hidden.
      await reveal(page).click();
      await expect(card(page)).toBeVisible();
      await faceUp(page);
      await expect(team(page)).toBeVisible();
      await page.reload();
      // The sandbox reopens on the Storyteller's point of view.
      await viewAs(page, 'Player 3');
      await expect(reveal(page)).toBeVisible();
      await expect(card(page)).toHaveCount(0);
      await expect(team(page)).toHaveCount(0);
    });

    test('two players with different roles see the same page and back until the turn', async ({
      page,
    }) => {
      await openAsPlayer(page, 'Player 1');
      const one = await pressReveal(page);
      await faceUp(page);
      const roleOne = await card(page).locator('h2').last().textContent();
      await card(page).getByRole('button', { name: 'Hide character' }).click();
      await turnedBack(page);

      await viewAs(page, 'Player 3');
      await expect(reveal(page)).toBeVisible();
      const three = await pressReveal(page);
      await faceUp(page);
      const roleThree = await card(page).locator('h2').last().textContent();

      expect(roleOne, 'the two players hold different roles').not.toBe(
        roleThree,
      );
      expect(one.phase).toBe('rising');
      expect(three.phase).toBe('rising');
      expect(three.button).toBe(one.button);
      expect(three.card).toBe(one.card);
    });

    test('with Reduce motion the card opens face up and closes at once', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openAsPlayer(page, 'Player 3');

      const first = await pressReveal(page);
      expect(first.phase).toBe('face');
      const hide = card(page).getByRole('button', { name: 'Hide character' });
      await expect(hide).toBeFocused();
      await expect(team(page)).toBeVisible();
      const moving = await card(page).evaluate((el) =>
        el.getAnimations({ subtree: true }).map((a) => a.id || 'animation'),
      );
      expect(moving, 'nothing rises or turns').toEqual([]);

      await hide.click();
      await expect(card(page)).toHaveCount(0);
      await expect(reveal(page)).toBeFocused();
    });
  });
