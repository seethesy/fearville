// Several sets of AI games set up on one page and added to the queue together.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import AdminShell from '@/components/admin/shell';
import {
  added,
  button,
  fits,
  heading,
  open,
  posted,
  segment,
  server,
  standIn,
} from './ai-console';

standIn();
const press = (keys: string) => userEvent.keyboard(keys);
const focus = (what: { element: () => Element }) =>
  (what.element() as HTMLElement).focus();
/** The line of each set in the list. */
const sets = () =>
  [...document.querySelectorAll('.ai-sets .ai-live')].map((e) =>
    (e.textContent ?? '').replace(/ · random roles.*/, ''),
  );

test('one set has no list, and starts as one', async () => {
  await open();
  await button('New AI game').click();
  await expect.element(heading('New AI game')).toBeVisible();
  await expect.element(heading('Sets')).not.toBeInTheDocument();
  await expect.element(heading('Set 1')).not.toBeInTheDocument();
  await expect.element(button('Start 10 games')).toBeVisible();
  // It is left without a question.
  await button('Cancel').click();
  await expect.element(heading('AI games')).toBeVisible();
  await button('New AI game').click();
  await button('Start 10 games').click();
  await expect.element(heading('Game 147')).toBeVisible();
  expect(added().map((s) => s.length)).toEqual([1]);
});

test('sets are copied, changed, moved and added together from the keyboard', async () => {
  await page.viewport(320, 700);
  await open();
  await button('New AI game').click();
  focus(button('Duplicate'));
  await press('{Enter}');
  await expect.element(heading('Set 2')).toHaveFocus();
  await expect.element(heading('New AI games')).toBeVisible();
  fits();
  // The copy changes, and the set it is of does not.
  await segment('Version', 'Plus').click();
  await segment('Style', 'Neutral').click();
  expect(sets()).toEqual([
    'Set 110 games · 8x · Standard · 8 players · Balanced',
    'Set 210 games · 8x · Plus · 8 players · Neutral',
  ]);
  focus(button('Add another'));
  await press('{Enter}');
  await expect.element(heading('Set 3')).toHaveFocus();
  await segment('Speed', 'Fast').click();
  await expect
    .element(page.getByText(/^3 sets, 30 games: about .+ hours one after/))
    .toBeVisible();

  // The button goes with the set it moves.
  focus(button('Move up: set 3'));
  await press('{Enter}');
  await expect.element(button('Move up: set 2')).toHaveFocus();
  await press('{Enter}');
  await expect.element(button('Move down: set 1')).toHaveFocus();
  expect(sets().map((s) => s.slice(0, 5))).toEqual(['Set 1', 'Set 2', 'Set 3']);
  expect(sets()[0]).toContain('Fast');
  await expect.element(heading('Set 1')).toBeVisible();

  // Closed and opened again.
  const row = button(/^Set 1 ?10 games/);
  await expect.element(row).toHaveAttribute('aria-expanded', 'true');
  focus(row);
  await press('{Enter}');
  await expect.element(row).toHaveAttribute('aria-expanded', 'false');
  await expect.element(heading('Roles')).not.toBeInTheDocument();
  await press('{Enter}');
  await expect.element(heading('Set 1')).toHaveFocus();
  fits();

  focus(button('Add 3 sets, 30 games'));
  await press('{Enter}');
  await expect.element(heading('AI games')).toHaveFocus();
  await expect.element(page.getByText(/^3 sets were added\./)).toBeVisible();
  const [order] = added();
  expect(order.map((s) => [s.script, s.storyteller.style, s.speed])).toEqual([
    ['horrors', 'balanced', 100],
    ['horrors', 'balanced', 8],
    ['horrorsPlus', 'neutral', 8],
  ]);
  // The next visit begins with one.
  await button('New AI game').click();
  await expect.element(heading('Sets')).not.toBeInTheDocument();
});

test('a mistake in one set adds none of them, and opens it with what to change', async () => {
  await open();
  await button('New AI game').click();
  await button('Add another').click();
  await segment('Roles in play', 'Preset').click();
  await button('Add another').click();
  await expect.element(heading('Set 3')).toHaveFocus();
  await expect
    .element(button(/^Set 2 ?Needs a change/))
    .toHaveAttribute('aria-expanded', 'false');
  await button('Add 3 sets, 30 games').click();
  await expect.element(heading('Set 2')).toHaveFocus();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent(/^Choose a preset/);
  expect(posted()).toEqual([]);
  await segment('Roles in play', 'Random').click();
  await expect.element(page.getByRole('alert')).not.toBeInTheDocument();

  // What only the server can see opens the set it is about.
  const full = 'The queue has room for 25 more games, and these are 30.';
  server.more = (at, _, { body }) =>
    at === '' && body
      ? Response.json({ error: full, code: 'AI_SET_3' }, { status: 400 })
      : null;
  await button('Add 3 sets, 30 games').click();
  await expect.element(heading('Set 3')).toHaveFocus();
  await expect.element(page.getByRole('alert')).toHaveTextContent(full);
  expect(server.waiting).toEqual([]);
});

test('the same sets sent again have the same name, and other ones do not', async () => {
  await open();
  await button('New AI game').click();
  await button('Duplicate').click();
  server.more = (at, _, { body }) =>
    at === '' && body ? new Response('', { status: 502 }) : null;
  const add = async (n: number) => {
    await button(/^Add 2 sets/).click();
    await expect.poll(() => added().length).toBe(n);
    await expect.element(page.getByRole('alert')).toBeVisible();
  };
  await add(1);
  await add(2);
  await button('More: Games').click();
  await add(3);
  const jobs = posted().map((b) => b!.job);
  expect(jobs[1]).toBe(jobs[0]);
  expect(jobs[2]).not.toBe(jobs[1]);
});

test('several sets are not lost without a question', async () => {
  window.history.replaceState(null, '', '?tab=ai');
  // The other tab has nothing to show, and says so.
  server.more = (at) =>
    at === '/api/admin'
      ? Response.json({ error: 'Not here.' }, { status: 500 })
      : null;
  await render(<AdminShell />);
  await button('New AI game').click();
  await button('Duplicate').click();
  await expect.element(heading('Set 2')).toHaveFocus();
  // Leaving by Cancel, by another tab and by closing the page.
  await button('Cancel').first().click();
  const dialog = page.getByRole('dialog');
  await expect
    .element(dialog)
    .toHaveTextContent('2 sets were not added to the queue and will be lost.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await button('Browse as').click();
  await expect.element(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(heading('Sets')).toBeVisible();
  const closing = () =>
    window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  expect(closing()).toBe(false);

  // Taking one out leaves one, which asks nothing.
  await button('Remove: set 1').click();
  await expect.element(dialog).toHaveTextContent('Remove set 1?');
  await dialog.getByRole('button', { name: 'Remove the set' }).click();
  await expect.element(heading('New AI game')).toHaveFocus();
  expect(closing()).toBe(true);
  await button('Duplicate').click();
  await button('Browse as').click();
  await dialog.getByRole('button', { name: 'Leave' }).click();
  await expect.element(heading('Sets')).not.toBeInTheDocument();
  await expect
    .element(button('Browse as'))
    .toHaveAttribute('aria-current', 'page');
});
