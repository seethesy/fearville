import '../../app/styles/role-art.css';
import '../../app/styles/parts.css';
import { useState } from 'react';
import { expect, inject, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { TableMessages } from '@/components/table-messages';
import { TableActions } from '@/hooks/use-table-actions';
import type { GameView } from '@/lib/game/view';

const tables = () => inject('tables').messages;

/** What the page asked the table to mark as read, since `open`. */
let marked: Record<string, unknown>[] = [];

/** One conversation as this viewer sees it, open on a phone. */
async function open(game: GameView, recipient = 'host', width = 390) {
  await page.viewport(width, 844);
  localStorage.clear();
  marked = [];
  const act = async (_: unknown, init?: RequestInit) => {
    const command = JSON.parse(init!.body as string);
    if (command.action === 'readMessages') marked.push(command);
    return Response.json({});
  };
  function Table() {
    const [to, setTo] = useState(recipient);
    return (
      <TableActions value={act}>
        <TableMessages
          game={game}
          recipient={to}
          onRecipient={setTo}
          online
          refresh={async () => {}}
          active
          compact
        />
      </TableActions>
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
    .toHaveTextContent('Choosing a player with a nighttime ability');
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

test('a full table’s visits read as one short line for each visitor, on the smallest phone', async () => {
  const { seat, other } = inject('tables').celestials.quasar;
  await open(seat, 'host', 320);
  const card = scrap('Visited nobody');
  const lines = card.getByRole('list').first().getByRole('listitem');
  await expect.element(lines.first()).toHaveTextContent(/^Evangeline 2/);
  expect(lines.elements()).toHaveLength(12);
  await expect.element(card).toHaveTextContent('Bartholomew 18');
  // Nothing is cut off, and every name and line stays inside the scrap.
  const paper = card.element().getBoundingClientRect();
  for (const line of lines.elements()) {
    expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
    const box = line.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(paper.left);
    expect(box.right).toBeLessThanOrEqual(paper.right);
  }
  expect(
    parseFloat(getComputedStyle(lines.first().element()).fontSize),
  ).toBeGreaterThanOrEqual(14);
  // Nobody else at the table has it.
  expect(JSON.stringify(other)).not.toContain('Visited nobody');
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

/** The row that says "Read", if any. */
const readRow = () =>
  [...feed().element().querySelectorAll('.note-row')].filter((row) =>
    row.querySelector('.note-read'),
  );

test('the other person’s picture stands under the last message they have read, and moves', async () => {
  const { ana: game, teller } = tables();
  // The Storyteller has read "Thank you!", and not the one after it.
  const { unmount } = await open(game, 'host', 320);
  await expect.element(scrap('Thank you!')).toBeVisible();
  const [row, ...more] = readRow();
  expect(more).toEqual([]);
  expect(row.textContent).toContain('Thank you!');
  const mark = row.querySelector('.note-read')!;
  expect(mark.textContent).toBe('Read');
  expect(
    mark.querySelector('[data-avatar-of]')!.getAttribute('data-avatar-of'),
  ).toBe('host');
  const box = mark.getBoundingClientRect();
  const message = row.querySelector('.note-scrap')!.getBoundingClientRect();
  expect(box.top).toBeGreaterThanOrEqual(message.bottom);
  expect(Math.abs(box.right - message.right)).toBeLessThan(1);
  await unmount();

  const again = await open({
    ...game,
    messageReads: { [game.me]: { host: game.messages.at(-1)!.at + 1e7 } },
  });
  await expect.element(scrap('I’m locking')).toBeVisible();
  expect(readRow().map((r) => r.textContent)).toEqual([
    expect.stringContaining('I’m locking'),
  ]);
  await again.unmount();

  // The Storyteller sees Ana's picture under their own message.
  await open(teller, game.me);
  await expect.element(scrap('Yes, you can')).toBeVisible();
  const [theirs] = readRow();
  expect(theirs.textContent).toContain('Yes, you can');
  expect(
    theirs.querySelector(`.note-read [data-avatar-of="${game.me}"]`),
  ).not.toBeNull();
});

test('announcements, the AI Storyteller and an admin looking on show no read mark', async () => {
  const { ana: game } = tables();
  const all = await open(game, 'all');
  await expect.element(scrap('Nobody died.')).toBeVisible();
  expect(readRow()).toEqual([]);
  await all.unmount();
  for (const change of [
    { storyteller: 'ai', hostName: 'AI Storyteller' },
    { observer: true },
  ]) {
    const { unmount } = await open({
      ...game,
      messageReads: {},
      ...change,
    } as unknown as GameView);
    await expect.element(scrap('Thank you!')).toBeVisible();
    await settled();
    expect(readRow()).toEqual([]);
    expect(marked).toEqual([]);
    await unmount();
  }
});

/** Long enough for the page to have told the table, if it were going to. */
const settled = () => new Promise((done) => setTimeout(done, 150));

test('an open conversation tells the table how far it was read, once', async () => {
  const { ana, teller } = tables();
  const { unmount } = await open({ ...ana, messageReads: {} });
  const newest = ana.messages.findLast(
    (m) => m.from === 'host' && m.to === ana.me,
  )!;
  await expect
    .poll(() => marked)
    .toEqual([{ action: 'readMessages', message: newest.id }]);
  await settled();
  expect(marked).toHaveLength(1);
  await unmount();

  // The table already holds this one.
  const known = await open(ana);
  await settled();
  expect(marked).toEqual([]);
  await known.unmount();

  // Announcements are not one person's to read, and neither is the list.
  for (const to of ['all', '']) {
    const other = await open({ ...ana, messageReads: {} }, to);
    await settled();
    expect(marked).toEqual([]);
    await other.unmount();
  }

  await open({ ...teller, messageReads: {} }, ana.me);
  await expect
    .poll(() => marked)
    .toEqual([
      {
        action: 'readMessages',
        message: ana.messages.findLast((m) => m.from === ana.me)!.id,
        player: ana.me,
      },
    ]);
});

test('a message that arrives while the app is in the background is read on the way back', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  try {
    await open({ ...tables().ana, messageReads: {} });
    await expect.element(scrap('Yes, you can')).toBeVisible();
    await settled();
    expect(marked).toEqual([]);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await expect.poll(() => marked.length).toBe(1);
  } finally {
    hidden.mockRestore();
  }
});
