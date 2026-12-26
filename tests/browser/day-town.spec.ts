// A player's page while the town talks: who the night took, everyone round
// the fire, one player's sheet, and the declaration sheet, whose button is
// the same for every character.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  boxOf,
  closeNightPopups,
  expectNoSidewaysScroll,
  openFixture,
  patchViews,
  skipTutorials,
  viewAs,
} from './support';

const refetch = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
const frame = (page: Page) =>
  page.getByRole('region', { name: 'What you can do now' });
const town = (page: Page) => page.getByRole('list', { name: 'The town' });
const seat = (page: Page, name: RegExp) =>
  town(page).getByRole('button', { name });

type Control = {
  action: string;
  title: string;
  description: string;
  fields: object[];
  danger?: boolean;
};
type View = {
  host?: boolean;
  me: string;
  controls: Control[];
  players: { id: string; name: string; alive: boolean; ghost: boolean }[];
  dawnAnnouncement: unknown;
  ownDeclaration: unknown;
};

const target = (view: View) => ({
  key: 'target',
  label: 'Player',
  type: 'select',
  required: true,
  value: '',
  options: view.players
    .filter((p) => p.alive && p.id !== view.me)
    .map((p) => ({ value: p.id, label: p.name })),
});
const confirm = {
  key: 'confirm',
  label: 'Confirm',
  type: 'checkbox',
  required: true,
};

/** Discovery, seen by Player 3 with the day actions `state.deeds`. */
async function open(page: Page) {
  const state = {
    deeds: (() => []) as (view: View) => Control[],
    patch: (() => {}) as (view: View) => void,
    refuse: '',
    sent: [] as Record<string, unknown>[],
  };
  await patchViews(
    page,
    (raw) => {
      const view = raw as View;
      if (view.host) return;
      view.controls = [
        ...view.controls.filter((c) => c.action === 'chat'),
        ...state.deeds(view),
      ];
      state.patch(view);
    },
    {
      dropDeltas: true,
      answer: (command) => {
        if (state.refuse) return state.refuse;
        state.sent.push(command);
        return '';
      },
    },
  );
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, 'discovery');
  await viewAs(page, 'Player 3');
  await expect(town(page)).toBeVisible();
  return state;
}

test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

