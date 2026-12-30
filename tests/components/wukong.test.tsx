import '../../app/styles/role-card.css';
import '../../app/styles/night.css';
import '../../app/styles/seats.css';
import { afterEach, beforeEach, expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { RoleRevealCard } from '@/components/role-reveal-card';
import { TableNightChoice } from '@/components/table-night-choice';
import type { GameView } from '@/lib/game/view';
import { NightChoiceSent } from '../../app/table/page/ability-card';
import { EveryRole } from '../../app/table/page/every-role';

let sent: Record<string, unknown>[] = [];
beforeEach(async () => {
  sent = [];
  await page.viewport(320, 640);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url !== '/api/game') return Response.json({ account: null });
    sent.push(JSON.parse(init!.body as string));
    return Response.json({});
  });
});
afterEach(() => vi.unstubAllGlobals());

const views = () => inject('tables').celestials.wukong;
const button = (name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const fits = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;
const choice = (game: GameView) => (
  <AccountProvider>
    <TableNightChoice
      game={game}
      prompt={game.nightChoice!}
      clock={{ seconds: 40, share: 0.6, urgent: false, total: 60000 }}
      figures
      roleId="wukong"
      refresh={async () => {}}
    />
  </AccountProvider>
);
const ability = (name: string) =>
  page.getByRole('radio', { name, exact: true });

test('Wukong visits, uses an ability, or sends both together', async () => {
  const { open, dead } = views();
  const long = open.players[1];
  await render(choice(open));
  expect(fits()).toBe(true);
  await expect.element(button('Choose a player or an ability')).toBeDisabled();
  // A used ability is not offered, nor one with no use at night.
  await expect.element(ability('Comet')).not.toBeInTheDocument();
  await expect.element(ability('Sunlight')).not.toBeInTheDocument();
  await ability('Priest').click();
  await expect.element(button('Choose a player for Priest')).toBeDisabled();
  await page
    .getByRole('group', { name: 'Choose a player for Priest' })
    .getByRole('button', { name: new RegExp('^' + dead) })
    .click();
  await expect.element(button(`Confirm Priest: ${dead}`)).toBeEnabled();
  // The visit beside it: the ability waits for what the visit brings.
  await page
    .getByRole('group', { name: 'Choose a player', exact: true })
    .getByRole('button', { name: new RegExp('^' + long.name) })
    .click();
  await expect
    .element(page.getByText(/this isn’t used and you still have it/))
    .toBeVisible();
  expect(fits()).toBe(true);
  await button('Confirm visit and Priest').click();
  await expect
    .element(page.getByRole('alertdialog'))
    .toHaveAccessibleName('Use the Priest’s ability?');
  await button('Use it now').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    target: long.id,
    use: {
      role: 'priest',
      target: open.players.find((p) => p.name === dead)!.id,
    },
  });
});

test('an ability asks what its own card asks, and none takes it back', async () => {
  await render(choice(views().open));
  await ability('Dreameater').click();
  await expect.element(button('Complete your guess')).toBeDisabled();
  await button('Add a guess').click();
  expect(
    page.getByRole('button', { name: /^Guess \d, player/ }).all(),
  ).toHaveLength(2);
  await ability('None').click();
  await expect.element(button('Choose a player or an ability')).toBeDisabled();
});

test('the sent card says what they use as well', async () => {
  const { sent: game, dead } = views();
  await render(
    <NightChoiceSent
      game={game}
      prompt={game.nightChoice!}
      choice={game.nightChoice!.choice!}
      answers={[]}
      playing={false}
      answerPlaying={false}
      kind="learn"
    />,
  );
  await expect
    .element(
      page.getByText(`If the visit leaves you free, you use Priest: ${dead}.`),
    )
    .toBeVisible();
});

test('their card says what they hold, and no other character has that part', async () => {
  const { open } = views();
  const card = (game: GameView) => (
    <RoleRevealCard
      character={game.character!}
      held={game.wukong}
      onNameRoles={() => {}}
      script={game.script}
      open
      onClose={vi.fn()}
      finalFocus={() => null}
    />
  );
  const screen = await render(card(open));
  // The false life and the false ability read like the others.
  await expect
    .element(
      page.getByText('3 extra lives. Each one saves you from one death.'),
    )
    .toBeVisible();
  const rows = [...document.querySelectorAll('.role-reveal-dead li')];
  expect(rows.map((r) => r.textContent)).toEqual([
    'Priest1 use',
    'DreameaterNo limit',
    'ShinigamiNo limit',
    'Solar EclipseNo limit',
    'CometUsed',
    expect.stringMatching(/^(Sunlight|Polestar)1 use$/),
  ]);
  await expect.element(button('Name every role')).toBeVisible();
  await screen.rerender(card(inject('tables').celestials.comet.night));
  await expect.element(page.getByText('What you hold')).not.toBeInTheDocument();
});

test('the list of every role is sent whole, and answered as one', async () => {
  const { open } = views();
  await render(
    <EveryRole game={open} open onClose={() => {}} refresh={async () => {}} />,
  );
  // The last list stands there with its answer, which marks no single row.
  await expect
    .element(page.getByText('Not every role is right.'))
    .toBeVisible();
  await expect.element(button('Change a role to send again')).toBeDisabled();
  const sheet = page.getByRole('dialog', { name: 'Every player’s role' });
  await sheet.getByRole('button', { name: /^Guess 1, role/ }).click();
  await page
    .getByRole('dialog')
    .last()
    .getByRole('button', { name: /^Halo/ })
    .click();
  await button('Send in every role').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].action).toBe('wukongGuess');
  const roles = sent[0].roles as Record<string, string>;
  expect(Object.keys(roles)).toHaveLength(open.players.length - 1);
  expect(roles[open.players[1].id]).toBe('halo');
});
