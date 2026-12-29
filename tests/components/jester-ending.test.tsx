import '../../app/hub.css';
import '../../app/styles/shell.css';
import '../../app/styles/scenes.css';
import '../../app/styles/recap.css';
import '../../app/styles/ending.css';
import { afterEach, beforeEach, expect, inject, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { WinnersSheet } from '@/app/table/page/winners-sheet';
import type { SoundRequest } from '@/components/hub/sound';
import { Scene } from '@/components/scene';
import { PlayerEnding } from '@/components/session-recap/ending';
import { SessionRecaps } from '@/components/session-recap/history';
import type { OpenEnding } from '@/components/session-recap/use-ending';
import type { GameView } from '@/lib/game/view';
import { tablePlace } from '@/lib/scene';

const views = () => inject('tables').jester;
let sounds: string[] = [];
const hear = (event: Event) =>
  sounds.push((event as CustomEvent<SoundRequest>).detail.event);
beforeEach(() => {
  sounds = [];
  localStorage.removeItem('fearville-sounds');
  window.addEventListener('fearville:sound', hear);
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }));
});
afterEach(() => {
  window.removeEventListener('fearville:sound', hear);
  vi.unstubAllGlobals();
});

const endingOf = (game: GameView): OpenEnding => ({
  recap: game.recaps.at(-1)!,
  open: true,
  entering: `game-end:${game.code}`,
  finish() {},
  close() {},
  reopen: undefined,
});
const show = (game: GameView) =>
  render(
    <>
      <Scene place={tablePlace(game)} />
      <PlayerEnding
        game={game}
        ending={endingOf(game)}
        refresh={async () => {}}
        onReturn={() => {}}
        onClose={() => {}}
      />
    </>,
  );

test('everybody sees that the Jester won, by name and alone, in a scene of its own', async () => {
  await page.viewport(375, 812);
  await show(views().other);
  await expect
    .element(page.getByRole('heading', { level: 1 }))
    .toHaveTextContent('Jester Wins');
  await expect.element(page.getByText('You lost')).toBeVisible();
  const winners = page.getByRole('region', { name: 'The only winner' });
  expect(winners.getByRole('listitem').elements()).toHaveLength(1);
  await expect.element(winners).toHaveTextContent('Maximilian');
  expect(document.querySelector<HTMLElement>('.scene')!.dataset.place).toBe(
    'jester',
  );
  await expect
    .poll(() => document.querySelector('.scene-picture[data-ready]'))
    .not.toBeNull();
  // A player's phone plays nothing: the speaker sounds the Jester's win.
  expect(sounds).toEqual([]);
});

test('the Jester’s own page says that they won', async () => {
  await show(views().jester);
  await expect
    .element(page.getByText('You won', { exact: true }))
    .toBeVisible();
  expect(sounds).toEqual([]);
});

test('the table’s speaker plays the Jester’s own sound', async () => {
  await show(views().teller);
  await expect.poll(() => sounds).toEqual(['game.end.jester']);
});

test('the Storyteller chooses the Jester as a third side, who then wins alone', async () => {
  await page.viewport(375, 812);
  const game = views().before;
  const control = game.controls.find((c) => c.action === 'end')!;
  const submit = vi.fn(async () => '');
  await render(
    <WinnersSheet
      {...({
        game,
        selected: control,
        setSelected() {},
        submit,
        controlPending: () => 'idle',
        socket: { connected: true },
        setActiveTab() {},
      } as unknown as Parameters<typeof WinnersSheet>[0])}
    />,
  );
  const sheet = page.getByRole('dialog', { name: 'Who won?' });
  await userEvent.click(sheet.getByRole('button', { name: /^Good/ }));
  await expect
    .element(sheet.getByRole('group', { name: 'Travelers who win' }))
    .toBeVisible();
  await userEvent.click(sheet.getByRole('button', { name: /^Jester/ }));
  expect(
    sheet.getByRole('group', { name: 'Travelers who win' }).elements(),
  ).toHaveLength(0);
  const winners = sheet.getByRole('region', { name: 'Winners' });
  expect(winners.getByRole('listitem').elements()).toHaveLength(1);
  await expect.element(winners).toHaveTextContent('Maximilian');
  await userEvent.click(sheet.getByRole('button', { name: 'The Jester wins' }));
  expect(submit.mock.calls[0]).toMatchObject([
    { action: 'end' },
    { winner: 'jester' },
    true,
  ]);
});

test('Session Recap tells the Jester’s game in the Jester’s words', async () => {
  await render(<SessionRecaps game={views().other} expanded />);
  await expect
    .element(page.getByText('The Jester won', { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole('heading', { level: 3 }))
    .toHaveTextContent('The Jester Maximilian wins alone');
});
