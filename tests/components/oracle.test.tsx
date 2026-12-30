import '../../app/styles/setup.css';
import '../../app/styles/oracle.css';
import { afterEach, beforeEach, expect, inject, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { TableNightChoice } from '@/components/table-night-choice';
import { questionText } from '@/lib/game/oracle';
import { role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import {
  NightQuestions,
  OracleQuestions,
} from '../../app/table/page/oracle-questions';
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

const views = () => inject('tables').celestials.oracle;
const button = (name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const props = (game: GameView) => ({
  game,
  refresh: async () => {},
  socket: { connected: true } as never,
});
const texts = (game: GameView) =>
  game.oracleSheets![0].questions.map((q) =>
    questionText(q, (id) => game.players.find((p) => p.id === id)!.name),
  );

test('the Storyteller approves the first night’s questions, or swaps a role first', async () => {
  const game = views().lobby;
  await render(
    <OracleQuestions sheet={game.oracleSheets![0]} {...props(game)} />,
  );
  for (const text of texts(game))
    await expect.element(page.getByText(text, { exact: true })).toBeVisible();
  await expect.element(button('Approve the questions')).toBeEnabled();
  // Another role is one tap away in the role list.
  const sheet = game.oracleSheets![0];
  const [first] = sheet.questions;
  const side = sheet.roles.find((r) => r.id === first.role)!;
  const other = sheet.roles.find(
    (r) =>
      r.side === side.side &&
      r.inPlay === side.inPlay &&
      !sheet.questions.some((q) => q.role === r.id),
  )!;
  await page
    .getByRole('button', { name: /^Role:/ })
    .first()
    .click();
  await page
    .getByRole('radio', {
      name: role(other.id)!.name,
      exact: true,
    })
    .click();
  await button('Approve the questions').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    action: 'approveQuestions',
    player: game.players[0].id,
    questions: [
      { id: 'inGame', role: other.id },
      sheet.questions[1],
      sheet.questions[2],
    ],
  });
});

test('approved questions are a short list that can still be changed', async () => {
  const game = views().approved;
  await render(
    <OracleQuestions sheet={game.oracleSheets![0]} {...props(game)} />,
  );
  await expect.element(page.getByRole('listitem').first()).toBeVisible();
  expect(page.getByRole('listitem').elements()).toHaveLength(3);
  await expect.element(button('Approve the questions')).not.toBeInTheDocument();
  await button('Change').click();
  await expect.element(button('Approve the questions')).toBeVisible();
});

test('by day the questions wait until every named player is picked', async () => {
  const game = views().day;
  await render(<NightQuestions {...props(game)} />);
  await expect
    .element(page.getByRole('heading', { name: 'Night 4 questions for P1' }))
    .toBeVisible();
  const approve = button('Approve the questions');
  await expect.element(approve).toBeDisabled();
  await expect.element(page.getByText(/^Pick every player in/)).toBeVisible();
  // Every open blank gets a player: the first not named beside it.
  for (;;) {
    const open = page.getByRole('button', { name: /layer: Choose…$/ });
    if (!open.elements().length) break;
    await open.first().click();
    await page
      .getByRole('radio', { checked: false })
      .nth(open.elements().length)
      .click();
  }
  await expect.element(approve).toBeEnabled();
  await approve.click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].action).toBe('approveQuestions');
});

test('the Oracle picks one of three questions, one to a row', async () => {
  const game = views().night;
  await render(
    <AccountProvider>
      <TableNightChoice
        game={game}
        prompt={game.nightChoice!}
        clock={{ seconds: 40, share: 0.6, urgent: false, total: 60000 }}
        figures
        roleId="oracle"
        refresh={async () => {}}
      />
    </AccountProvider>,
  );
  const rows = page.getByRole('radio');
  expect(rows.elements()).toHaveLength(3);
  const [a, b] = rows.elements().map((el) => el.getBoundingClientRect());
  expect(a.left).toBe(b.left);
  expect(b.top).toBeGreaterThanOrEqual(a.bottom);
  expect(a.width).toBeGreaterThan(280);
  await expect.element(button('Choose a question')).toBeDisabled();
  await rows.nth(1).click();
  await button('Confirm').click();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    action: 'nightChoice',
    pick: game.nightChoice!.pick!.options[1].value,
  });
});
