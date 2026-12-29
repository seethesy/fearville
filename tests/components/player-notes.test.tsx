import '../../app/styles/signpost.css';
import '../../app/styles/night.css';
import '../../app/styles/notes.css';
import { useState } from 'react';
import { expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { NotesPlayers } from '@/components/player-notes/players';
import { NotesRoles } from '@/components/player-notes/roles';
import { role, type Notebook } from '@/lib/game/types';

const empty: Notebook = { text: '', roles: {}, players: {} };

/** Player 1's Players tab on night 2, holding its notes as the Notes tab does. */
async function open({
  ready = true,
  start = () => empty,
}: {
  ready?: boolean;
  start?: (id: (name: string) => string) => Notebook;
} = {}) {
  const game = inject('tables').secondNight;
  const id = (name: string) => game.players.find((p) => p.name === name)!.id;
  const update = vi.fn<(next: Notebook) => void>();
  function Tab() {
    const [notes, setNotes] = useState(() => start(id));
    return (
      <NotesPlayers
        game={game}
        notes={notes}
        ready={ready}
        update={(next) => {
          update(next);
          setNotes(next);
        }}
      />
    );
  }
  await render(<Tab />);
  /** The latest saved note about a player. */
  const saved = (name: string) => update.mock.lastCall?.[0].players[id(name)];
  return { update, saved };
}

const row = (name: string) =>
  page.getByRole('button', {
    name: new RegExp(`^\\d+ ?${name} ?(Alive|Dead)`),
  });
const guess = (name: string) =>
  page.getByRole('button', { name: new RegExp(`^Role guess for ${name}: `) });
const sure = (name: string) => page.getByRole('button', { name, exact: true });

test('one row is open at a time, and the player’s own row reads You', async () => {
  await open();
  await expect.element(row('Player 1')).toHaveTextContent('You');
  await row('Player 2').click();
  await expect.element(guess('Player 2')).toBeVisible();
  await row('Player 3').click();
  await expect.element(guess('Player 3')).toBeVisible();
  await expect.element(guess('Player 2')).not.toBeInTheDocument();
  await row('Player 3').click();
  await expect.element(guess('Player 3')).not.toBeInTheDocument();
});

test('a new guess starts as Maybe, can be confirmed, and No guess clears both', async () => {
  const { saved } = await open();
  await row('Player 2').click();
  await guess('Player 2').click();
  const list = page.getByRole('dialog', { name: 'Player 2’s role' });
  await list.getByRole('button', { name: 'Doctor', exact: true }).click();
  await expect.element(list).not.toBeInTheDocument();
  await expect
    .element(guess('Player 2'))
    .toHaveAccessibleName('Role guess for Player 2: Doctor');
  await expect.element(sure('Maybe')).toHaveAttribute('aria-pressed', 'true');
  expect(saved('Player 2')).toEqual({
    role: 'doctor',
    confidence: 'suspected',
  });

  await sure('Confirmed').click();
  await expect.element(sure('Maybe')).toHaveAttribute('aria-pressed', 'false');
  await expect.element(row('Player 2')).toHaveTextContent(/Doctor, confirmed/);

  await guess('Player 2').click();
  await list.getByRole('button', { name: 'No guess' }).click();
  await expect.element(row('Player 2')).toHaveTextContent(/No guess/);
  expect(saved('Player 2')).toEqual({ role: '', confidence: '' });
});

test('a noted role on another player shows its icon in no team color', async () => {
  const roles = ['doctor', 'monster', 'juror'];
  await open({
    start: (id) => ({
      ...empty,
      players: Object.fromEntries(
        roles.map((role, i) => [
          id(`Player ${i + 2}`),
          { role, confidence: 'confirmed' as const },
        ]),
      ),
    }),
  });
  const colors = new Set<string>();
  for (const [i] of roles.entries()) {
    await row(`Player ${i + 2}`).click();
    await expect.element(guess(`Player ${i + 2}`)).toBeVisible();
    const button = guess(`Player ${i + 2}`).element();
    const icon = button.querySelector('.role-icon')!;
    expect(icon).not.toHaveAttribute('data-tone');
    // The text's own color, so a guess looks the same whatever its team.
    expect(getComputedStyle(icon).color).toBe(getComputedStyle(button).color);
    colors.add(getComputedStyle(icon).color);
  }
  expect(colors.size).toBe(1);
});

test('a role this player ruled out is left out of the list', async () => {
  await open({
    start: () => ({ ...empty, roles: { doctor: 0 } }),
  });
  await row('Player 2').click();
  await guess('Player 2').click();
  const list = page.getByRole('dialog', { name: 'Player 2’s role' });
  await expect
    .element(list.getByRole('button', { name: 'Judge' }))
    .toBeVisible();
  await expect
    .element(list.getByRole('button', { name: 'Doctor', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(list).toHaveTextContent('1 ruled out role is hidden.');
});

test('Cursed and Feared mark the nights tapped and show on the row', async () => {
  const { saved } = await open();
  await row('Player 4').click();
  await sure('Cursed').click();
  const nights = page.getByRole('group', { name: 'Cursed on' });
  // Only the nights played so far.
  await expect.element(nights.getByRole('checkbox')).toHaveLength(2);
  await nights.getByRole('checkbox', { name: 'Night 2' }).click();
  await nights.getByRole('checkbox', { name: 'Night 1' }).click();
  expect(saved('Player 4')?.marks).toEqual({ cursed: [1, 2] });
  await expect
    .element(row('Player 4'))
    .toHaveTextContent(/Cursed on nights 1 and 2/);
  await nights.getByRole('checkbox', { name: 'Night 1' }).click();
  expect(saved('Player 4')?.marks).toEqual({ cursed: [2] });
});

test('nothing can be edited until the notes have loaded', async () => {
  const { update } = await open({ ready: false });
  await row('Player 2').click();
  await expect.element(guess('Player 2')).toBeDisabled();
  await expect.element(sure('Cursed')).toBeDisabled();
  await expect
    .element(page.getByRole('textbox', { name: 'Note about Player 2' }))
    .toBeDisabled();
  expect(update).not.toHaveBeenCalled();
});

/** Player 1's Roles tab, with these marks. */
async function openRoles(roles: Notebook['roles'] = {}) {
  const game = inject('tables').secondNight;
  function Tab() {
    const [notes, setNotes] = useState<Notebook>({ ...empty, roles });
    return <NotesRoles game={game} notes={notes} ready update={setNotes} />;
  }
  await render(<Tab />);
}
const roleTile = (name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}: `) });

test('a role’s mark is its tile alone, with no check and no slash on it', async () => {
  await openRoles({ doctor: 2, judge: 0 });
  const style = (name: string, part = '') => {
    const tile = roleTile(name).element();
    return getComputedStyle(part ? tile.querySelector(part)! : tile);
  };
  await expect
    .element(roleTile('Doctor'))
    .toHaveAccessibleName('Doctor: In play. Change status');
  await expect
    .element(roleTile('Judge'))
    .toHaveAccessibleName('Judge: Ruled out. Change status');
  await expect
    .element(roleTile('Tracker'))
    .toHaveAccessibleName('Tracker: Possible. Change status');
  const frames = ['Doctor', 'Judge', 'Tracker'].map(
    (name) => style(name).borderImageSource,
  );
  expect(new Set(frames).size).toBe(3);
  expect(style('Judge', '.role-tile-name').textDecorationLine).toBe(
    'line-through',
  );
  expect(Number(style('Judge', '.role-icon').opacity)).toBeLessThan(1);
  for (const name of ['Doctor', 'Judge', 'Tracker']) {
    const tile = roleTile(name).element();
    // The role's drawing and its name, and nothing over them.
    expect(tile.children).toHaveLength(2);
    for (const part of ['::before', '::after'])
      expect(getComputedStyle(tile, part).content).toBe('none');
  }
});

test('the roles stand in each team by what they do, weakest first', async () => {
  await openRoles();
  const names = [
    ...document.querySelectorAll('[data-team="townsfolk"] .role-tile-name'),
  ].map((el) => el.textContent);
  const place = (id: string) => names.indexOf(role(id)!.name);
  const order = ['carpenter', 'teacher', 'judge', 'watchman', 'doctor'];
  expect(order.map(place)).toEqual(order.map(place).toSorted((a, b) => a - b));
  expect(place('carpenter')).toBe(0);
});

test('a role opens with its type line, its ability and its tips', async () => {
  await openRoles();
  await roleTile('Teacher').click();
  await page.getByRole('button', { name: 'Read ability' }).click();
  const sheet = page.getByRole('dialog', { name: 'Teacher' });
  await expect
    .element(sheet.getByText('Villager · Good · Knowledge'))
    .toBeVisible();
  await expect
    .element(sheet.getByRole('heading', { name: 'Tips' }))
    .toBeVisible();
});
