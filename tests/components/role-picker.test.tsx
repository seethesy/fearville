import '../../app/styles/setup.css';
import { expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PlaceChip } from '@/components/role-assignment-palette';
import { RolePicker } from '@/components/role-picker';
import {
  TableActions,
  TableOnline,
  type TableActionFetch,
} from '@/hooks/use-table-actions';
import { role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';

type RoleSet = NonNullable<GameView['roleSet']>;

/**
 * The picker at a 12-seat lobby whose saves are answered by `answer`. The
 * table keeps a set it accepts and shows it at the next refresh.
 */
async function open(
  answer: () => Response | Promise<Response>,
  {
    roleSet,
    online = true,
    script,
    ownCurses,
  }: {
    roleSet?: RoleSet;
    online?: boolean;
    script?: GameView['script'];
    ownCurses?: number;
  } = {},
) {
  const { lobby } = inject('tables');
  const table = {
    ...lobby,
    ownCurses: ownCurses ?? lobby.ownCurses,
    roleSet: roleSet ?? null,
    script: script ?? lobby.script,
  };
  const { version } = table;
  const sent: Record<string, unknown>[] = [];
  const send = vi.fn<TableActionFetch>(async (_, request) => {
    const set = JSON.parse(request?.body as string) as RoleSet;
    sent.push({ ...set });
    const response = await answer();
    if (response.ok)
      table.roleSet = {
        preset: null,
        roles: set.roles,
        curses: set.curses,
        ...(set.together && { together: true }),
      };
    return response;
  });
  const picker = () => (
    <TableOnline.Provider value={online}>
      <TableActions.Provider value={send}>
        <RolePicker game={{ ...table }} refresh={refresh} />
      </TableActions.Provider>
    </TableOnline.Provider>
  );
  const refresh = async () => {
    table.version += 1;
    await screen.rerender(picker());
  };
  const screen = await render(picker());
  return { version, table, send, sent, refresh };
}

const tile = (name: string) => page.getByRole('button', { name, exact: true });
const heading = (name: RegExp) => page.getByRole('heading', { name });

test('a tap chooses or drops a role or a curse, counts it and saves it', async () => {
  const { version, send, sent } = await open(() => Response.json({}));
  await tile('Doctor').click();
  await expect.element(tile('Doctor')).toHaveAttribute('aria-pressed', 'true');
  await expect.element(heading(/^Villagers · 1 \/ /)).toBeVisible();
  await expect
    .poll(() => sent)
    .toEqual([
      { action: 'setRoleSet', roles: ['doctor'], curses: [], version },
    ]);
  expect(send.mock.calls[0][0]).toBe('/api/game');
});

test('taps while a save is out go together in the next one, and the last choice stays', async () => {
  const first = Promise.withResolvers<Response>();
  const answers = [first.promise];
  const { table, sent, refresh } = await open(
    () => answers.shift() ?? Response.json({}),
  );
  await tile('Doctor').click();
  await tile('Monster').click();
  await tile('Drunk, hidden curse').click();
  await tile('Doctor').click();
  await expect.element(tile('Doctor')).toHaveAttribute('aria-pressed', 'false');
  expect(sent).toHaveLength(1);

  // The table shows the first save: the later taps stay.
  table.roleSet = { preset: null, roles: ['doctor'], curses: [] };
  await refresh();
  await expect.element(tile('Doctor')).toHaveAttribute('aria-pressed', 'false');
  first.resolve(Response.json({}));
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toMatchObject({ roles: ['monster'], curses: ['drunk'] });
  await expect.element(tile('Monster')).toHaveAttribute('aria-pressed', 'true');
});

test('a role the version does not deal leaves the saved set with the next tap', async () => {
  const { sent } = await open(() => Response.json({}), {
    script: 'horrors',
    roleSet: {
      preset: null,
      roles: ['doctor', 'hunter', 'monster'],
      curses: [],
    },
  });
  await expect.element(heading(/^Villagers · 1 \/ /)).toBeVisible();
  await expect.element(tile('Hunter')).not.toBeInTheDocument();
  await tile('Vigilante').click();
  await expect
    .poll(() => sent.at(-1)?.roles)
    .toEqual(['doctor', 'monster', 'vigilante']);
});

test('a refused save puts the tile back and says why', async () => {
  await open(
    () => Response.json({ error: 'The game has started.' }, { status: 409 }),
    { roleSet: { preset: null, roles: ['doctor'], curses: [] } },
  );
  await tile('Judge').click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('The game has started.');
  await expect.element(tile('Judge')).toHaveAttribute('aria-pressed', 'false');
  await expect.element(tile('Doctor')).toHaveAttribute('aria-pressed', 'true');
});

test('chosen and needed stand together for every side, and too many are marked', async () => {
  await open(() => Response.json({}), {
    roleSet: {
      preset: null,
      roles: ['doctor', 'monster', 'ghoul'],
      curses: ['drunk'],
    },
  });
  const counts = page.getByRole('list', { name: 'Chosen and needed' });
  await expect.element(counts).toBeVisible();
  const states = counts
    .getByRole('listitem')
    .elements()
    .map((el) => [
      el.querySelector('span')?.textContent,
      el.getAttribute('data-state'),
    ]);
  expect(states).toEqual([
    ['Villagers', 'short'],
    ['Travelers', 'short'],
    ['Haunts', 'short'],
    ['Horrors', 'over'],
    ['Curses', 'short'],
  ]);
});

test('nothing can be changed while the table is out of reach', async () => {
  await open(() => Response.json({}), {
    roleSet: { preset: null, roles: ['doctor'], curses: [] },
    online: false,
  });
  await expect.element(tile('Doctor')).toBeDisabled();
});

test('the Detective’s minus shows on its card and in Good’s Utility total', async () => {
  await page.viewport(1280, 900);
  await open(() => Response.json({}), {
    roleSet: { preset: null, roles: ['detective'], curses: ['drunk'] },
  });
  await tile('Detective').hover();
  const card = page.getByRole('note', { name: 'Detective card' });
  const row = (name: string) =>
    card.getByRole('listitem').filter({ hasText: name }).element();
  expect(row('Investigation').textContent).toBe('Investigation 5');
  // What the eye reads, and the words a screen reader says instead.
  const minus = row('Utility');
  expect(minus.querySelector('b [aria-hidden]')?.textContent).toBe('−3');
  expect(minus.querySelector('b .sr-only')?.textContent).toBe('minus 3');
  const total = (name: string) =>
    page
      .getByRole('list', { name: 'Good totals' })
      .getByRole('listitem')
      .filter({ hasText: name })
      .element()
      .querySelector('b [aria-hidden]')?.textContent;
  expect(total('Utility')).toBe('−3');
  expect(total('Curses')).toBe('−4');
});

const CURSES = [
  ['drunk', 'Drunk', 'Hidden'],
  ['sinful', 'Sinful', 'Hidden'],
  ['vengeful', 'Vengeful', 'Known'],
  ['fractured', 'Fractured', 'Known'],
  ['amnesiac', 'Amnesiac', 'Known'],
] as const;

/** The Standard Villagers by what they do, weakest first in each. */
const VILLAGERS = [
  'carpenter',
  'hoflibrarian',
  'teacher',
  'mortician',
  'judge',
  'detective',
  'apothecary',
  'watchman',
  'pastor',
  'doctor',
  'vigilante',
];

test('a Celestial asks for two more curses, never Drunk, as it is chosen', async () => {
  const { sent } = await open(() => Response.json({}), {
    script: 'celestialsPlus',
    ownCurses: 0,
  });
  await expect.element(heading(/^Curses · 0 \/ 0$/)).toBeVisible();
  await tile('Celestial').click();
  await expect.element(heading(/^Curses · 0 \/ 2$/)).toBeVisible();
  const drunk = tile('Drunk, hidden curse');
  await expect.element(drunk).toHaveAttribute('aria-disabled', 'true');
  await drunk.click({ force: true });
  await expect
    .element(page.getByRole('note', { name: 'Drunk card' }))
    .toHaveTextContent('The 2 curses a Celestial adds are never Drunk.');
  await tile('Sinful, hidden curse').click();
  await expect.poll(() => sent.at(-1)?.curses).toEqual(['sinful']);
});

test('a curse is chosen twice only when there are too few, and a third tap takes both out', async () => {
  const { sent } = await open(() => Response.json({}), {
    script: 'celestialsPlus',
    ownCurses: 4,
    roleSet: {
      preset: null,
      roles: ['celestial'],
      curses: ['drunk', 'sinful', 'vengeful', 'fractured'],
    },
  });
  await tile('Amnesiac, known curse').click();
  await expect.element(heading(/^Curses · 5 \/ 6$/)).toBeVisible();
  await tile('Vengeful, known curse').click();
  const twice = tile('Vengeful, known curse, chosen 2 times');
  await expect.element(twice).toHaveTextContent('×2');
  await expect.element(heading(/^Curses · 6 \/ 6$/)).toBeVisible();
  await twice.click();
  await expect
    .poll(() => sent.at(-1)?.curses)
    .toEqual(['drunk', 'sinful', 'fractured', 'amnesiac']);
});

test('two roles that are kept apart say why, with an override to play with both', async () => {
  const { sent } = await open(() => Response.json({}), {
    script: 'holyMoonStars',
    roleSet: { preset: null, roles: ['celestial'], curses: [] },
  });
  const apart = page.getByRole('region', { name: 'Roles kept apart' });
  await expect.element(apart).not.toBeInTheDocument();
  // With nothing to say it leaves no gap of its own above the Villagers.
  const box = (selector: string) =>
    document.querySelector(selector)!.getBoundingClientRect();
  expect(box('.kept-apart + .panel').top - box('.role-counts').bottom).toBe(16);
  await tile('Black Hole').click();
  await expect
    .element(apart)
    .toHaveTextContent(
      /The Black Hole and the Celestial are kept apart\. The Celestial brings 2 more curses/,
    );
  const override = page.getByRole('checkbox', { name: 'Override the rules' });
  await expect.element(override).not.toBeChecked();
  await override.click();
  await expect.element(override).toBeChecked();
  await expect.poll(() => sent.at(-1)?.together).toBe(true);
  // It goes with one of the two.
  await tile('Black Hole').click();
  await expect.element(apart).not.toBeInTheDocument();
});

test('the tiles stand by main category, then from the weakest to the strongest', async () => {
  const table = { ...inject('tables').lobby, script: 'horrors' as const };
  await render(<RolePicker game={table} refresh={async () => {}} />);
  const ids = (group: string) =>
    [
      ...page
        .getByRole('group', { name: group })
        .element()
        .querySelectorAll('.role-button'),
    ].map((el) => el.getAttribute('aria-label')!);
  const names = (list: string[]) => list.map((id) => role(id)!.name);
  expect(ids('Villagers')).toEqual(names(VILLAGERS));
  expect(ids('Haunts')).toEqual(names(['banshee', 'basilisk', 'succubus']));
  expect(ids('Horrors')).toEqual(names(['monster', 'wraith']));
});

test('a curse says on its tile and its card whether its player is told', async () => {
  await open(() => Response.json({}));
  for (const [, name, word] of CURSES) {
    const curse = tile(`${name}, ${word.toLowerCase()} curse`);
    await expect.element(curse).toHaveTextContent(`${name} ${word}`);
    // An open or a crossed-out eye in the corner of the curse's drawing.
    expect(
      curse
        .element()
        .querySelectorAll(
          `.role-art > .lucide-${word === 'Hidden' ? 'eye-off' : 'eye'}`,
        ).length,
    ).toBe(1);
    await curse.hover();
    const card = page.getByRole('note', { name: `${name} card` });
    await expect.element(card).toHaveTextContent(word);
    await expect
      .element(card)
      .toHaveTextContent(
        word === 'Hidden'
          ? 'The player is not told about this curse.'
          : 'The player knows they have this curse.',
      );
    await expect.element(card).not.toHaveTextContent('Counts against Good');
    // Its minus stays.
    await expect.element(card).toHaveTextContent(/−\d/);
  }
});

test('a curse still to place carries the same mark, and a role has none', async () => {
  const chip = (kind: 'role' | 'curse', id: string) => (
    <PlaceChip
      key={id}
      item={{ kind, id, from: '' }}
      held={false}
      label={id}
      drag={{} as React.ComponentProps<typeof PlaceChip>['drag']}
      onClick={() => {}}
    />
  );
  await render(
    <>
      {CURSES.map(([id]) => chip('curse', id))}
      {chip('role', 'doctor')}
    </>,
  );
  for (const [id, name, word] of CURSES)
    await expect
      .element(page.getByRole('button', { name: id }))
      .toHaveTextContent(`${name}${word}`);
  await expect
    .element(page.getByRole('button', { name: 'doctor' }))
    .toHaveTextContent(/^Doctor$/);
});
