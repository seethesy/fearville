import '../../app/styles/role-art.css';
import '../../app/styles/parts.css';
import { useState } from 'react';
import { expect, inject, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { TableMessages } from '@/components/table-messages';
import type { GameView } from '@/lib/game/view';

const tables = () => inject('tables').messages;

/** One conversation as this viewer sees it, open on a phone. */
async function open(game: GameView, recipient = 'host', width = 390) {
  await page.viewport(width, 844);
  localStorage.removeItem('fearville-messages');
  function Table() {
    const [to, setTo] = useState(recipient);
    return (
      <TableMessages
        game={game}
        recipient={to}
        onRecipient={setTo}
        online
        refresh={async () => {}}
        active
        compact
      />
    );
  }
  return render(<Table />);
}

const feed = () => page.getByRole('log');
/** The scrap of paper that says this. */
const scrap = (text: string | RegExp) =>
  feed().getByRole('article').filter({ hasText: text });

test('your role shows its name, side and ability, and a key word opens its definition', async () => {
  await open(tables().ana);
  const card = scrap('Your role');
  await expect.element(card).toHaveTextContent('Detective');
  await expect.element(card).toHaveTextContent('Villager · Good');
  await expect.element(card).toHaveTextContent('investigate them');
  await card.getByRole('button', { name: 'visit' }).click();
  await expect
    .element(page.getByRole('dialog', { name: 'Visit' }))
    .toHaveTextContent('chooses another player');
});

test('a night result shows its players, the answer in large type and two hints', async () => {
  await open(tables().ana);
  const card = scrap('Night 1');
  const named = card.getByRole('listitem');
  await expect.element(named.nth(0)).toHaveTextContent('Bo');
  await expect.element(named.nth(1)).toHaveTextContent('Maximilian');
  const answer = card.getByText('Yes', { exact: true });
  await expect.element(answer).toBeVisible();
  expect(
    parseFloat(getComputedStyle(answer.element()).fontSize),
  ).toBeGreaterThan(24);
  await expect.element(card).toHaveTextContent('One of them is a Horror.');
  // By keyboard: a hint opens its definition, and Escape goes back to it.
  const fear = card.getByRole('button', { name: 'Fear' });
  (fear.element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  const definition = page.getByRole('dialog', { name: 'Fear' });
  await expect.element(definition).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.element(definition).not.toBeInTheDocument();
  await expect.element(fear).toHaveFocus();
});

test('the Horror’s introduction shows Haunts as players and masks as roles that open', async () => {
  await open(tables().monster);
  const card = scrap('Your team');
  await expect.element(card).toHaveTextContent('Your Haunts');
  await expect
    .element(card.getByRole('button', { name: 'Horror masks' }))
    .toBeVisible();
  await card.getByRole('button', { name: 'Librarian' }).click();
  await expect
    .element(page.getByRole('dialog', { name: 'Librarian' }))
    .toHaveTextContent('learn that one of two players');
});

test('a person’s message stays plain, and one saved without a card shows its text', async () => {
  const { unmount } = await open(tables().ana);
  await expect
    .element(scrap('Yes, you can.').getByRole('strong'))
    .not.toBeInTheDocument();
  await unmount();
  await open(tables().bo);
  const old = scrap('Your ward is Ana. You visit them.');
  await expect.element(old).toHaveTextContent('Character information');
  await expect.element(old.getByRole('listitem')).not.toBeInTheDocument();
});

test('cards stay inside a 320 px phone, and their buttons are easy to tap', async () => {
  for (const game of [tables().ana, tables().monster]) {
    const { unmount } = await open(game, 'host', 320);
    const log = feed().element();
    expect(log.scrollWidth).toBeLessThanOrEqual(log.clientWidth);
    for (const chip of log.querySelectorAll(
      'button.note-chip, .note-hints button',
    ))
      expect(chip.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await unmount();
  }
});
