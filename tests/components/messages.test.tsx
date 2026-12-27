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

/** Whose picture stands beside the scrap that says this, if any. */
const faceBy = (text: string) =>
  scrap(text)
    .element()
    .parentElement!.querySelector('.note-face [data-avatar-of]')
    ?.getAttribute('data-avatar-of');

test('each side’s picture stands by the last of their messages in a row, and moves to a new one', async () => {
  const game = tables().ana;
  const table = await open(game);
  // Three from the Storyteller, then one, one and two.
  const shown = () =>
    [
      'Your role',
      'Night 1',
      'Can I pick',
      'Yes, you can',
      'Thank you',
      'I’m',
    ].map(faceBy);
  await expect.element(scrap('Night 1')).toBeVisible();
  expect(shown()).toEqual([
    undefined,
    'host',
    game.me,
    'host',
    undefined,
    game.me,
  ]);
  const last = game.messages.findLast((m) => m.from === game.me)!;
  await table.unmount();
  await open({
    ...game,
    messages: [...game.messages, { ...last, id: 'new', text: 'Done.' }],
  });
  await expect.element(scrap('Done.')).toBeVisible();
  expect(faceBy('I’m')).toBeUndefined();
  expect(faceBy('Done.')).toBe(game.me);
});

test('a picture never covers a message, and its lower edge is the message’s', async () => {
  const { ana, monster, teller } = tables();
  for (const [game, to] of [
    [ana, 'host'],
    [monster, 'host'],
    [teller, ana.me],
  ] as const) {
    const { unmount } = await open(game, to, 320);
    const rows = [...feed().element().querySelectorAll('.note-row')];
    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows) {
      const scrapBox = row
        .querySelector('.note-scrap')!
        .getBoundingClientRect();
      const face = row.querySelector('.note-face')?.getBoundingClientRect();
      if (!face) continue;
      expect(face.width).toBe(36);
      expect(Math.abs(face.bottom - scrapBox.bottom)).toBeLessThan(1);
      if (row.hasAttribute('data-mine'))
        expect(face.left).toBeGreaterThanOrEqual(scrapBox.right);
      else expect(face.right).toBeLessThanOrEqual(scrapBox.left);
    }
    await unmount();
  }
});

test('announcements have no pictures', async () => {
  await open(tables().ana, 'all');
  await expect.element(scrap('Nobody died.')).toBeVisible();
  expect(feed().element().querySelector('.note-face')).toBeNull();
});

test('a Storyteller without a picture, and the AI Storyteller, show the standard one', async () => {
  const art = () =>
    scrap('Night 1')
      .element()
      .parentElement!.querySelector('.note-face img')!
      .getAttribute('src');
  const game = tables().ana;
  const { unmount } = await open({ ...game, hostAvatar: '' });
  await expect.element(scrap('Night 1')).toBeVisible();
  const standard = art();
  expect(standard).toMatch(/\.webp$/);
  await unmount();
  await open({
    ...game,
    storyteller: 'ai',
    hostName: 'AI Storyteller',
  } as unknown as GameView);
  await expect.element(scrap('Night 1')).toBeVisible();
  expect(art()).toMatch(/\.webp$/);
});
