// Every kind of night choice on the smallest phone: each can be made, sent and
// changed with its button in view, the fuse stands where the server's time
// says, and a choice that did not reach the server stays to be sent again.
import { expect, test, type Page } from '@playwright/test';
import {
  boxOf,
  choiceTiles,
  closeNightPopups,
  controlTime,
  expectNoSidewaysScroll,
  openFixture,
  patchViews,
  playerTile,
  skipTutorials,
  viewAs,
} from './support';

test.use({ viewport: { width: 320, height: 600 } });

test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

const tonight = (page: Page) => page.getByRole('region', { name: 'Tonight' });
const refetch = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('pageshow')));

const PLAIN = {
  task: 'monster:test',
  deadline: null as number | null,
  conditional: false,
  count: 1,
  min: null as number | null,
  text: false,
  guesses: null as string | null,
  guessLimit: null as number | null,
  members: [],
  optional: false,
  flag: null as string | null,
  pick: null as null | {
    label: string;
    options: { value: string; label: string }[];
  },
  kind: null,
  label: 'Choose a player.',
};
type Choice = typeof PLAIN & { round: string; fear?: boolean };

/**
 * Player 3 on night 2, holding the choice `state.ask`. The server's answer is
 * stood in for, so a kind needs no role in play: what is sent lands in `sent`,
 * and the next view carries it as the player's own choice.
 */
async function hold(page: Page) {
  const state = {
    ask: null as Choice | null,
    choice: null as Record<string, unknown> | null,
    sent: [] as Record<string, unknown>[],
    refuse: '' as string,
  };
  await patchViews(
    page,
    (view) => {
      if (view.host || !state.ask) return;
      const players = view.players as {
        id: string;
        name: string;
        alive: boolean;
      }[];
      const { fear, ...ask } = state.ask;
      view.nightChoice = {
        ...ask,
        options: players.map((p, i) => ({
          id: p.id,
          name: p.name,
          seat: i + 1,
          eligible: p.id !== view.me && p.alive,
        })),
        fearOptions: fear
          ? players.map((p, i) => ({
              target: p.id,
              neighbors: [players[(i + 1) % players.length].id],
            }))
          : null,
        choice: state.choice,
      };
      view.nightChoiceDeadline = ask.deadline;
      view.timerLength = 60;
    },
    {
      dropDeltas: true,
      answer: (command) => {
        if (command.action !== 'nightChoice') return null;
        if (state.refuse) return state.refuse;
        state.sent.push(command);
        state.choice = {
          target: '',
          target2: '',
          target3: '',
          text: '',
          ...command,
        };
        return '';
      },
    },
  );
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, 'night-2-no-rite');
  await viewAs(page, 'Player 3');
  await expect(tonight(page)).toBeVisible();
  // As a player sees the page: the Sandbox's own toolbar is not there.
  await page.addStyleTag({
    content: '.sandbox-toolbar { display: none !important }',
  });
  const ask = async (choice: Partial<Choice>) => {
    state.choice = null;
    state.ask = { ...PLAIN, round: JSON.stringify(choice), ...choice };
    await refetch(page);
    await expect(tonight(page)).toContainText(state.ask.label);
    await page.evaluate(() => window.scrollTo(0, 0));
  };
  return { state, ask };
}

/** The main button, in full above the bar with the page at its top. */
async function expectButtonInView(page: Page) {
  const button = page.locator('.night-choice-actions .primary');
  const box = await boxOf(button);
  const bar = await boxOf(
    page.getByRole('tablist', { name: 'Game navigation' }),
  );
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await expectNoSidewaysScroll(page);
}

const button = (page: Page, name: string) =>
  tonight(page).getByRole('button', { name, exact: true });
const change = (page: Page) => button(page, 'Change choice').click();

