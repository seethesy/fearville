import '../../app/styles/day.css';
import { expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { DayDeeds, isDeed } from '@/app/table/page/day-deeds';
import { DayNeeds } from '@/app/table/page/day-needs';

const views = () => inject('tables').declarations;
type View = ReturnType<typeof views>['before'];
type Sent = [{ action: string }, Record<string, unknown>];

const button = (name: string | RegExp) => page.getByRole('button', { name });

/** The player's day section, with what the page sent. */
async function player(game: View, refuse = '') {
  await page.viewport(375, 812);
  const submit = vi.fn(async () => refuse || undefined);
  await render(
    <DayDeeds
      game={game}
      gold
      online
      deeds={game.controls.filter(isDeed)}
      submit={submit as never}
      controlPending={() => 'idle'}
    />,
  );
  await button('Make a declaration').click();
  return { submit, sent: () => submit.mock.lastCall as unknown as Sent };
}

test('a Judge declares that they are the Vigilante, after one question', async () => {
  const { submit, sent } = await player(views().before);
  await expect
    .element(button(/^Magistrate/))
    .toHaveTextContent('Nobody is about to be executed.');
  await expect.element(button(/^Magistrate/)).toBeDisabled();
  await button(/^Vigilante/).click();
  await expect.element(button('Choose a player')).toBeDisabled();
  await button('P4').click();
  await button('Declare a kill on P4').click();
  await expect
    .element(
      page.getByRole('dialog', {
        name: 'Declare that you are the Vigilante and kill P4?',
      }),
    )
    .toBeVisible();
  await expect.element(page.getByText('Everyone will be told.')).toBeVisible();
  expect(submit).not.toHaveBeenCalled();
  await button('Declare it').click();
  expect(sent()[0].action).toBe('vigilanteDeclare');
  expect(sent()[1]).toMatchObject({
    target: views().before.players[3].id,
    confirm: true,
  });
});

test('a declaration that was made stays in the list, greyed out', async () => {
  await player(views().after);
  await expect
    .element(page.getByText('You declared a kill on P4 today.'))
    .toBeVisible();
  await expect.element(button(/^Vigilante/)).toBeDisabled();
  await expect
    .element(button(/^Vigilante/))
    .toHaveTextContent('You have already declared this.');
});

/** The Storyteller's list with the declaration on top. */
async function teller(game: View) {
  await page.viewport(375, 812);
  const submit = vi.fn(async () => {});
  const open = vi.fn();
  await render(
    <DayNeeds
      {...{ game, open }}
      controls={game.controls.filter((c) => c.waiting)}
      hints={[]}
      setChatPlayer={() => {}}
      setActiveTab={() => {}}
      submit={submit as never}
      controlPending={() => 'idle'}
      refresh={async () => {}}
      socket={{ connected: true } as never}
    />,
  );
  return { submit, open, sent: () => submit.mock.lastCall as unknown as Sent };
}

test('the Storyteller reads whether a declaration is true and carries it out with one button', async () => {
  const { sent, open } = await teller(views().lie);
  await expect
    .element(
      page.getByText('P2 declares: “I am the Vigilante, and I kill P4.”'),
    )
    .toBeVisible();
  await expect.element(page.getByText('P2 is the Judge.')).toBeVisible();
  await expect
    .element(page.getByText('1 more to rule on after this.'))
    .toBeVisible();
  await button('Nothing happens').click();
  expect(sent()[0].action).toBe('ruleClaim');
  expect(sent()[1]).toMatchObject({ claim: views().lie.waitingClaim!.id });
  await button('Overrule').click();
  expect(open).toHaveBeenCalledOnce();
});

test('a true declaration’s button says who dies', async () => {
  const { sent } = await teller(views().real);
  await expect.element(page.getByText('P1 is the Vigilante.')).toBeVisible();
  await button('P4 dies').click();
  expect(sent()[1]).toMatchObject({ claim: views().real.waitingClaim!.id });
});

test('a target killed by day is replaced on the day page', async () => {
  const view = inject('tables').newTarget;
  const { submit, sent } = await teller(view);
  await expect
    .element(page.getByText(/^P3, the target of P4 \(Executioner\), died\./))
    .toBeVisible();
  await expect.element(button('Choose a player')).toBeDisabled();
  await button(/^P5/).click();
  expect(submit).not.toHaveBeenCalled();
  await button('Make P5 the target').click();
  expect(sent()[0].action).toBe('newTarget');
  expect(sent()[1]).toMatchObject({
    player: view.players[3].id,
    target: view.players[4].id,
  });
});
