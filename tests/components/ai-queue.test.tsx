// The queue of AI games on the record page.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import {
  button,
  fits,
  heading,
  open,
  posted,
  segment,
  server,
  setOf,
  standIn,
} from './ai-console';

standIn();

const rows = () =>
  [...document.querySelectorAll('.ai-queue > li')].map((li) => li.textContent);
const says = (text: string | RegExp) =>
  expect.element(page.getByText(text)).toBeVisible();

test('the queue shows what plays, waits and failed, and changes from the keyboard', async () => {
  server.shown = 5;
  server.waiting = [
    setOf('a', { games: 10 }),
    setOf('b', { games: 20, players: 7, style: 'dramatic' }),
    setOf('c', { games: 30, script: 'horrorsPlus', players: 12, by: null }),
  ];
  server.failed = [
    setOf('d', { state: 'failed', games: 40, why: 'it could not be saved' }),
  ];
  await open();
  await expect.element(heading('Queue')).toBeVisible();
  await says('60 games to play, room for 1,940 more.');
  expect(rows()).toEqual([
    expect.stringMatching(/^RunningGame 1471 of 2 · Night 1Standard · 5/),
    'Waiting10 gamesStandard · 5 players · Balanced · 8x · added by Ada',
    'Waiting20 gamesStandard · 7 players · Dramatic · 8x · added by Ada',
    'Waiting30 gamesPlus · 12 players · Balanced · 8x',
    'Failed40 gamesStandard · 5 players · Balanced · 8x · added by AdaIt could not be saved.',
  ]);
  fits();
  await expect.element(button('Move up: 10 games at place 1')).toBeDisabled();
  await expect.element(button('Move down: 30 games at place 3')).toBeDisabled();

  // The focus goes with the set, to where it can still be moved from.
  const up = button('Move up: 20 games at place 2');
  (up.element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(button('Move down: 20 games at place 1')).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect.element(button('Move down: 20 games at place 2')).toHaveFocus();
  expect(posted()).toEqual([
    { action: 'up', id: 'b' },
    { action: 'down', id: 'b' },
  ]);

  await segment('Sets at once', '3').click();
  await expect.element(page.getByRole('radio', { name: '3' })).toBeChecked();
  await button('Pause the queue').click();
  await says(/^Paused: what is playing goes on/);
  await button('Continue the queue').click();
  await expect.element(button('Pause the queue')).toBeVisible();
  expect(posted().slice(2)).toEqual([
    { action: 'lanes', lanes: 3 },
    { action: 'pause' },
    { action: 'continue' },
  ]);

  // Nothing leaves it without being asked about.
  const dialog = page.getByRole('dialog');
  await button('Remove: 30 games at place 3').click();
  await expect.element(dialog).toHaveTextContent('will not be played');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(server.waiting).toHaveLength(3);
  await button('Remove: failed set of 40 games').click();
  await button('Remove the set').click();
  await expect.element(heading('Queue')).toHaveFocus();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.poll(() => rows().length).toBe(4);
  await button('Clear').click();
  await expect
    .element(dialog)
    .toHaveTextContent('3 waiting sets with 60 games will not be played.');
  await button('Clear the queue').click();
  await expect.poll(() => rows().length).toBe(1);
  await expect.element(button('Clear')).not.toBeInTheDocument();
});

test('an empty queue says so, and a set that has to wait is shown in it', async () => {
  server.waits = true;
  await open();
  await says('Nothing to play, room for 2,000 more.');
  await expect.element(page.getByRole('radio', { name: '1' })).toBeChecked();
  fits();
  await button('New AI game').click();
  await button(/^Start/).click();
  await expect.element(heading('AI games')).toHaveFocus();
  await says(/^The new set waits for its turn\./);
  expect(rows()).toEqual([expect.stringMatching(/^Waiting10 games/)]);
});

test('a change that is refused says why, and the queue is looked at again', async () => {
  server.waiting = [setOf('a')];
  server.more = (at) =>
    at === '/queue' &&
    Response.json({ error: 'This set is no longer waiting.' }, { status: 400 });
  await open();
  await button('Remove: 10 games at place 1').click();
  await button('Remove the set').click();
  await expect
    .element(page.getByRole('dialog').getByRole('alert'))
    .toHaveTextContent('This set is no longer waiting.');
});
