import '../../app/styles/day.css';
import { expect, inject, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { DeathAnnouncement } from '@/app/table/page/death-announcement';
import { deathMoment } from '@/app/table/page/moment-keys';
import { TellerStage } from '@/app/table/page/teller-stage';
import type { GameView } from '@/lib/game/view';

const NAME = 'Maximilian of the Northern Gate';
const LINE = `The Aurora lights up the sky: 3 Evil players voted for ${NAME}.`;
/** The end of a day on which seat 3 was executed. */
function executed(executionNews: string): GameView {
  const game = structuredClone(inject('tables').celestials.comet.day);
  const dead = game.players[2];
  Object.assign(dead, { name: NAME, alive: false, publicAlive: false });
  return { ...game, phase: 'dayReview', execution: dead.id, executionNews };
}
const announce = (news: string) =>
  render(
    <DeathAnnouncement
      moment={deathMoment(executed(news))!}
      reduced
      speaker={false}
      onEnd={() => {}}
    />,
  );

test('the announcement of the death carries the number, on the narrowest phone', async () => {
  await page.viewport(320, 640);
  await announce(LINE);
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent(`${NAME} was executed. ${LINE}`);
  const box = document
    .querySelector('.moment-death-news')!
    .getBoundingClientRect();
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(320);
});

test('any other execution says nothing more', async () => {
  await announce('');
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent(`${NAME} was executed.`);
  expect(document.querySelector('.moment-death-news')).toBeNull();
});

test('the Storyteller reads the same under who was executed', async () => {
  const game = executed(LINE);
  await render(
    <TellerStage
      game={game}
      id={game.execution}
      name={() => NAME}
      doomed=""
      news={LINE}
    />,
  );
  await expect.element(page.getByText(LINE)).toBeVisible();
});