test('one, two and up to three players are chosen, sent and changed', async ({
  page,
}) => {
  const { state, ask } = await hold(page);
  await ask({ label: 'Choose a player to kill tonight.' });
  await expectButtonInView(page);
  await expect(button(page, 'Choose a player')).toBeDisabled();
  let tiles = choiceTiles(page, 'Choose a player');
  await expect(playerTile(tiles, 'Player 3')).toBeDisabled();
  await expect(playerTile(tiles, 'Player 3')).toContainText(
    'You can’t choose yourself.',
  );
  await playerTile(tiles, 'Player 4').click();
  await expectButtonInView(page);
  await button(page, 'Confirm Player 4').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');
  await change(page);
  await playerTile(tiles, 'Player 5').click();
  await button(page, 'Confirm Player 5').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');
  expect(state.sent).toHaveLength(2);
  expect(state.sent[0].target).not.toBe(state.sent[1].target);

  await ask({ count: 2, label: 'Compare two players.' });
  await expect(button(page, 'Choose 2 players')).toBeDisabled();
  tiles = choiceTiles(page, 'Choose 2 players');
  await playerTile(tiles, 'Player 1').click();
  await expect(button(page, 'Choose one more player')).toBeDisabled();
  await playerTile(tiles, 'Player 2').click();
  await expectButtonInView(page);
  await button(page, 'Confirm Player 1 and Player 2').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');

  await ask({ count: 3, min: 1, label: 'Choose up to three players.' });
  tiles = choiceTiles(page, 'Choose 3 players');
  await playerTile(tiles, 'Player 1').click();
  await expect(button(page, 'Confirm Player 1')).toBeEnabled();
  await playerTile(tiles, 'Player 2').click();
  await playerTile(tiles, 'Player 5').click();
  await button(page, 'Confirm 3 players').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');
  expect(state.sent.at(-1)?.target).toBeTruthy();
  expect(state.sent.at(-1)?.target3).toBeTruthy();
});

test('a curse, a yes or no, a neighbor to fear and “Not tonight” travel with the choice', async ({
  page,
}) => {
  const { state, ask } = await hold(page);
  const tiles = choiceTiles(page, 'Choose a player');
  await ask({
    label: 'Give a player a curse.',
    pick: {
      label: 'Choose a curse',
      options: [
        { value: 'drunk', label: 'Drunk' },
        { value: 'sinful', label: 'Sinful' },
      ],
    },
  });
  await playerTile(tiles, 'Player 4').click();
  await expect(button(page, 'Choose a curse')).toBeDisabled();
  await tonight(page)
    .getByRole('radiogroup', { name: 'Choose a curse' })
    .getByRole('radio', { name: 'Sinful' })
    .click();
  await expectButtonInView(page);
  await button(page, 'Confirm Player 4, Sinful').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');
  expect(state.sent.at(-1)).toMatchObject({ pick: 'sinful' });

  await ask({ label: 'Choose a player to visit.', flag: 'Hide this visit' });
  await playerTile(tiles, 'Player 4').click();
  await tonight(page)
    .getByRole('checkbox', { name: 'Hide this visit' })
    .click();
  await button(page, 'Confirm Player 4').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');
  expect(state.sent.at(-1)).toMatchObject({ flag: true });

  await ask({ label: 'Choose a player to haunt.', fear: true });
  await playerTile(tiles, 'Player 4').click();
  await expect(button(page, 'Choose a player to fear')).toBeDisabled();
  await playerTile(choiceTiles(page, 'A neighbor to fear'), 'Player 5').click();
  await button(page, 'Confirm Player 4').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');
  expect(state.sent.at(-1)?.fearTarget).toBeTruthy();

  await ask({ label: 'You may choose a player.', optional: true });
  await expectButtonInView(page);
  await button(page, 'Not tonight').click();
  await expect(tonight(page)).toContainText('You passed');
  expect(state.sent.at(-1)).toMatchObject({ pass: true });
});

