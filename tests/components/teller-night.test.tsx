import '../../app/styles/table-marks.css';
import { expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { tableDisplay } from '@/app/table/page/display';
import { StorytellerNight } from '@/app/table/page/night-tasks';
import { Tabs } from '@/components/ui/tabs';
import { role } from '@/lib/game/types';

const nights = () => inject('tables').nights;
const dawns = () => inject('tables').dawns;

type Game = ReturnType<typeof nights>['tracker'];
type Setup = {
  refuse?: string;
  width?: number;
  height?: number;
  dawn?: ReturnType<typeof dawns>['hunter']['picked'];
};
/** The Storyteller's night with this task open and a server that answers. */
const open = (name: keyof ReturnType<typeof nights>, setup?: Setup) =>
  show(nights()[name], setup);
async function show(
  game: Game,
  { refuse = '', width = 390, height = 844, dawn }: Setup = {},
) {
  await page.viewport(width, height);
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
            dawn,
          }),
        );
  };
  const submit = vi.fn(async () => {});
  const socket = { connected: true, fetch };
  const night = (view: Game) => {
    const table = tableDisplay(
      {
        game: view,
        now: view.serverNow,
        offset: 0,
        open() {},
        submit,
        socket,
        actionPending: () => 'idle',
        controlPending: () => 'idle',
        activeTab: 'flow',
        compact: width <= 800,
        flash: false,
      } as never,
      null,
    );
    return (
      <Tabs value="flow">
        <StorytellerNight
          {...(table as never as Parameters<typeof StorytellerNight>[0])}
          rite={null}
        />
      </Tabs>
    );
  };
  const { rerender } = await render(night(game));
  /** The command the one button sent. */
  const sent = () =>
    submit.mock.lastCall as unknown as [
      { action: string },
      Record<string, unknown>,
    ];
  /** The table as it is after the server's answer. */
  const next = (view: Game) => rerender(night(view));
  return { game, submit, sent, asked, next };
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

test('each of a Dreameater’s guesses says whether it is right, and any can be changed', async () => {
  const game = inject('tables').celestials.dreameater.teller;
  const { sent } = await show(game, { width: 320 });
  const verdicts = () =>
    [...document.querySelectorAll('.guess-verdict')].map((v) => v.textContent);
  await expect
    .poll(verdicts)
    .toEqual([
      ...Array.from({ length: 4 }, () => 'Right'),
      ...Array.from({ length: 6 }, () => 'Wrong'),
    ]);
  await expect
    .element(page.getByText('Wrong guesses so far: 0 of 3.', { exact: false }))
    .toBeVisible();
  const { guesses } = game.nightConfirmation!.choice!;
  const real = game.players.find((p) => p.id === guesses![4].player)!;
  await page.getByRole('button', { name: /^Guess 5, role/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: new RegExp('^' + role(real.role!)!.name) })
    .click();
  await expect.poll(() => verdicts()[4]).toBe('Right');
  await page.getByRole('button', { name: 'Remove guess 10' }).click();
  await page.getByRole('button', { name: 'Resolve' }).click();
  const command = sent()[1];
  expect(command).toMatchObject({
    g1player: guesses![0].player,
    g1role: guesses![0].role,
    g5role: real.role,
    // Taken out, so nothing of it is sent.
    g10player: '',
    g10role: '',
    choiceId: 'sent',
  });
});

