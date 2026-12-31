import '../../app/styles/role-card.css';
import '../../app/styles/night.css';
import { beforeEach, expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { RoleRevealCard } from '@/components/role-reveal-card';
import { TableNightChoice } from '@/components/table-night-choice';
import { role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';

beforeEach(() => page.viewport(320, 640));

const card = (game: GameView) => (
  <RoleRevealCard
    character={game.character!}
    dead={game.deadRoles}
    script={game.script}
    open
    onClose={vi.fn()}
    finalFocus={() => null}
  />
);
const section = () =>
  document.querySelector<HTMLElement>('.role-reveal-dead')?.parentElement;

test('Loki’s card lists who the dead really were, on the narrowest phone too', async () => {
  const game = inject('tables').celestials.loki.night;
  await render(card(game));
  await expect
    .element(page.getByRole('heading', { name: 'Roles of the dead' }))
    .toBeVisible();
  const rows = [...section()!.querySelectorAll('li')];
  expect(rows.map((r) => r.textContent)).toEqual(
    game.deadRoles!.map((d) => d.name + role(d.role)!.name),
  );
  expect(rows.length).toBeGreaterThan(1);
  for (const row of rows) {
    const box = row.getBoundingClientRect();
    for (const part of row.children) {
      const own = part.getBoundingClientRect();
      expect(own.left).toBeGreaterThanOrEqual(box.left - 0.5);
      expect(own.right).toBeLessThanOrEqual(box.right + 0.5);
    }
  }
});

test('before anybody has died the card says so, and no other character has the list', async () => {
  const { loki, comet } = inject('tables').celestials;
  const screen = await render(card(loki.start));
  await expect.element(page.getByText('Nobody has died.')).toBeVisible();
  await screen.rerender(card(comet.night));
  await expect
    .element(page.getByText('Roles of the dead'))
    .not.toBeInTheDocument();
});

test('on Night 3 every dead player’s tile names the role Loki would take', async () => {
  const game = inject('tables').celestials.loki.night;
  await render(
    <AccountProvider>
      <TableNightChoice
        game={game}
        prompt={game.nightChoice!}
        clock={{ seconds: 40, share: 0.6, urgent: false, total: 60000 }}
        figures
        roleId="loki"
        refresh={async () => {}}
      />
    </AccountProvider>,
  );
  for (const d of game.deadRoles!)
    await expect
      .element(
        page.getByRole('button', { name: new RegExp('^' + d.name) }).first(),
      )
      .toHaveTextContent(role(d.role)!.name);
  await expect
    .element(page.getByRole('button', { name: 'Not tonight', exact: true }))
    .not.toBeInTheDocument();
});