test('a guess of a player and a role, and a written question', async ({
  page,
}) => {
  const { state, ask } = await hold(page);
  await ask({
    count: 0,
    guesses: 'free',
    guessLimit: 2,
    label: 'Guess who a player is.',
  });
  await expect(button(page, 'Complete your guess')).toBeDisabled();
  await tonight(page)
    .getByRole('button', { name: /Choose a player/ })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Player 4/ })
    .click();
  await tonight(page)
    .getByRole('button', { name: /Choose a role/ })
    .click();
  const roles = page.getByRole('dialog');
  await roles.getByRole('searchbox').fill('judge');
  await roles.getByRole('button', { name: 'Judge', exact: true }).click();
  await expect(roles).toHaveCount(0);
  await expectButtonInView(page);
  await button(page, 'Confirm').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');
  expect(state.sent.at(-1)?.guesses).toMatchObject([{ role: 'judge' }]);

  await ask({ count: 0, text: true, label: 'Ask the Storyteller a question.' });
  await expect(button(page, 'Write your question')).toBeDisabled();
  await tonight(page).getByLabel('Your question').fill('Is Player 4 good?');
  await expectButtonInView(page);
  await button(page, 'Confirm').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');
  expect(state.sent.at(-1)).toMatchObject({ text: 'Is Player 4 good?' });
});

test('a choice cut off by a lost connection goes once it is back, a failed one can be sent again, and a late one says so', async ({
  page,
}) => {
  const { state, ask } = await hold(page);
  await ask({ label: 'Choose a player to kill tonight.' });
  const tiles = choiceTiles(page, 'Choose a player');
  await playerTile(tiles, 'Player 4').click();
  state.refuse = 'drop';
  await button(page, 'Confirm Player 4').click();
  await expect(tonight(page).locator('output')).toHaveText('Sending…');
  await expect(playerTile(tiles, 'Player 4')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(state.sent).toHaveLength(0);
  state.refuse = '';
  await expect(tonight(page)).toContainText('Sent to the Storyteller');
  expect(state.sent).toHaveLength(1);

  await ask({ label: 'Choose a player to watch.' });
  state.refuse = 'Unable to send. Try again.';
  await playerTile(tiles, 'Player 5').click();
  await button(page, 'Confirm Player 5').click();
  await expect(tonight(page).getByRole('alert')).toHaveText(state.refuse);
  state.refuse = '';
  await button(page, 'Send again').click();
  await expect(tonight(page)).toContainText('Sent to the Storyteller');

  // Too late: the server's words, and no sent card.
  await ask({ label: 'Choose a player to protect.' });
  state.refuse = 'The night choice timer has ended.';
  await playerTile(tiles, 'Player 5').click();
  await button(page, 'Confirm Player 5').click();
  await expect(tonight(page).getByRole('alert')).toHaveText(
    'The night choice timer has ended.',
  );
  await expect(tonight(page)).not.toContainText('Sent to the Storyteller');
});

test('after a reload the fuse stands where the server’s time says', async ({
  page,
}) => {
  await controlTime(page);
  const { state, ask } = await hold(page);
  const share = () =>
    page.evaluate(() => {
      const tube = document
        .querySelector('.fuse-tube')!
        .getBoundingClientRect();
      const spark = document
        .querySelector('.fuse-spark')!
        .getBoundingClientRect();
      return ((spark.right - tube.left) / tube.width) * 60;
    });
  const left = (seconds: number) =>
    page.evaluate((s) => Date.now() + s * 1000, seconds);
  await ask({ deadline: await left(45) });
  await expect(page.locator('.fuse')).toBeVisible();
  expect(Math.abs((await share()) - 45)).toBeLessThanOrEqual(1);
  // The same deadline, 20 seconds nearer once the page is back.
  state.ask = { ...state.ask!, deadline: await left(25) };
  await page.reload();
  await viewAs(page, 'Player 3');
  await expect(page.locator('.fuse')).toBeVisible();
  expect(Math.abs((await share()) - 25)).toBeLessThanOrEqual(1);
});
