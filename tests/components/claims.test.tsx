import '../../app/styles/table-marks.css';
import '../../app/styles/parts.css';
import '../../app/styles/role-art.css';
import '../../app/styles/signpost.css';
import '../../app/styles/night.css';
import '../../app/styles/online.css';
import { useState } from 'react';
import { expect, inject, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  ListeningQuestion,
  ListeningStatus,
} from '@/components/online/listening';
import { SquareChat } from '@/components/online/square-chat';
import { SQUARE_WORDS } from '@/components/online/status';
import { TableActions } from '@/hooks/use-table-actions';
import { claimText } from '@/lib/game/online/claims';
import { INFLUENCE_TERMS, LISTENING_TERMS } from '@/lib/game/online/listening';
import type { TextAck, TextMessage, TextRequest } from '@/lib/game/online/text';
import type { GameView } from '@/lib/game/view';

const views = () => inject('tables').claims;
/** The switches the page loads. */
let off: string[] = [];
/** What was said before the page opened. */
let history: TextMessage[] = [];
vi.stubGlobal('fetch', async (url: string) =>
  Response.json(
    url.startsWith('/api/flags')
      ? { off, maintenance: '', kill: [] }
      : { items: history, before: null, send: true, muted: false },
  ),
);

/** What the page asked the table to do, and how the table answers. */
let sent: Record<string, unknown>[] = [];
let refusal = '';
async function show(children: React.ReactNode, width = 390) {
  sent = [];
  refusal = '';
  await page.viewport(width, 844);
  const run = async (_: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(init!.body as string));
    return refusal
      ? Response.json({ error: refusal }, { status: 400 })
      : Response.json({ ok: true, summary: 'Done.' });
  };
  await render(
    <TableActions value={run as unknown as typeof fetch}>
      <main className="table-shell">
        <div className="panel village-square">{children}</div>
      </main>
    </TableActions>,
  );
}

/** Everything said to the table, in order, and its answer to each. */
let said: TextRequest[] = [];
let answer: (request: TextRequest) => Partial<TextAck> = () => ({});
function Chat({ game }: { game: GameView }) {
  const [transport] = useState(() => ({
    listen: () => () => undefined,
    say: (request: TextRequest): Promise<TextAck> => {
      said.push(request);
      const earlier = said.find(
        (r) => request.claim?.kind === 'retract' && r.id === request.claim.of,
      );
      const words = (claim: NonNullable<TextRequest['claim']>, old = '') =>
        claimText(
          claim,
          game.me,
          (id) => game.players.find((p) => p.id === id)!.name,
          old,
        );
      const message: TextMessage = {
        id: request.id,
        seq: said.length,
        from: game.me,
        at: 1_800_000_000_000 + said.length,
        text: request.claim
          ? words(request.claim, earlier?.claim && words(earlier.claim))
          : request.text,
        ...(request.claim && { claim: request.claim }),
      };
      return Promise.resolve({
        ok: true,
        id: request.id,
        message,
        ...answer(request),
      } as TextAck);
    },
  }));
  return (
    <SquareChat
      game={game}
      channel="square"
      transcript={game.online!.transcript}
      keeps
      words={SQUARE_WORDS}
      connected
      session="one"
      active
      text={transport}
    />
  );
}
async function chat(game = views().dayOff, width = 390) {
  said = [];
  answer = () => ({});
  await show(<Chat game={game} />, width);
}
const button = (name: string | RegExp, exact = true) =>
  page.getByRole('button', { name, exact });
const log = () => page.getByRole('log');

test('a role claim is picked, read in full before it is sent, and marked in the log', async () => {
  await chat();
  await button('Make a claim').click();
  const sheet = page.getByRole('dialog', { name: 'Make a claim' });
  await expect.element(sheet).toHaveTextContent('Nothing chosen yet.');
  const say = button('Say it to everyone');
  await expect.element(say).toBeDisabled();
  await sheet.getByRole('button', { name: 'Doctor', exact: true }).click();
  await expect
    .element(sheet)
    .toHaveTextContent('Everyone will read: “I am the Doctor.”');
  await say.click();
  await expect.element(sheet).not.toBeInTheDocument();
  expect(said.map(({ claim, text }) => [claim, text])).toEqual([
    [{ kind: 'role', role: 'doctor' }, ''],
  ]);
  await expect.element(log()).toHaveTextContent('You · Claim');
  await expect.element(log()).toHaveTextContent('I am the Doctor.');
});

