// A finished game says whether it was rated, in the history and in its recap.
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { SessionRecaps } from '@/components/session-recap';
import { RecentGames } from '@/components/social/games';
import type { GameView } from '@/lib/game/view';
import type { RecentGame } from '@/lib/social/stats';

const game = (over: Partial<RecentGame>) =>
  ({
    id: 'game',
    code: '482913',
    hostName: 'Hollow Host',
    ended: 1_800_000_000_000,
    started: 1_799_997_000_000,
    players: 9,
    winner: 'good',
    reason: 'Reason',
    script: 'horrors',
    ranked: 1,
    role: 'judge',
    roleName: 'Judge',
    team: 'good',
    won: 1,
    storyteller: false,
    xp: 150,
    mvpVotes: 0,
    eloDelta: 0,
    ratingBefore: 1000,
    averageOpponentElo: 1000,
    averageTeamElo: 1000,
    ...over,
  }) as unknown as RecentGame;

for (const [ranked, said] of [
  [1, 'Horrors of Fearville · Rated · 9 players'],
  [0, 'Horrors of Fearville · Not rated · 9 players'],
] as const)
  test(`the history says “${said}”`, async () => {
    await render(<RecentGames games={[game({ ranked })]} handle="somebody" />);
    const row = page.getByRole('button', { name: /Judge/ });
    if (ranked) await expect.element(row).toHaveTextContent('+0 Elo');
    else await expect.element(row).not.toHaveTextContent('Elo');
    await row.click();
    await expect.element(page.getByText(said)).toBeVisible();
  });

test('a recap says it too, and one kept without the answer says nothing', async () => {
  const recaps = [true, false, undefined].map((ranked, i) => ({
    id: `r${i}`,
    number: i + 1,
    ended: 1_800_000_000_000,
    started: 1_799_997_000_000,
    winner: 'Good',
    script: 'horrors',
    ranked,
    players: [],
    decisions: [],
    messages: [],
    mvpCounts: {},
    winners: [],
  }));
  await render(
    <SessionRecaps
      game={{ recaps, me: 'host', host: true } as unknown as GameView}
      expanded
    />,
  );
  const said = [...document.querySelectorAll('.past-game > .muted')];
  expect(said.map((p) => p.textContent)).toEqual([
    'Horrors of Fearville',
    'Horrors of Fearville · Not rated',
    'Horrors of Fearville · Rated',
  ]);
});
