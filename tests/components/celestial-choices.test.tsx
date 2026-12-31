import { afterEach, beforeEach, expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { TableNightChoice } from '@/components/table-night-choice';
import type { GameView } from '@/lib/game/view';
import '../../app/styles/night.css';

let sent: Record<string, unknown>[] = [];
beforeEach(async () => {
  sent = [];
  await page.viewport(375, 812);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url !== '/api/game') return Response.json({ account: null });
    sent.push(JSON.parse(init!.body as string));
    return Response.json({});
  });
});
afterEach(() => vi.unstubAllGlobals());

const button = (name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const choice = (game: GameView) => (
  <AccountProvider>
    <TableNightChoice
      game={game}
      prompt={game.nightChoice!}
      clock={{ seconds: 40, share: 0.6, urgent: false, total: 60000 }}
      figures
      roleId={game.players.find((p) => p.id === game.me)?.role}
      refresh={async () => {}}
    />
  </AccountProvider>
);

test('a Prophet names three different roles, and none is offered twice', async () => {
  await render(choice(inject('tables').celestials.prophet.seat));
  await expect.element(button('Choose 3 roles')).toBeDisabled();
  await expect.element(button('Not tonight')).toBeEnabled();
  const sheet = page.getByRole('dialog');
  const name = async (row: number, role: string, not: string[]) => {
    await button(`Role ${row}: Choose a role`).click();
    for (const other of not)
      await expect
        .element(sheet.getByRole('button', { name: new RegExp('^' + other) }))
        .not.toBeInTheDocument();
    await sheet.getByRole('button', { name: new RegExp('^' + role) }).click();
  };
  await name(1, 'Halo', ['Prophet', 'Nightmare']);
  await name(2, 'Comet', ['Halo']);
  await expect.element(button('Choose 3 roles')).toBeDisabled();
  await name(3, 'Gravedigger', ['Halo', 'Comet']);
  await button('Confirm').click();
  await expect
    .element(page.getByRole('alertdialog'))
    .toHaveAccessibleName('Name Halo, Comet and Gravedigger?');
  await button('Use it now').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].guesses).toEqual(
    ['halo', 'comet', 'gravedigger'].map((role) => ({ player: '', role })),
  );
});

const wide = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;
test('a Dreameater’s ten guesses fit a phone, and nobody is guessed twice', async () => {
  const game = inject('tables').celestials.dreameater.sent;
  const guesses = game.nightChoice!.choice!.guesses!;
  await render(choice(game));
  expect(wide()).toBe(true);
  expect(
    page.getByRole('button', { name: /^Remove guess/ }).all(),
  ).toHaveLength(10);
  await button('Remove guess 2').click();
  await button('Add a guess').click();
  // The new row stands last. Left empty it asks for nothing.
  await expect.element(button('Confirm')).toBeEnabled();
  await button('Guess 10, player: Choose a player').click();
  const sheet = page.getByRole('dialog');
  const offered = sheet.getByRole('group').getByRole('button').all();
  // Whoever another row names is not there.
  const left = game.nightChoice!.options.filter(
    (o) => o.eligible && !guesses.some((x) => x.player === o.id),
  );
  expect(offered.map((b) => b.element().textContent)).toEqual([
    expect.stringContaining(
      game.nightChoice!.options.find((o) => o.id === guesses[1].player)!.name,
    ),
    ...left.map((o) => expect.stringContaining(o.name)),
  ]);
  await offered[1].click();
  await expect.element(button('Complete your guess')).toBeDisabled();
  await button('Guess 10, role: Choose a role').click();
  await sheet.getByRole('button', { name: /^Halo/ }).click();
  await button('Confirm').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].guesses).toEqual([
    guesses[0],
    ...guesses.slice(2),
    { player: left[0].id, role: 'halo' },
  ]);
});
test('a Dreameater may make no guess, and starts with one row', async () => {
  await render(choice(inject('tables').celestials.dreameater.open));
  await expect.element(button('Complete your guess')).toBeDisabled();
  await expect
    .element(button('Guess 1, player: Choose a player'))
    .toBeVisible();
  await expect.element(button('Remove guess 1')).not.toBeInTheDocument();
  await button('Not tonight').click();
  await vi.waitFor(() => expect(sent[0]).toMatchObject({ pass: true }));
});
test('the Shinigami marks who came back beside the visit, or without one', async () => {
  const game = inject('tables').celestials.shinigami;
  await render(choice(game));
  const beside = page.getByRole('group', {
    name: 'Players to choose without a visit',
  });
  const visits = page.getByRole('group', { name: 'Choose a player' });
  await expect.element(button('Choose a player')).toBeDisabled();
  await beside.getByRole('button', { name: /^P3/ }).click();
  await expect.element(button('Confirm P3')).toBeEnabled();
  // One who is visited needs no second mark.
  await visits.getByRole('button', { name: /^P3/ }).click();
  await expect
    .element(beside.getByRole('button', { name: /^P3/ }))
    .not.toBeInTheDocument();
  await visits.getByRole('button', { name: /^P2/ }).click();
  await beside.getByRole('button', { name: /^P5/ }).click();
  await button(/^Confirm/).click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  const id = (seat: number) => game.players.find((p) => p.seat === seat)!.id;
  expect(sent[0]).toMatchObject({ target: id(2), also: [id(3), id(5)] });
});

test('Vayu sends visitors to other players, one row for each', async () => {
  const game = inject('tables').celestials.vayu.open;
  await render(choice(game));
  expect(wide()).toBe(true);
  const visitors = game.nightChoice!.visitors!;
  const rows = page.getByRole('list', { name: 'Your visitors' });
  expect(rows.getByRole('listitem').all()).toHaveLength(3);
  // As it opens everybody comes, and that can be confirmed.
  await expect.element(button('Confirm')).toBeEnabled();
  const [first, second, third] = visitors;
  await button(`${second.name}: Comes to you`).click();
  const sheet = page.getByRole('dialog', { name: `Send ${second.name} to…` });
  const tiles = sheet.getByRole('group', { name: `Send ${second.name} to` });
  // Neither the visitor nor Vayu is there to be picked.
  for (const id of [second.id, game.me!])
    await expect
      .element(
        tiles.getByRole('button', {
          name: game.players.find((p) => p.id === id)!.name,
          exact: true,
        }),
      )
      .not.toBeInTheDocument();
  await tiles
    .getByRole('button', { name: new RegExp('^' + third.name) })
    .click();
  await expect
    .element(button(`${second.name}: Goes to ${third.name}`))
    .toBeVisible();
  // They may still be let in.
  await button(`${first.name}: Comes to you`).click();
  await page.getByRole('button', { name: 'Let them come to you' }).click();
  await button('Confirm').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].sends).toEqual([{ visitor: second.id, to: third.id }]);
});
test('what Vayu sent stands on their page', async () => {
  const game = inject('tables').celestials.vayu.sent;
  await render(choice(game));
  const { visitors, choice: made } = game.nightChoice!;
  const to = game.players.find((p) => p.id === made!.sends![0].to)!.name;
  for (const [i, v] of visitors!.entries())
    await expect
      .element(button(`${v.name}: ${i < 2 ? `Goes to ${to}` : 'Comes to you'}`))
      .toBeVisible();
  await expect.element(page.getByRole('status')).toHaveTextContent('Sent.');
});
