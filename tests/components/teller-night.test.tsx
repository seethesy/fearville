import '../../app/styles/table-marks.css';
import { expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { tableDisplay } from '@/app/table/page/display';
import { StorytellerNight } from '@/app/table/page/night-tasks';
import { Tabs } from '@/components/ui/tabs';

type Name = keyof ReturnType<typeof nights>;
const nights = () => inject('tables').nights;

/** The Storyteller's night with this task open and a server that answers. */
async function open(
  name: Name,
  { refuse = '', width = 390, height = 844 } = {},
) {
  await page.viewport(width, height);
  const game = nights()[name];
  const submit = vi.fn(async () => {});
  const asked = vi.fn<(command: Record<string, unknown>) => void>();
  const fetch = async (_: string, init: { body: string }) => {
    const command = JSON.parse(init.body) as Record<string, unknown>;
    asked(command);
    return refuse
      ? new Response(JSON.stringify({ error: refuse }), { status: 400 })
      : new Response(
          JSON.stringify({
            messages: [
              { to: 'P1', name: 'P1', text: `Told: ${String(command.info)}` },
            ],
            untrue: command.info !== 'No',
          }),
        );
  };
  const table = tableDisplay(
    {
      game,
      now: game.serverNow,
      offset: 0,
      open() {},
      submit,
      socket: { connected: true, fetch },
      actionPending: () => 'idle',
      controlPending: () => 'idle',
      activeTab: 'flow',
      compact: width <= 800,
      flash: false,
    } as never,
    null,
  );
  await render(
    <Tabs value="flow">
      <StorytellerNight
        {...(table as never as Parameters<typeof StorytellerNight>[0])}
        rite={null}
      />
    </Tabs>,
  );
  /** The command the one button sent. */
  const sent = () =>
    submit.mock.lastCall as unknown as [
      { action: string },
      Record<string, unknown>,
    ];
  return { game, submit, sent, asked };
}
const tell = page.getByRole('button', { name: 'Tell P1' });
const tiles = (label: string) => page.getByRole('group', { name: label });

test('a feared player’s false answer is suggested beside the true one and read before it is sent', async () => {
  const { submit, sent } = await open('apothecary');
  await expect.element(page.getByText('True: No')).toBeVisible();
  await expect
    .element(page.getByRole('button', { name: 'Yes', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
  await expect.element(page.getByText('Told: Yes')).toBeVisible();
  await tell.click();
  expect(submit).toHaveBeenCalledOnce();
  expect(sent()[0].action).toBe('night');
  expect(sent()[1]).toMatchObject({ info: 'Yes', choiceId: 'sent' });
});

test('the truth goes to a feared player only after a question', async () => {
  const { submit, sent } = await open('apothecary');
  await page.getByRole('button', { name: 'No', exact: true }).click();
  await tell.click();
  await expect.element(page.getByText('Tell P1 the truth?')).toBeVisible();
  expect(submit).not.toHaveBeenCalled();
  await page.getByRole('button', { name: 'Send the truth' }).click();
  expect(sent()[1]).toMatchObject({ info: 'No' });
});

test('a list of names is the Storyteller’s to choose, and the button waits for it', async () => {
  const { sent, asked } = await open('tracker');
  await expect.element(page.getByText('True: P2')).toBeVisible();
  await expect.element(tell).toBeDisabled();
  await expect.element(page.getByText('Choose what to tell P1.')).toBeVisible();
  const names = tiles('Players they visited');
  expect(
    names.element().querySelectorAll('[aria-pressed="true"]'),
  ).toHaveLength(0);
  expect(asked).not.toHaveBeenCalled();
  await names.getByRole('button', { name: /^P5/ }).click();
  await names.getByRole('button', { name: /^P4/ }).click();
  await tell.click();
  expect(sent()[1]).toMatchObject({ info: 'P5, P4' });
});

test('three picks and an answer finish on the smallest phone with the button on screen', async () => {
  const { game, sent } = await open('constellation', {
    width: 320,
    height: 600,
  });
  const button = tell.element();
  const visible = () => {
    const { top, bottom } = button.getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight;
  };
  for (const name of ['P2', 'P3', 'P6']) {
    expect(visible()).toBe(true);
    await expect.element(tell).toBeDisabled();
    await tiles('3 players')
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click();
  }
  expect(visible()).toBe(true);
  await tell.click();
  expect(sent()[1]).toMatchObject({
    star1: game.players[1].id,
    star2: game.players[2].id,
    star3: game.players[5].id,
  });
});

test('a refused answer says why beside the field and keeps the button gray', async () => {
  await open('constellation', { refuse: 'Exactly one must register as Evil.' });
  for (const name of ['P2', 'P3', 'P4'])
    await tiles('3 players')
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('Exactly one must register as Evil.');
  await expect.element(tell).toBeDisabled();
});

test('only the players the rules allow are offered, until they are overridden', async () => {
  await open('tracker');
  const mine = tiles('Chosen player');
  await expect
    .element(mine.getByRole('button', { name: /^P1/ }))
    .not.toBeInTheDocument();
  await page.getByRole('checkbox', { name: 'Override the rules' }).click();
  await expect
    .element(mine.getByRole('button', { name: /^P1/ }))
    .toHaveTextContent('P1 can’t choose themselves.');
});

test('skipping asks first; putting it off does not', async () => {
  const { submit, sent } = await open('tracker');
  await page.getByRole('button', { name: 'Skip' }).click();
  expect(submit).not.toHaveBeenCalled();
  await page.getByRole('button', { name: 'Skip task' }).click();
  expect(sent()[0].action).toBe('nightSkip');
  await page.getByRole('button', { name: 'Later' }).click();
  expect(sent()[0].action).toBe('nightDefer');
});