for (const [label, viewport] of [
  ['small phone', { width: 320, height: 600 }],
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('the page is the town: last night, everyone in seat order and one player’s sheet', async ({
      page,
    }) => {
      const state = await open(page);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Discovery',
      );
      await expect(page.getByRole('region', { name: 'Last night' })).toHaveText(
        'No one died in the night.',
      );
      const names = await town(page)
        .getByRole('button')
        .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
      expect(names).toEqual(
        names.map((_, i) =>
          i === 2 ? 'Seat 3, Player 3, you' : `Seat ${i + 1}, Player ${i + 1}`,
        ),
      );
      for (const button of await town(page).getByRole('button').all()) {
        const box = await boxOf(button);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
      await expectNoSidewaysScroll(page);

      // Someone died, and the viewer is dead with their last vote spent.
      state.patch = (view) => {
        const [first, , me] = view.players;
        Object.assign(first, { alive: false });
        Object.assign(me, { alive: false, ghost: false });
        view.dawnAnnouncement = {
          id: 'dawn',
          night: 1,
          names: [first.name],
          playerIds: [first.id],
        };
      };
      await refetch(page);
      // The dawn's own card tells it once, with the picture crossed out.
      const dawn = page.getByRole('dialog', { name: 'Dawn · Night 1' });
      await expect(dawn.locator('.crossed-strokes')).toBeVisible();
      await dawn.getByRole('button', { name: 'Continue to the town' }).click();
      await expect(page.getByRole('region', { name: 'Last night' })).toHaveText(
        'Player 1 died in the night.',
      );
      await expect(
        page.getByRole('region', { name: 'You are dead' }),
      ).toContainText('You have used your last vote.');
      await seat(page, /^Seat 1, Player 1, dead$/).click();
      const sheet = page.getByRole('dialog', { name: 'Player 1' });
      await expect(sheet).toContainText('Dead');
      await expect(sheet).toContainText('Your note');
      await sheet.getByRole('button', { name: 'Write a note' }).click();
      await expect(page.getByRole('tab', { name: /^Notes/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });
  });

test.describe('declarations', () => {
  test.use({ viewport: PHONE });

  test('the button and its frame are the same whatever a player can do', async ({
    page,
  }) => {
    const state = await open(page);
    const without = await frame(page).innerHTML();
    await frame(page).getByRole('button').click();
    await expect(page.getByRole('dialog')).toContainText('nothing to declare');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    state.deeds = (view) => [
      {
        action: 'vigilanteDeclare',
        title: 'Declare a kill (Vigilante)',
        description: 'Once per game.',
        fields: [target(view), confirm],
        danger: true,
      },
    ];
    await refetch(page);
    await frame(page).getByRole('button').click();
    await expect(
      page.getByRole('dialog', { name: 'Declare a kill (Vigilante)' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await frame(page).innerHTML()).toBe(without);
  });

  test('a declaration asks first, says why it was refused, and can be sent again', async ({
    page,
  }) => {
    const state = await open(page);
    state.deeds = (view) => [
      {
        action: 'vigilanteDeclare',
        title: 'Declare a kill (Vigilante)',
        description: 'Once per game.',
        fields: [target(view), confirm],
        danger: true,
      },
    ];
    await refetch(page);
    await frame(page).getByRole('button').click();
    const sheet = page.getByRole('dialog');
    await expect(
      sheet.getByRole('button', { name: 'Choose a player' }),
    ).toBeDisabled();
    await sheet.getByRole('button', { name: 'Player 5', exact: true }).click();
    const go = sheet.getByRole('button', {
      name: 'Declare a kill on Player 5',
    });
    await go.click();
    expect(state.sent).toHaveLength(0);
    await expect(
      page.getByRole('dialog', { name: 'Declare a kill on Player 5?' }),
    ).toBeVisible();
    state.refuse = 'A Vigilante declaration is already waiting.';
    await go.click();
    await expect(sheet.getByRole('alert')).toHaveText(state.refuse);
    state.refuse = '';
    state.patch = (view) => {
      view.ownDeclaration = { what: 'kill', target: 'Player 5' };
      view.controls = view.controls.filter((c) => c.action === 'chat');
    };
    await go.click();
    await expect(sheet).toHaveCount(0);
    expect(state.sent.at(-1)).toMatchObject({
      action: 'vigilanteDeclare',
      confirm: true,
    });
    await refetch(page);
    await expect(frame(page)).toContainText(
      'You declared a kill on Player 5 today.',
    );
    await expect(frame(page).getByRole('button')).toHaveCount(0);
  });

  test('every day action of both scripts is in the sheet, and an offer to a Bodyguard is on the page', async ({
    page,
  }) => {
    const state = await open(page);
    const deeds: [string, string, string][] = [
      ['magistrateDeclare', 'Pardon (Magistrate)', 'Declare the pardon'],
      ['hagDeclare', 'Declare a player (Vengeful)', 'Declare Player 5'],
      ['polestar', 'Polestar: shield a player', 'Shield Player 5'],
      ['astrophage', 'End the day early', 'End the day'],
      ['reap', 'Reap your marks', 'Reap your marks'],
      [
        'fateweaverPref',
        'Fateweaver: choose a redirect',
        'Redirect to Player 5',
      ],
    ];
    const targeted = ['hagDeclare', 'polestar', 'fateweaverPref'];
    state.deeds = (view) => [
      ...deeds.map(([action, title]) => ({
        action,
        title,
        description: 'What it does.',
        fields: [
          ...(targeted.includes(action) ? [target(view)] : []),
          ...(['fateweaverPref', 'hagDeclare'].includes(action)
            ? []
            : [confirm]),
        ],
        danger: action !== 'fateweaverPref',
      })),
      {
        action: 'bodyguardDecline',
        title: 'Let Player 5 die',
        description: 'Decline.',
        fields: [],
      },
    ];
    await refetch(page);
    await expect(
      page.getByRole('button', { name: 'Let Player 5 die' }),
    ).toBeVisible();
    await expect(frame(page)).toContainText('You must declare a player.');
    await frame(page).getByRole('button').click();
    const sheet = page.getByRole('dialog');
    for (const [action, title, label] of deeds) {
      await sheet.getByRole('button', { name: title, exact: true }).click();
      if (targeted.includes(action))
        await sheet
          .getByRole('button', { name: 'Player 5', exact: true })
          .click();
      await expect(
        sheet.getByRole('button', { name: label, exact: true }),
      ).toBeEnabled();
      await sheet.getByRole('button', { name: 'Back' }).click();
    }
  });
});