test('an impaired Quasar’s visits start as they happened, and each line can be changed', async () => {
  const { sent } = await show(inject('tables').celestials.quasar.teller, {
    width: 320,
  });
  const name = 'Tell Maximilian of the Northern Gate 1';
  const button = page.getByRole('button', { name });
  const lines = page.getByRole('list', { name: 'Who visited whom' });
  const line = lines.getByRole('button', { name: /^Evangeline 2 visited/ });
  await line.click();
  const whom = tiles('Whom Evangeline 2 visited');
  const chosen = () => whom.element().querySelectorAll('[aria-pressed="true"]');
  expect(chosen()).toHaveLength(2);
  await page.getByRole('button', { name: 'Nobody', exact: true }).click();
  await expect.element(line).not.toBeInTheDocument();
  // Someone who stayed in can be sent out.
  await page.getByRole('button', { name: 'P15', exact: true }).click();
  await tiles('Whom P15 visited').getByRole('button', { name: /^P19/ }).click();
  await expect
    .element(lines.getByRole('button', { name: 'P15 visited P19' }))
    .toBeVisible();
  await button.click();
  const { info } = sent()[1] as { info: string };
  expect(info.split(';')).toHaveLength(12);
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

test('a night of fourteen tasks never loses the open one on the smallest phone', async () => {
  const [first, ...steps] = inject('tables').longNight;
  expect(first.tasks).toHaveLength(14);
  const { next } = await show(first, { width: 320, height: 600 });
  const seen = (el: Element) => {
    const { top, bottom } = el.getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight;
  };
  const main = page.getByRole('button', { name: /^(Tell|Resolve|Go to dawn)/ });
  for (const step of steps) {
    const title = page.getByRole('heading', { level: 3 });
    const { name } = step.tasks.findLast((t) => t.done)!;
    await expect.element(title).toHaveTextContent(name.split(' · ')[0]);
    await expect.poll(() => seen(title.element())).toBe(true);
    expect(seen(main.element())).toBe(true);
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await page.getByRole('button', { name: 'Skip task' }).click();
    await next(step);
  }
  await expect
    .element(page.getByRole('button', { name: 'Go to dawn' }))
    .toBeVisible();
});

/** The dawn screen after this night. */
async function dawn(name: keyof ReturnType<typeof dawns>, setup?: Setup) {
  const { game, picked } = dawns()[name];
  const shown = await show(game, { dawn: picked, ...setup });
  await expect.element(page.getByText('P3 dies at dawn.')).toBeVisible();
  await page.getByRole('button', { name: 'Go to dawn' }).click();
  return shown;
}
const announce = page.getByRole('button', { name: /^Announce/ });

test('a night’s death with nothing to ask is announced with one tap', async () => {
  const { game, sent, asked } = await dawn('judge');
  await expect
    .element(page.getByRole('heading', { name: 'Dawn' }))
    .toHaveFocus();
  await expect.element(page.getByText('Attacked by the Wraith.')).toBeVisible();
  await expect.element(announce).toHaveTextContent('Announce 1 death');
  await announce.click();
  // The server worked the deaths out already; there is nothing to ask it.
  expect(asked).not.toHaveBeenCalled();
  expect(sent()).toEqual([
    expect.objectContaining({ action: 'announceDawn' }),
    {
      night: game.night,
      kill: [],
      spare: [],
      picks: {},
      deaths: [game.players[2].id],
    },
  ]);
});

test('a dying Hunter’s Haunt is asked for under the Hunter, and dies with them', async () => {
  const { game, sent } = await dawn('hunter', { width: 320, height: 600 });
  await expect.element(announce).toBeDisabled();
  await expect
    .element(page.getByText('Choose the Haunt who dies with P3.'))
    .toBeInViewport();
  const haunts = tiles('Which Haunt dies too?');
  expect(
    haunts.element().querySelectorAll('[aria-pressed="true"]'),
  ).toHaveLength(0);
  await haunts.getByRole('button', { name: /^P5/ }).click();
  await expect.element(announce).toHaveTextContent('Announce 2 deaths');
  // A look back at the night keeps what was chosen.
  await page.getByRole('button', { name: 'Back to the night' }).click();
  await page.getByRole('button', { name: 'Go to dawn' }).click();
  await announce.click();
  const [hunter, haunt] = [game.players[2].id, game.players[4].id];
  expect(sent()[1]).toMatchObject({
    picks: { [hunter]: { hunterHaunt: haunt } },
    deaths: [hunter, haunt],
  });
});

test('an Executioner whose target dies gets the next one before the morning', async () => {
  const { game, sent } = await dawn('target');
  await expect.element(announce).toBeDisabled();
  const names = tiles('Who is P4’s new target?');
  expect(
    names.element().querySelectorAll('[aria-pressed="true"]'),
  ).toHaveLength(0);
  // Nobody the rules bar is offered: not the Executioner, not the dead.
  for (const barred of [/^P3/, /^P4/])
    await expect
      .element(names.getByRole('button', { name: barred }))
      .not.toBeInTheDocument();
  await names.getByRole('button', { name: /^P5/ }).click();
  await announce.click();
  expect(sent()[1]).toMatchObject({
    picks: { [game.players[3].id]: { target: game.players[4].id } },
    deaths: [game.players[2].id],
  });
});

test('a tap keeps a player alive, and what the server refuses stands by the button', async () => {
  const { game, submit, asked } = await dawn('judge', {
    refuse: 'The Night Rite window is still open.',
  });
  const victim = tiles('Who dies tonight').getByRole('button', { name: /^P3/ });
  await expect.element(victim).toHaveAttribute('aria-pressed', 'true');
  await victim.click();
  await expect.element(victim).toHaveAttribute('aria-pressed', 'false');
  await expect
    .element(page.getByText('The Night Rite window is still open.'))
    .toBeVisible();
  expect(asked).toHaveBeenLastCalledWith(
    expect.objectContaining({ preview: true, spare: [game.players[2].id] }),
  );
  await expect.element(announce).toBeDisabled();
  expect(submit).not.toHaveBeenCalled();
});

test('a task that was put off comes back before the dawn', async () => {
  const { sent } = await open('putOff');
  await expect
    .element(
      page.getByRole('heading', { name: 'Tonight’s deaths wait for dawn' }),
    )
    .toBeVisible();
  await page.getByRole('button', { name: 'Go on' }).click();
  expect(sent()[0].action).toBe('nightDefer');
});

test('what the app finished is marked as done by it, and the answers wait for the last task', async () => {
  const { game } = await open('stopped');
  const judge = page.getByRole('listitem').filter({ hasText: /^Judge/ });
  await expect.element(judge).toHaveTextContent('Done by the app');
  // The path says what came of it: whom they compared and what they were told.
  await expect.element(judge).toHaveTextContent('P2, P4 · “Same alignment”');
  expect(game.tasks.find((t) => t.role === 'judge')).toMatchObject({
    done: true,
    auto: true,
  });
  await expect
    .element(page.getByRole('heading', { name: 'Lamplighter' }))
    .toBeVisible();
  await expect
    .element(page.getByText('Players get tonight’s results together'))
    .toBeVisible();
});