test('a suspicion never offers the speaker, and trust does', async () => {
  await chat();
  await button('Make a claim').click();
  const sheet = page.getByRole('dialog', { name: 'Make a claim' });
  await sheet.getByRole('radio', { name: 'I suspect…' }).click();
  const players = sheet.getByRole('group', { name: 'Which player?' });
  await expect.element(players.getByText('Ana')).toBeVisible();
  expect(players.getByText('You', { exact: true }).elements()).toEqual([]);
  await players.getByRole('button', { name: /^Maximilian/ }).click();
  await expect.element(sheet).toHaveTextContent('Northern Gate is Evil.”');
  // Another kind of claim starts with nothing chosen.
  await sheet.getByRole('radio', { name: 'I trust…' }).click();
  await expect.element(button('Say it to everyone')).toBeDisabled();
  await players.getByRole('button', { name: 'You' }).click();
  await expect.element(sheet).toHaveTextContent('“I am not Evil.”');
  // No team color on anything that can be picked.
  expect(document.querySelectorAll('[data-tone="evil"]')).toHaveLength(0);
});

test('a claim that may not have arrived is said again as the same message', async () => {
  await chat();
  answer = () => ({ ok: false, message: undefined, error: 'Not sent.' });
  await button('Make a claim').click();
  await button('Doctor').click();
  await button('Say it to everyone').click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Not sent.');
  answer = () => ({});
  await button('Say it to everyone').click();
  await expect.element(log()).toHaveTextContent('I am the Doctor.');
  expect(said).toHaveLength(2);
  expect(said[1].id).toBe(said[0].id);
});

test('a claim is taken back after a question, once', async () => {
  await chat();
  await button('Make a claim').click();
  await button('Doctor').click();
  await button('Say it to everyone').click();
  await button('Take back: I am the Doctor.').click();
  const ask = page.getByRole('alertdialog', { name: 'Take back this claim?' });
  await expect.element(ask).toHaveTextContent('Everyone will read');
  await ask.getByRole('button', { name: 'Take it back' }).click();
  await expect.element(ask).not.toBeInTheDocument();
  await expect.element(log()).toHaveTextContent('Taken back');
  await expect
    .element(log())
    .toHaveTextContent('I take back what I said: “I am the Doctor.”');
  expect(said[1].claim).toEqual({ kind: 'retract', of: said[0].id });
  // Neither the claim nor its taking back offers it again.
  expect(button(/^Take back/, false).elements()).toEqual([]);
});

test('taking back an earlier claim leaves the keyboard on a button that is still there', async () => {
  const game = views().dayOff;
  const claim = { kind: 'role' as const, role: 'doctor' };
  history = [
    {
      id: 'earlier',
      seq: 1,
      from: game.me,
      at: 1,
      text: 'I am the Doctor.',
      claim,
    },
  ];
  await chat(game);
  history = [];
  const asks = button('Take back: I am the Doctor.');
  const ask = page.getByRole('alertdialog');
  // Changing one's mind goes back to the button that asked.
  await asks.click();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(asks).toHaveFocus();
  await asks.click();
  await ask.getByRole('button', { name: 'Take it back' }).click();
  await expect.element(ask).not.toBeInTheDocument();
  await expect.element(asks).not.toBeInTheDocument();
  await expect.element(button('Make a claim')).toHaveFocus();
});

test('the question about taking a claim back goes with the day and does not return', async () => {
  const night = structuredClone(views().dayOff);
  delete night.online!.square.claims;
  function Days() {
    const [day, setDay] = useState(true);
    return (
      <>
        <button id="turn" onClick={() => setDay(!day)}>
          Turn
        </button>
        <Chat game={day ? views().dayOff : night} />
      </>
    );
  }
  said = [];
  answer = () => ({});
  await show(<Days />);
  await button('Make a claim').click();
  await button('Doctor').click();
  await button('Say it to everyone').click();
  await button('Take back: I am the Doctor.').click();
  const ask = page.getByRole('alertdialog');
  await expect.element(ask).toBeVisible();
  // The clock turns the day while the question is open.
  const turn = () => document.querySelector<HTMLElement>('#turn')!.click();
  turn();
  await expect.element(ask).not.toBeInTheDocument();
  turn();
  await expect.element(button('Make a claim')).toBeVisible();
  expect(page.getByRole('alertdialog').elements()).toEqual([]);
});

test('without a claim to make there is no button', async () => {
  const game = structuredClone(views().dayOff);
  delete game.online!.square.claims;
  await chat(game);
  await expect.element(button('Send to everyone')).toBeVisible();
  expect(button('Make a claim').elements()).toEqual([]);
});

for (const width of [320, 390])
  test(`the claim sheet and the composer fit ${width}px`, async () => {
    await chat(views().dayOff, width);
    const fits = () =>
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    fits();
    for (const name of ['Make a claim', 'Send to everyone'])
      expect(
        button(name).element().getBoundingClientRect().height,
      ).toBeGreaterThanOrEqual(44);
    await button('Make a claim').click();
    await page.getByRole('radio', { name: 'I suspect…' }).click();
    fits();
    // The words and the button stay in view over the scrolling players.
    const say = button('Say it to everyone').element().getBoundingClientRect();
    expect(say.bottom).toBeLessThanOrEqual(844);
  });

