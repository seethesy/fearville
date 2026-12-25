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

/** The picker at a 12-seat lobby whose saves are answered by `answer`. */
async function open(
  answer: () => Response | Promise<Response>,
  {
    roleSet,
    online = true,
  }: { roleSet?: GameView['roleSet']; online?: boolean } = {},
) {
  const game = { ...inject('tables').lobby, roleSet: roleSet ?? null };
  const send = vi.fn<TableActionFetch>(async () => answer());
  const refresh = vi.fn(async () => {});
  await render(
    <TableOnline.Provider value={online}>
      <TableActions.Provider value={send}>
        <RolePicker game={game} refresh={refresh} />
      </TableActions.Provider>
    </TableOnline.Provider>,
  );
  return { game, send, refresh };
}

const pill = (name: string) => page.getByRole('button', { name, exact: true });
const save = page.getByRole('button', { name: /^(Save role set|Saving…)$/ });
const count = (text: string) => page.getByText(text, { exact: true });

test('taps choose and drop roles and curses, and the counts follow', async () => {
  await open(() => Response.json({}));
  await expect.element(count('0 / 12 selected')).toBeVisible();
  await expect.element(save).toBeDisabled();

  await pill('Doctor').click();
  await pill('Monster').click();
  await pill('Drunk').click();
  await expect.element(pill('Doctor')).toHaveAttribute('aria-pressed', 'true');
  await expect.element(count('2 / 12 selected')).toBeVisible();
  await expect
    .element(page.getByRole('heading', { name: /^Villagers · 1 \/ / }))
    .toBeVisible();
  await expect
    .element(page.getByRole('heading', { name: /^Curses to place · 1/ }))
    .toBeVisible();

  await pill('Doctor').click();
  await expect.element(pill('Doctor')).toHaveAttribute('aria-pressed', 'false');
  await expect.element(count('1 / 12 selected')).toBeVisible();
});

test('Save sends the role set with the table’s version and waits for the answer', async () => {
  const answer = Promise.withResolvers<Response>();
  const { game, send, refresh } = await open(() => answer.promise, {
    roleSet: { preset: null, roles: ['doctor', 'monster'], curses: ['drunk'] },
  });
  await expect.element(count('2 / 12 selected')).toBeVisible();
  await save.click();
  await expect.element(save).toHaveTextContent('Saving…');
  await expect.element(save).toBeDisabled();
  await expect.element(pill('Judge')).toBeDisabled();
  expect(send).toHaveBeenCalledOnce();
  const [url, request] = send.mock.calls[0];
  expect(url).toBe('/api/game');
  expect(JSON.parse(request?.body as string)).toEqual({
    action: 'setRoleSet',
    roles: ['doctor', 'monster'],
    curses: ['drunk'],
    version: game.version,
  });
  expect(refresh).not.toHaveBeenCalled();

  answer.resolve(Response.json({}));
  await expect.element(save).toHaveTextContent('Save role set');
  expect(refresh).toHaveBeenCalledOnce();
});

test('a refused save shows the server’s reason and keeps the choice', async () => {
  const { refresh } = await open(
    () => Response.json({ error: 'The game has started.' }, { status: 409 }),
    { roleSet: { preset: null, roles: ['doctor'], curses: [] } },
  );
  await save.click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('The game has started.');
  await expect.element(count('1 / 12 selected')).toBeVisible();
  await expect.element(save).toBeEnabled();
  expect(refresh).not.toHaveBeenCalled();
});

test('nothing can be changed or saved while the table is out of reach', async () => {
  await open(() => Response.json({}), {
    roleSet: { preset: null, roles: ['doctor'], curses: [] },
    online: false,
  });
  await expect.element(pill('Doctor')).toBeDisabled();
  await expect.element(save).toBeDisabled();
});
