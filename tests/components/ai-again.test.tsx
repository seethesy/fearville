// Playing games once more, and setups kept under a name.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { defaultSeat, type RunSettings } from '@/lib/ai-games/settings';
import type { Template } from '@/lib/ai-games/templates';
import {
  added,
  button,
  fits,
  heading,
  open,
  posted,
  rowOf,
  RUN,
  seats,
  segment,
  server,
  standIn,
} from './ai-console';

standIn();

const cpu = { archetype: 'Leader', skill: 'Expert', randomness: 35 } as const;
const ten: RunSettings = {
  script: 'horrorsPlus',
  seats: seats.concat(seats).map((_, i) => ({ ...defaultSeat(i), cpu })),
  roles: {
    from: 'picked',
    roles:
      'mayor doctor teacher vigilante tracker hunter exorcist jester hexer monster'.split(
        ' ',
      ),
    curses: ['sinful', 'drunk'],
  },
  storyteller: {
    style: 'balanced',
    weights: {
      connection: 30,
      deduction: 30,
      pacing: 15,
      opportunity: 15,
      variety: 10,
    },
  },
  speed: 4,
  games: 20,
};
const words = (text: string | RegExp) =>
  expect.element(page.getByText(text)).toBeVisible();

test('a game is run again with its own players or its set, on new deals or the old ones', async () => {
  server.games = [rowOf(147)];
  server.kept = {
    run: RUN,
    games: 20,
    settings: {
      ...ten,
      seats: ten.seats.slice(0, 8),
      roles: { from: 'random' },
    },
    game: {
      id: 147,
      players: ten.seats
        .slice(0, 8)
        .map(() => ({ archetype: 'Quiet', skill: 'New' })),
    },
  };
  await open();
  await button('View game 147').click();
  await button('Run again').click();
  await expect.element(heading('New AI game')).toHaveFocus();
  const games = page.getByLabelText('Games', { exact: true });
  const mara = page.getByRole('combobox', { name: 'Archetype, Mara' });
  await expect.element(games).toHaveValue('1');
  await expect.element(mara).toHaveValue('Quiet');
  await expect
    .element(page.getByRole('radio', { name: 'New deals' }))
    .toBeChecked();
  fits();

  await segment('Settings of', 'Its set of 20').click();
  await expect.element(games).toHaveValue('20');
  await expect.element(mara).toHaveValue('Leader');
  await segment('Deals', 'The same deals').click();
  await words(/^The old deals in the same order/);
  await button('More: Players').click();
  await words(/no longer match the old ones one to one/);
  await button(/^Start/).click();
  await expect.element(heading('Game 147')).toBeVisible();
  expect(server.sent.some((s) => s.path.endsWith('/again?game=147'))).toBe(
    true,
  );
  expect(added()[0]).toMatchObject([{ games: 20, deals: { run: RUN } }]);
});

test('a set is run again from the games it left', async () => {
  server.games = [rowOf(147)];
  server.kept = { run: RUN, games: 2, settings: ten, game: null };
  window.history.replaceState(null, '', `?set=${RUN}`);
  await open();
  await button('Run this set again').click();
  await expect.element(heading('New AI game')).toHaveFocus();
  // A set has no other settings to ask about.
  await expect
    .element(page.getByRole('group', { name: 'Settings of' }))
    .not.toBeInTheDocument();
  await button(/^Start/).click();
  expect(added()[0][0]).not.toHaveProperty('deals');
});

test('a template is used at another size, updated, renamed and deleted', async () => {
  const saved: Template = {
    id: 't1',
    name: 'Ten with the Mayor',
    settings: ten,
    revision: 3,
  };
  server.templates = [saved];
  server.more = (at, _query, { body }) => {
    if (at !== '/templates' || !body) return null;
    // Somebody else was first.
    if (body.revision !== server.templates[0].revision)
      return Response.json(
        { error: 'It was changed.', code: 'AI_TEMPLATE_CHANGED' },
        { status: 409 },
      );
    const now = { ...server.templates[0], revision: 5 };
    if (body.action === 'rename') now.name = String(body.name);
    server.templates = body.action === 'delete' ? [] : [now];
    return { id: 't1', templates: server.templates };
  };
  await open();
  await button('New AI game').click();
  await userEvent.selectOptions(
    page.getByRole('combobox', { name: 'Template', exact: true }),
    'Ten with the Mayor',
  );
  await button('Use').click();
  await words('The form is as in Ten with the Mayor.');
  await expect.element(button('Start 20 games')).toBeEnabled();
  fits();

  // Seven players are a table without the Mayor, and can start as they are.
  await page.getByText('Standard', { exact: true }).click();
  for (let i = 0; i < 3; i++) await button('Fewer: Players').click();
  await words(/^Dropped: .*Mayor/);
  await expect.element(button('Start 20 games')).toBeEnabled();
  // What another admin did to it meanwhile is not written over unseen.
  server.templates = [{ ...saved, revision: 4 }];
  await button('Update').click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('It was changed.');
  await expect
    .poll(() => server.sent.filter((s) => s.path.endsWith('/templates')).length)
    .toBe(3);
  await button('Update').click();
  await words('Ten with the Mayor is updated.');
  expect(posted().map((body) => body?.revision)).toEqual([3, 4]);
  expect(posted()[1]).toMatchObject({
    action: 'update',
    id: 't1',
    settings: { script: 'horrors', games: 20 },
  });

  const dialog = page.getByRole('dialog');
  await button('Rename').click();
  await userEvent.fill(dialog.getByLabelText('Name'), 'Seven');
  await userEvent.keyboard('{Enter}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(page.getByRole('combobox', { name: 'Template', exact: true }))
    .toHaveTextContent('Seven');
  expect(posted()[2]).toMatchObject({ action: 'rename', revision: 5 });

  // Deleting asks first, and Cancel keeps it.
  await button('Delete').click();
  await expect
    .element(dialog)
    .toHaveTextContent(/Delete Seven\?.*gone for every admin/);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(server.templates).toHaveLength(1);
  await button('Delete').click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect.element(button('Use')).not.toBeInTheDocument();
  fits();
});