test('a player is told what is read before agreeing, and can take it back', async () => {
  off = [];
  await show(<ListeningQuestion game={views().asked} />);
  const ask = page.getByRole('region', {
    name: 'May the AI Storyteller read public claims?',
  });
  await expect.element(ask).toHaveTextContent('never reads houses, notes');
  await expect.element(ask).toHaveTextContent('It keeps no copy of it');
  // How many agreed, never who.
  await expect.element(ask).toHaveTextContent('2 of 8 players have agreed.');
  await expect.element(ask).not.toHaveTextContent('Ana');
  await button('I agree').click();
  const { transcript } = views().asked.online!;
  await vi.waitFor(() =>
    expect(sent).toEqual([
      {
        action: 'agreeListening',
        agree: true,
        transcript,
        terms: LISTENING_TERMS,
      },
    ]),
  );
  await expect
    .element(ask)
    .toHaveTextContent('nothing it reads changes the game');
  // Only the organizer may stop asking.
  expect(button('Stop asking the players').elements()).toEqual([]);
});

const under = (game: GameView, terms: string): GameView => ({
  ...game,
  online: {
    ...game.online!,
    listening: { ...game.online!.listening!, terms },
  },
});

test('where what is said may weigh in a clue, the notice says so and the answer names it', async () => {
  off = [];
  const ask = page.getByRole('region', {
    name: 'May the AI Storyteller read public claims?',
  });
  await show(
    <ListeningQuestion game={under(views().asked, INFLUENCE_TERMS)} />,
  );
  await expect
    .element(ask)
    .toHaveTextContent('what you say can make a small difference');
  await expect.element(ask).toHaveTextContent('never reads houses, notes');
  await expect
    .element(ask)
    .toHaveTextContent('It keeps no copy of what is said');
  await expect.element(ask).not.toHaveTextContent('nothing it reads changes');
  await button('I agree').click();
  await vi.waitFor(() =>
    expect(sent[0]).toMatchObject({ agree: true, terms: INFLUENCE_TERMS }),
  );
});

test('an answer to a notice the app does not know names the one it showed', async () => {
  // The table then refuses it.
  off = [];
  await show(<ListeningQuestion game={under(views().asked, 'later-1')} />);
  await button('I agree').click();
  await vi.waitFor(() =>
    expect(sent[0]).toMatchObject({ agree: true, terms: LISTENING_TERMS }),
  );
});

test('during a game the line says that what is said may weigh in a clue', async () => {
  await show(<ListeningStatus game={under(views().dayOn, INFLUENCE_TERMS)} />);
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('it can make a small difference to a clue');
  await expect.element(button('Stop it for this game')).toBeVisible();
});

test('the organizer asks, answers for themselves alone, and can stop asking', async () => {
  off = [];
  await show(<ListeningQuestion game={views().organizer} />);
  await button('Ask the players').click();
  await vi.waitFor(() =>
    expect(sent[0]).toMatchObject({
      action: 'automaticListening',
      enabled: true,
    }),
  );
  await show(<ListeningQuestion game={views().organizerAsking} />);
  await button('Take back my agreement').click();
  await vi.waitFor(() =>
    expect(sent[0]).toMatchObject({ action: 'agreeListening', agree: false }),
  );
  await button('Stop asking the players').click();
  await vi.waitFor(() =>
    expect(sent[1]).toMatchObject({
      action: 'automaticListening',
      enabled: false,
    }),
  );
});

test('a refusal says why beside the button', async () => {
  off = [];
  await show(<ListeningQuestion game={views().asked} />);
  refusal = 'This is a closed test for invited accounts.';
  await button('I agree').click();
  await expect.element(page.getByRole('alert')).toHaveTextContent(refusal);
});

test('during a game one line says whether it is on, and one tap stops it', async () => {
  await show(<ListeningStatus game={views().dayOn} />);
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent(
      'The AI Storyteller reads what is said to everyone here. Every player agreed to it.',
    );
  (button('Stop it for this game').element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await vi.waitFor(() =>
    expect(sent).toEqual([{ action: 'agreeListening', agree: false }]),
  );
  await show(<ListeningStatus game={views().dayOff} />);
  await expect
    .element(page.getByText('The AI Storyteller does not read what is said'))
    .toBeVisible();
});

test('with the switch off nobody is asked, and an agreement can still be taken back', async () => {
  off = ['ai.text'];
  window.dispatchEvent(new Event('focus'));
  await show(
    <>
      <ListeningQuestion game={views().asked} />
      <ListeningQuestion game={views().organizer} />
    </>,
  );
  await expect.poll(() => page.getByRole('region').elements().length).toBe(0);
  await show(<ListeningQuestion game={views().organizerAsking} />);
  await expect.element(button('Take back my agreement')).toBeVisible();
  expect(button('Stop asking the players').elements()).toEqual([]);
});
