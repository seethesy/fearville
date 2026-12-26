// The Night Rite puzzle guides on the public rules page, at phone and desktop
// width: the card opens them all, and every picture is a scene drawn with the
// live puzzle art and carries its text alternative.
import { expect, test } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  expectNoSidewaysScroll,
  expectWithinWidth,
  skipTutorials,
  withSwitches,
} from './support';
import { DIAGRAM_ALT, RITE_DIAGRAMS } from '../../lib/tutorials/diagrams.ts';

test.describe('with every puzzle game on', () => {
  withSwitches({ 'rite.ritual': 'on' });

  test('Rules: the puzzle guides show the Night Rite art with alt text', async ({
    page,
  }) => {
    await skipTutorials(page);
    for (const size of [PHONE, DESKTOP]) {
      await page.setViewportSize(size);
      await page.goto('/rules');
      const guides = page.getByRole('region', { name: 'Puzzle guides' });
      // The card opens every guide at once.
      await expect(guides.getByRole('img').first()).toBeHidden();
      await guides.getByRole('button', { name: 'Puzzle guides' }).click();

      for (const id of RITE_DIAGRAMS) {
        const picture = guides.getByRole('img', {
          name: DIAGRAM_ALT[id],
          exact: true,
        });
        await expect(picture).toHaveCount(1);
        await picture.scrollIntoViewIfNeeded();
        await expectWithinWidth(picture);
        // Painted sprites, the live vial drawing or the live clue cards (text
        // in the puzzle too), never a saved picture.
        expect(
          await picture
            .locator('img.rite-art, svg, canvas, .rite-clue')
            .count(),
          `${id} draws no puzzle art`,
        ).toBeGreaterThan(0);
      }

      // Every painted image in the guides loaded.
      const art = guides.locator('img.rite-art');
      expect(await art.count()).toBeGreaterThan(RITE_DIAGRAMS.length);
      await expect
        .poll(() =>
          art.evaluateAll((images) =>
            images
              .filter(
                (img) =>
                  !(img as HTMLImageElement).complete ||
                  !(img as HTMLImageElement).naturalWidth,
              )
              .map((img) => (img as HTMLImageElement).src),
          ),
        )
        .toEqual([]);
      await expect(guides.locator('img[src^="data:image/svg"]')).toHaveCount(0);
      await expectNoSidewaysScroll(page);
    }
  });
});

test.describe('with a puzzle game off', () => {
  withSwitches({ 'rite.ritual': 'off', 'rite.lab': 'off' });

  test('Rules: only the puzzle games that are on have a guide', async ({
    page,
  }) => {
    await skipTutorials(page);
    await page.goto('/rules');
    const guides = page.getByRole('region', { name: 'Puzzle guides' });
    await guides.getByRole('button', { name: 'Puzzle guides' }).click();
    await expect(guides.getByRole('heading', { level: 3 })).toHaveText([
      'Escape Fearville',
      'The Sphinx’s Riddles',
    ]);
    // The search finds nothing of the others either.
    await page.setViewportSize(DESKTOP);
    await page
      .getByRole('searchbox', { name: 'Search the rules' })
      .fill('Divination');
    await expect(
      page
        .getByRole('complementary', { name: 'Find in the rules' })
        .getByText('No matches for “Divination”.'),
    ).toBeVisible();
  });
});
