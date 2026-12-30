import { afterEach, beforeEach, expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { TableNightChoice } from '@/components/table-night-choice';
import type { GameView } from '@/lib/game/view';
import '../../app/styles/night.css';

let sent: Record<string, unknown>[] = [];
beforeEach(async () => {
  sent = [];
  await page.viewport(375, 812);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url !== '/api/game') return Response.json({ account: null });
    sent.push(JSON.parse(init!.body as string));
    return Response.json({});
  });
});
afterEach(() => vi.unstubAllGlobals());

const button = (name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const choice = (game: GameView) => (
  <AccountProvider>
    <TableNightChoice
      game={game}
      prompt={game.nightChoice!}
      clock={{ seconds: 40, share: 0.6, urgent: false, total: 60000 }}
      figures
      roleId={game.players.find((p) => p.id === game.me)?.role}
      refresh={async () => {}}
    />
  </AccountProvider>
);

test('a Prophet names three different roles, and none is offered twice', async () => {
  await render(choice(inject('tables').celestials.prophet.seat));
  await expect.element(button('Choose 3 roles')).toBeDisabled();
  await expect.element(button('Not tonight')).toBeEnabled();
  const sheet = page.getByRole('dialog');
  const name = async (row: number, role: string, not: string[]) => {
    await button(`Role ${row}: Choose a role`).click();
    for (const other of not)
      await expect
        .element(sheet.getByRole('button', { name: new RegExp('^' + other) }))
        .not.toBeInTheDocument();
    await sheet.getByRole('button', { name: new RegExp('^' + role) }).click();
  };
  await name(1, 'Halo', ['Prophet', 'Nightmare']);
  await name(2, 'Comet', ['Halo']);
  await expect.element(button('Choose 3 roles')).toBeDisabled();
  await name(3, 'Gravedigger', ['Halo', 'Comet']);
  await button('Confirm').click();
  await expect
    .element(page.getByRole('alertdialog'))
    .toHaveAccessibleName('Name Halo, Comet and Gravedigger?');
  await button('Use it now').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].guesses).toEqual(
    ['halo', 'comet', 'gravedigger'].map((role) => ({ player: '', role })),
  );
});
