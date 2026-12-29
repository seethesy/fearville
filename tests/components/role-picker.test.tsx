import { expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { RolePicker } from '@/components/role-picker';
import {
  TableActions,
  TableOnline,
  type TableActionFetch,
} from '@/hooks/use-table-actions';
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
  }: { roleSet?: RoleSet; online?: boolean; script?: GameView['script'] } = {},
) {
  const { lobby } = inject('tables');
  const table = {
    ...lobby,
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
      table.roleSet = { preset: null, roles: set.roles, curses: set.curses };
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
  await tile('Drunk').click();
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

test('four tiles stand across the smallest phone with every name inside its tile', async () => {
  await page.viewport(320, 600);
  await open(() => Response.json({}));
  const villagers = page.getByRole('group', { name: 'Villagers' }).element();
  const tiles = [...villagers.querySelectorAll('.role-button')];
  const tops = tiles.map((el) => Math.round(el.getBoundingClientRect().top));
  expect(tops.filter((top) => top === tops[0])).toHaveLength(4);
  const all = [...document.querySelectorAll<HTMLElement>('.role-button-name')];
  expect(all.length).toBeGreaterThan(20);
  for (const name of all) {
    expect(name.scrollWidth, name.textContent ?? '').toBeLessThanOrEqual(
      name.clientWidth,
    );
    expect(parseFloat(getComputedStyle(name).fontSize)).toBeGreaterThanOrEqual(
      13,
    );
  }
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
