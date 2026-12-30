import { afterEach, beforeEach, expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { DayDeeds, isDeed } from '@/app/table/page/day-deeds';
import { AccountProvider } from '@/components/hub/account-context';
import { TableNightChoice } from '@/components/table-night-choice';
import type { GameView } from '@/lib/game/view';
import '../../app/styles/day.css';
import '../../app/styles/night.css';

// A guest's settings are kept on the device.
const KEY = 'fearville-sound-settings';
let sent: Record<string, unknown>[] = [];
let answers: Response[] = [];
beforeEach(async () => {
  sent = [];
  answers = [];
  localStorage.removeItem(KEY);
  await page.viewport(375, 812);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url !== '/api/game') return Response.json({ account: null });
    sent.push(JSON.parse(init!.body as string));
    return answers.shift() ?? Response.json({});
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(KEY);
});
const dontAsk = () =>
  localStorage.setItem(KEY, JSON.stringify({ askOnce: false }));

const button = (name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const question = () => page.getByRole('alertdialog');
const choice = (game: GameView, seconds = 40) => (
  <AccountProvider>
    <TableNightChoice
      game={game}
      prompt={game.nightChoice!}
      clock={{ seconds, share: seconds / 60, urgent: false, total: 60000 }}
      figures
      refresh={async () => {}}
    />
  </AccountProvider>
);

test('an Exorcist is asked once more; Cancel keeps the choice and the clock', async () => {
  const { first } = inject('tables').exorcist;
  const view = await render(choice(first));
  await button('P3').click();
  await button('Confirm P3').click();
  await expect.element(question()).toHaveAccessibleName('Visit P3?');
  await expect
    .element(question())
    .toHaveTextContent('You can do this once per game.');
  expect(sent).toEqual([]);
  await button('Cancel').click();
  await expect.element(question()).not.toBeInTheDocument();
  await view.rerender(choice(first, 30));
  await expect.element(button('P3')).toHaveAttribute('aria-pressed', 'true');
  expect(sent).toEqual([]);

  // A send that failed keeps the answer: the same choice goes again at once.
  answers = [Response.json({ error: 'Try again.' }, { status: 500 })];
  await button('Confirm P3').click();
  await button('Use it now').click();
  await button('Send again').click();
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  const target = first.players.find((p) => p.name === 'P3')!.id;
  for (const body of sent)
    expect(body).toMatchObject({ action: 'nightChoice', target });
});

test('the question closes with nothing sent when the time runs out', async () => {
  const { first } = inject('tables').exorcist;
  const view = await render(choice(first, 1));
  await button('P3').click();
  await button('Confirm P3').click();
  await expect.element(question()).toBeVisible();
  await view.rerender(choice(first, 0));
  await expect.element(question()).not.toBeInTheDocument();
  expect(sent).toEqual([]);
});

test('passing does not ask, and the Voodoo Doctor’s question names the curse', async () => {
  const { hexer } = inject('tables').exorcist;
  await render(choice(hexer));
  await button('Not tonight').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ pass: true });
  await button('P3').click();
  await page.getByRole('radio', { name: 'Vengeful' }).click();
  await button(/^Confirm P3, Vengeful/).click();
  await expect
    .element(question())
    .toHaveAccessibleName('Visit P3 with the curse Vengeful?');
  expect(sent).toHaveLength(1);
});

test('with the setting off one Confirm sends the visit and one makes the declaration', async () => {
  dontAsk();
  const view = await render(choice(inject('tables').exorcist.first));
  await button('P3').click();
  await button('Confirm P3').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  await expect.element(question()).not.toBeInTheDocument();
  await view.unmount();

  const game = inject('tables').declarations.before;
  const submit = vi.fn(async () => {});
  await render(
    <AccountProvider>
      <DayDeeds
        game={game}
        gold
        online
        deeds={game.controls.filter(isDeed)}
        submit={submit as never}
        controlPending={() => 'idle'}
      />
    </AccountProvider>,
  );
  await button('Make a declaration').click();
  await button(/^Vigilante/).click();
  await button('P4').click();
  await button('Declare a kill on P4').click();
  expect(submit.mock.lastCall as unknown[]).toMatchObject([
    { action: 'vigilanteDeclare' },
    { target: game.players[3].id, confirm: true },
    true,
  ]);
});

test('an Amnesiac is not asked, whatever their ability', async () => {
  for (const game of [
    inject('tables').amnesiacExorcist,
    inject('tables').amnesiacDoctor,
  ]) {
    sent = [];
    const view = await render(choice(game));
    await button('P3').click();
    await button('Confirm P3').click();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await expect.element(question()).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/once per game/i);
    await view.unmount();
  }
});

test('whoever a Voodoo Doctor can’t curse is gray with one reason, alive, dead or their own seat', async () => {
  const { hexer } = inject('tables').exorcist;
  const dead = hexer.players.map((p) =>
    p.name === 'P5' ? { ...p, alive: false } : p,
  );
  const options = hexer.nightChoice!.options.map((o) =>
    ['P4', 'P5'].includes(o.name) ? { ...o, eligible: false } : o,
  );
  await render(
    choice({
      ...hexer,
      players: dead,
      nightChoice: { ...hexer.nightChoice!, options },
    }),
  );
  const tiles = page.getByRole('group', { name: 'Choose a player' });
  for (const name of ['P1', 'P3'])
    await expect
      .element(tiles.getByRole('button', { name: new RegExp('^' + name) }))
      .toBeEnabled();
  for (const name of ['P2', 'P4', 'P5', 'P6']) {
    const tile = tiles.getByRole('button', { name: new RegExp('^' + name) });
    await expect.element(tile).toBeDisabled();
    await expect.element(tile).toHaveTextContent('Can’t be cursed');
    await expect.element(tile).not.toHaveTextContent(/yourself|Not tonight/);
  }
});
