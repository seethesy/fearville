// What stands on the New AI game page beside the game itself: the table mix,
// and what every setting means.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { RunSettings } from '@/lib/ai-games/settings';
import {
  button,
  fits,
  heading,
  open,
  posted,
  rowOf,
  server,
  standIn,
} from './ai-console';

standIn();

const choice = (name: string) =>
  page.getByRole('combobox', { name, exact: true });
const choose = (name: string, option: string) =>
  userEvent.selectOptions(choice(name), option);
const options = (name: string) =>
  [...choice(name).element().querySelectorAll('option')].map((o) => o.text);
const left = (group: string) =>
  page.getByRole('group', { name: group }).getByRole('status');

test('a table mix counts the open seats, and asks for a change when they run out', async () => {
  await open();
  await button('New AI game').click();
  const start = button(/^Start/);
  await expect
    .element(left('Skills'))
    .toHaveTextContent('8 of 8 seats left for New, Casual, Skilled or Expert.');
  // The one that breaks rules is not drawn by itself.
  await expect
    .element(left('Archetypes'))
    .toHaveTextContent(
      '8 of 8 seats left for Sleuth, Leader, Follower, Quiet, Bluffer or Chaotic.',
    );

  // From the keyboard, as any select.
  (choice('Skilled').element() as HTMLElement).focus();
  await userEvent.keyboard('I');
  await expect.element(choice('Skilled')).toHaveValue('in');
  await userEvent.keyboard('{Tab}2');
  await expect.element(choice('Expert')).toHaveValue('2');
  await expect
    .element(left('Skills'))
    .toHaveTextContent('6 of 8 seats left for Skilled.');

  await choose('Leader', '3');
  await choose('Follower', '4');
  await expect
    .element(left('Archetypes'))
    .toHaveTextContent(
      '1 of 8 seats left for Sleuth, Quiet, Bluffer or Chaotic.',
    );
  // No number goes over the table.
  expect(options('Quiet')).toEqual(['Off', 'In the mix', '1']);
  expect(options('Leader')).toEqual(['Off', 'In the mix', '1', '2', '3', '4']);

  // A player set by hand is one of the three.
  await choose('Archetype, Bram', 'Leader');
  await expect.element(left('Archetypes')).toHaveTextContent('1 of 8 seats');
  await choose('Archetype, Mara', 'Quiet');
  await expect
    .element(left('Archetypes'))
    .toHaveTextContent('All 8 seats are taken.');
  await expect.element(start).toBeEnabled();
  fits();

  // A smaller table keeps the numbers and says what to lower.
  await button('Fewer: Players').click();
  const issue =
    'Table mix: 7 asked for by archetype, and room for 6. Lower Leader or Follower.';
  await expect.element(left('Archetypes')).toHaveTextContent(issue);
  await expect.element(choice('Follower')).toHaveValue('4');
  await expect.element(start).toBeDisabled();
  await choose('Follower', '3');
  await expect.element(start).toBeEnabled();
  await start.click();
  await expect.element(heading('Game 147')).toBeVisible();
  const run = posted()[0] as RunSettings;
  expect(run.mix).toEqual({
    archetype: { Leader: 3, Follower: 3 },
    skill: { Skilled: 'in', Expert: 2 },
  });
  expect(run.seats.slice(0, 3).map((s) => s.cpu.archetype)).toEqual([
    'Quiet',
    'Leader',
    '',
  ]);
});

test('every setting has a button that says what it means and gives the form back', async () => {
  await open();
  await button('New AI game').click();
  await choose('Skill, Bram', 'Expert');
  const dialog = page.getByRole('dialog');
  for (const [name, says] of [
    ['Speed', 'It never changes what happens.'],
    ['Style', 'Connection 30%, Deduction 30%, Pacing 15%'],
    ['Archetype', 'Asks the most questions'],
    ['Skill', 'Believes accusations and ignores most evidence.'],
    ['Randomness', 'The chance, from 0 to 100'],
  ]) {
    const what = button(`What this means: ${name}`);
    (what.element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByRole('heading')).toHaveTextContent(name);
    await expect.element(dialog).toHaveTextContent(says);
    await userEvent.keyboard('{Escape}');
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(what).toHaveFocus();
  }
  await expect.element(choice('Skill, Bram')).toHaveValue('Expert');
  fits();
});

test('one page explains everything, and the score is explained where it stands', async () => {
  server.games = [rowOf(12)];
  await open();
  await button('What this means: Enjoyment').click();
  await expect
    .element(page.getByRole('dialog'))
    .toHaveTextContent(/An estimate[^]*Suspense, 20%/);
  await button('Close').click();
  await button('What the settings mean').click();
  await expect.element(heading('What the settings mean')).toHaveFocus();
  expect(
    [...document.querySelectorAll('.ai-games h3')].map((h) => h.textContent),
  ).toEqual([
    'Style',
    'Archetype',
    'Skill',
    'Randomness',
    'Speed',
    'Enjoyment',
  ]);
  fits();
  await button('All games').click();
  await expect.element(heading('AI games')).toHaveFocus();
});
