// The Roles step's balance card and the setup picks' team strength: both
// scores and the verdict, on the scales and in words, without a caption that
// explains them.
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { BalanceCard } from '@/components/balance-card';
import { TeamStrength } from '@/components/team-strength';

const TABLE = {
  script: 'horrors',
  players: 9,
  roles: [
    'detective',
    'watchman',
    'hoflibrarian',
    'teacher',
    'mortician',
    'carpenter',
    'executioner',
    'banshee',
    'monster',
  ],
  curses: ['amnesiac'],
};
const SCORE = /^\d\.\d, typical 2\.5$/;

for (const [name, Part] of [
  ['balance card', BalanceCard],
  ['team strength', TeamStrength],
] as const) {
  test(`the ${name} says both scores and the verdict, and no caption`, async () => {
    await page.viewport(1280, 900);
    const { container } = await render(<Part {...TABLE} />);
    for (const side of ['Good strength', 'Evil strength'])
      expect(
        page
          .getByRole('meter', { name: side })
          .element()
          .getAttribute('aria-valuetext'),
      ).toMatch(SCORE);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(/^(Balanced|Favours Good|Favours Evil)$/);
    expect(container.textContent).not.toMatch(/above|below|lean \+|±/);
  });

  test(`the ${name} asks for both teams while one is missing`, async () => {
    await page.viewport(1280, 900);
    await render(<Part {...TABLE} roles={['detective']} />);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(/^No verdict yet/);
    await expect
      .element(
        page.getByText('Choose Villagers and Evil roles to compare the teams.'),
      )
      .toBeVisible();
  });
}

test('on a phone each team’s button carries its score', async () => {
  await page.viewport(375, 700);
  await render(<BalanceCard {...TABLE} />);
  for (const side of ['Good', 'Evil'])
    await expect
      .element(page.getByRole('button', { name: `${side} strength` }))
      .toHaveAccessibleName(
        new RegExp(`^${side} strength ${SCORE.source.slice(1)}`),
      );
});
