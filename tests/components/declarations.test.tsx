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
      controls={game.controls.filter(
        (c) => c.waiting || c.action === 'recordClaim',
      )}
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

/** Opens the Storyteller's form and goes as far as the ruling: `by` declares
 * a kill on P5. */
async function declareFor(by: string) {
  const form = await teller(views().desk);
  await button('Declare for a player').click();
  await expect.element(button('Choose a player')).toBeDisabled();
  await button(by).click();
  await button(`Declare for ${by}`).click();
  return form;
}
async function killOfP5() {
  await button(/^Vigilante/).click();
  await button('P5').click();
  await button('Declare a kill on P5').click();
}
const seat = (n: number) => views().desk.players[n - 1].id;

test('the Storyteller declares for a player who does not hold the role, with no override', async () => {
  const { submit, sent } = await declareFor('P3');
  await expect
    .element(button(/^Magistrate/))
    .toHaveTextContent('Nobody is about to be executed.');
  await killOfP5();
  await expect
    .element(
      page.getByText('P3 declares: “I am the Vigilante, and I kill P5.”'),
    )
    .toBeVisible();
  await expect
    .element(page.getByText('Not true. P3 is the Magistrate.'))
    .toBeVisible();
  await expect
    .element(page.getByText('Suggested: Nothing happens.'))
    .toBeVisible();
  expect(submit).not.toHaveBeenCalled();
  await button('Nothing happens').click();
  expect(sent()[0].action).toBe('recordClaim');
  const values = sent()[1];
  // Everything the control asks for goes with it, such as the state it was
  // drawn for, so that a vote or a message meanwhile does not refuse it.
  const { fields } = views().desk.controls.find(
    (c) => c.action === 'recordClaim',
  )!;
  expect(values.phaseToken).toBeTruthy();
  expect(values).toEqual({
    ...Object.fromEntries(fields.map((f) => [f.key, f.value ?? ''])),
    player: seat(3),
    role: 'vigilante',
    target: seat(5),
    outcome: 'nothing',
  });
});

test('a true declaration names who dies, and overruling it takes the override', async () => {
  const { sent } = await declareFor('P1');
  await killOfP5();
  await expect
    .element(page.getByText('True. P1 is the Vigilante.'))
    .toBeVisible();
  await expect.element(button('P5 dies')).toBeEnabled();
  await button('Overrule').click();
  await expect.element(button('Nothing happens')).toBeDisabled();
  await page.getByLabelText('Override the rules').click();
  await button('Nothing happens').click();
  expect(sent()[1]).toMatchObject({ outcome: 'nothing', override: true });
});

test('a declaration made already says so as the player’s page does, and takes the override', async () => {
  const { sent } = await declareFor('P2');
  await expect
    .element(button(/^Vigilante/))
    .toHaveTextContent('You have already declared this.');
  await killOfP5();
  await expect
    .element(
      page.getByText('P2’s page says: “You have already declared this.”'),
    )
    .toBeVisible();
  await expect.element(button('Nothing happens')).toBeDisabled();
  await page.getByLabelText('Override the rules').click();
  await button('Nothing happens').click();
  expect(sent()[1]).toMatchObject({
    player: seat(2),
    outcome: 'nothing',
    override: true,
  });
});

test('while a declaration waits the Storyteller cannot open the form', async () => {
  await teller(views().lie);
  await expect.element(button('Declare for a player')).not.toBeInTheDocument();
});

test('with nothing wanted but a form that has to wait, the section is left out', async () => {
  const day = views().desk;
  const blocked = {
    ...day,
    controls: day.controls.map((c) =>
      c.action === 'recordClaim' ? { ...c, reason: 'Settle the death.' } : c,
    ),
  };
  await teller(blocked);
  await expect
    .element(page.getByRole('heading', { name: 'For you now' }))
    .not.toBeInTheDocument();
  await teller(day);
  await expect
    .element(page.getByRole('heading', { name: 'For you now' }))
    .toBeVisible();
  await expect.element(button('Declare for a player')).toBeVisible();
});

test('a form that is open when a death comes first stays open and says so', async () => {
  const day = views().desk;
  const props = (reason?: string) => ({
    game: day,
    open: vi.fn(),
    controls: day.controls
      .filter((c) => c.action === 'recordClaim')
      .map((c) => ({ ...c, reason })),
    hints: [],
    setChatPlayer: () => {},
    setActiveTab: () => {},
    submit: vi.fn() as never,
    controlPending: () => 'idle' as const,
    socket: { connected: true } as never,
    refresh: vi.fn() as never,
  });
  const screen = await render(<DayNeeds {...props()} />);
  await button('Declare for a player').click();
  await button('P3').click();
  await screen.rerender(<DayNeeds {...props('Settle the death.')} />);
  await expect.element(page.getByText('Settle the death.')).toBeVisible();
  await expect.element(page.getByRole('dialog')).toBeVisible();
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
