import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, nightChoiceTask, tasks } from '../lib/game/engine.ts';
import { splitGame } from '../lib/game/parts.ts';
import { savedGameValue } from '../lib/game/saved-state.ts';
import {
  automaticIssue,
  commitProposal,
  DIRECTOR_VERSION,
  directorTurn,
  enableAutomatic,
  obligation,
  propose,
  withdrawConsent,
  type DirectorState,
  type Proposal,
} from '../lib/game/storyteller/director.ts';
import {
  lanternsFixture,
  organizedLanterns,
  seatId,
} from '../lib/game/storyteller/fixture.ts';
import { POLICY_VERSION } from '../lib/game/storyteller/score.ts';
import { bookFor } from '../lib/game/storyteller/threads.ts';
import type { Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { FakeTable, SEED } from './director-table.ts';

const host = { id: 'host', host: true };
const seat = (n: number) => ({ id: seatId(n), host: false });
const WINDOW = 60_001;
const DETECTIVE = 'detective:' + seatId(5);
// What a seat has been told since the deal.
const DEALT = lanternsFixture().messages.length;
const lastTo = (g: Game, n: number) =>
  g.messages
    .slice(DEALT)
    .filter((m) => m.to === seatId(n))
    .map((m) => m.text);

function investigate(table: FakeTable, a: number, b: number, now = 10) {
  return table.act(
    seat(5),
    {
      action: 'nightChoice',
      task: DETECTIVE,
      round: nightChoiceTask(table.game, seatId(5))!.round,
      target: seatId(a),
      target2: seatId(b),
    },
    now,
  );
}
// The first night up to the Detective, whose choice is in.
async function firstNight() {
  const table = FakeTable.automatic();
  await investigate(table, 2, 4);
  await table.alarm(WINDOW);
  return table;
}
const proposalAt = (table: FakeTable, now = WINDOW) =>
  propose(table.game, table.director!, table.meta.version, now) as Proposal;

void test('only the dealt eight-seat Lanterns game can be handed to the server', () => {
  const g = organizedLanterns();
  assert.equal(automaticIssue(g), '');
  // Rated or not is nothing to the server.
  assert.equal(automaticIssue({ ...g, ranked: true }), '');
  // The same deal at a table a person runs is never the server's.
  assert.equal(automaticIssue(lanternsFixture()), 'table-kind');
  const edits: [string, (x: Game) => void][] = [
    ['table-kind', (x) => delete x.automatic],
    ['table-kind', (x) => (x.sandbox = true)],
    ['script', (x) => (x.script = 'horrorsPlus')],
    ['phase', (x) => x.done.push('deaths')],
    ['phase', (x) => (x.night = 2)],
    ['seats', (x) => (x.players[3].departed = true)],
    ['roles', (x) => (x.players[0].role = 'doctor')],
    ['curses', (x) => (x.players[0].curse = 'drunk')],
    ['sinful-villager', (x) => (x.redHerring = '')],
    ['masks', (x) => x.bluffs.pop()],
  ];
  for (const [issue, edit] of edits) {
    const x = structuredClone(g);
    edit(x);
    assert.equal(automaticIssue(x), issue);
    assert.throws(() => enableAutomatic(x, SEED));
    assert.equal(x.director, undefined);
  }
  assert.ok(g.history.length > 0);
  const d = enableAutomatic(g, SEED);
  assert.deepEqual(g.director, { policy: POLICY_VERSION, round: d.round });
  assert.deepEqual(g.history, []);
  assert.equal(d.budget, 0);
  assert.equal(d.version, DIRECTOR_VERSION);
});

void test('in automatic play no client holds the Storyteller’s tools or an override', async () => {
  const table = await firstNight();
  const g = () => structuredClone(table.game);
  const refused = /runs itself/;
  for (const action of [
    'night',
    'nightSkip',
    'nightDefer',
    'dawn',
    'resolveDeath',
    'finishDay',
    'advance',
    'pause',
    'extend',
    'edit',
    'undo',
    'rewind',
    'end',
    'overridePhase',
    'setPlayerStatus',
    'execute',
    'configureRite',
    'riteForce',
    'chat',
  ])
    assert.throws(
      () => execute(g(), host, { action }, WINDOW),
      refused,
      action,
    );
  // A seat cannot claim to be the server, or the Storyteller, by saying so.
  for (const actor of [
    { ...seat(2), director: true },
    { ...seat(2), automatic: true, role: 'director' },
  ])
    for (const action of ['night', 'dawn', 'resolveDeath', 'director'])
      assert.throws(() => execute(g(), actor, { action }, WINDOW));
  // An override is refused whoever sends it, even set to false.
  for (const override of [true, false, 'yes'])
    assert.throws(
      () =>
        execute(
          g(),
          seat(5),
          {
            action: 'nightChoice',
            task: DETECTIVE,
            round: nightChoiceTask(table.game, seatId(5))?.round,
            target: seatId(2),
            target2: seatId(4),
            override,
          },
          20,
        ),
      refused,
    );
  // A table people run is untouched by any of this.
  const human = lanternsFixture();
  execute(human, host, { action: 'night', task: 'minioninfo' }, WINDOW);
  assert.equal(directorTurn(human, undefined, 1, WINDOW), null);
});

void test('the server waits out the choice window, then takes one legal step at a time', async () => {
  const table = FakeTable.automatic();
  assert.equal(await table.alarm(5), false);
  assert.equal(table.wake(5), WINDOW);
  await investigate(table, 2, 4);
  // Every choice is in, and the window still runs its full length.
  assert.equal(table.game.nightChoiceDeadline, WINDOW);
  assert.equal(await table.alarm(WINDOW - 1), false);
  assert.deepEqual(obligation(table.game, WINDOW - 1), {
    kind: 'wait',
    until: WINDOW,
  });
  assert.equal(await table.alarm(WINDOW), true);
  assert.deepEqual(
    table.director!.receipts.map((r) => r.key.split('/').slice(1).join('/')),
    [
      'n1/minioninfo',
      'n1/demoninfo',
      'n1/succubus:s7',
      'n1/hoflibrarian:s1',
      'n1/teacher:s3',
      'n1/carpenter:s6',
      'n1/detective:s5',
    ],
  );
  assert.ok(tasks(table.game).every((t) => t.done));
  assert.equal(lastTo(table.game, 1).length, 1);
  assert.match(lastTo(table.game, 1)[0], /^One of Seat \d and Seat \d is the /);
  assert.match(lastTo(table.game, 3).at(-1)!, /^One of your neighbors/);
  // The Amnesiac Carpenter gets the bare number; the Detective the answer.
  assert.equal(lastTo(table.game, 6).at(-1), '1.');
  assert.equal(lastTo(table.game, 5).at(-1), 'Seat 2 and Seat 4: Yes.');
  // Revisions: one per step, each receipt naming the one it was written as.
  assert.deepEqual(
    table.director!.receipts.map((r) => r.revision),
    [3, 4, 5, 6, 7, 8, 9],
  );
  assert.equal(table.meta.version, 9);
  // Dawn waits one more ordinary window, so the first night's private
  // introductions stay up as long as any other.
  assert.equal(table.wake(WINDOW), WINDOW + 60_000);
  assert.equal(table.game.phase, 'night');
});

void test('a missing choice stops the queue; nothing stands in for the player', async () => {
  const table = FakeTable.automatic();
  await table.alarm(WINDOW + 5_000);
  assert.equal(tasks(table.game).find((t) => !t.done)?.key, 'minioninfo');
  assert.equal(table.game.director?.pause?.reason, 'choice');
  assert.equal(table.director!.receipts.length, 0);
  assert.equal(table.game.nightChoices?.[DETECTIVE], undefined);
  assert.equal(lastTo(table.game, 5).length, 0);
});

void test('a duplicate alarm and a client retry give one effect and one receipt', async () => {
  const table = FakeTable.automatic();
  await investigate(table, 2, 4);
  // Two alarms for the same instant and a retried client action, queued
  // together.
  await Promise.all([
    table.alarm(WINDOW),
    table.alarm(WINDOW),
    investigate(table, 2, 4, WINDOW).catch(() => 'refused'),
    table.alarm(WINDOW),
  ]);
  const keys = table.director!.receipts.map((r) => r.key);
  assert.equal(keys.length, 7);
  assert.equal(new Set(keys).size, 7);
  assert.equal(new Set(table.director!.receipts.map((r) => r.id)).size, 7);
  for (const n of [1, 3, 5, 6])
    assert.equal(lastTo(table.game, n).length, 1, 'seat ' + n);
  assert.equal(table.commits.filter((a) => a === 'director').length, 7);
});

void test('a proposal is refused once anything it was worked out from has changed', async () => {
  const table = FakeTable.automatic();
  await investigate(table, 2, 4);
  // Stop before the Detective's task: six steps in.
  const g = structuredClone(table.game);
  let d = table.director!;
  let revision = table.meta.version;
  for (let i = 0; i < 6; i++) {
    const turn = directorTurn(g, d, revision, WINDOW)!;
    Object.assign(g, turn.game);
    d = turn.director;
    revision++;
  }
  const p = propose(g, d, revision, WINDOW) as Proposal;
  assert.equal(p.step.kind, 'night-task');
  assert.equal(p.choice, g.nightChoices![DETECTIVE].id);
  const refusal = (
    game: Game,
    state: DirectorState,
    rev = revision,
    proposal = p,
  ) => {
    const out = commitProposal(game, state, proposal, rev, WINDOW);
    return 'refused' in out ? out.refused : 'applied';
  };
  const changed = (edit: (x: Game) => void) => {
    const x = structuredClone(g);
    edit(x);
    return x;
  };
  assert.equal(refusal(g, d, revision + 1), 'stale-revision');
  assert.equal(refusal(g, { ...d, epoch: d.epoch + 1 }), 'stale-epoch');
  assert.equal(refusal(g, withdrawConsent(d)), 'stale-consent');
  assert.equal(
    refusal(
      changed((x) => (x.phase = 'discovery')),
      d,
    ),
    'stale-phase',
  );
  assert.equal(
    refusal(
      changed((x) => x.night++),
      d,
    ),
    'stale-phase',
  );
  // The player changed their mind: the choice has a new id.
  assert.equal(
    refusal(
      changed((x) => (x.nightChoices![DETECTIVE].id = 'another-choice')),
      d,
    ),
    'stale-choice',
  );
  // The task it answers is no longer the one the queue is on.
  assert.equal(
    refusal(
      changed((x) => x.done.push(DETECTIVE)),
      d,
    ),
    'stale-task',
  );
  assert.equal(
    refusal(
      changed((x) => (x.director!.round = 'another-round')),
      d,
    ),
    'stale-round',
  );
  assert.equal(
    refusal(
      changed((x) => delete x.director),
      d,
    ),
    'not-automatic',
  );
  assert.equal(refusal(g, d, revision, { ...p, cost: 1 }), 'over-budget');
  // Applied once; the same proposal again is a duplicate, whatever else
  // matches.
  const done = commitProposal(g, d, p, revision, WINDOW);
  assert.ok(!('refused' in done));
  assert.equal(refusal(g, done.director), 'duplicate');
  assert.equal(
    refusal(done.game, done.director, revision + 1),
    'stale-revision',
  );
  assert.equal(
    refusal(done.game, done.director, revision + 1, {
      ...p,
      revision: revision + 1,
    }),
    'duplicate',
  );
  // A refused proposal changes nothing.
  const before = structuredClone(g);
  refusal(g, d, revision + 1);
  assert.deepEqual(g, before);
});

void test('after eviction or a lost reply an accepted decision does not run again', async () => {
  const table = FakeTable.automatic();
  await investigate(table, 2, 4);
  await table.alarm(WINDOW);
  const receipts = structuredClone(table.director!.receipts);
  const messages = table.game.messages.length;
  // The object is evicted, wakes from its own storage and the alarm and
  // the client both come again.
  const woken = table.evicted();
  assert.deepEqual(woken.director, table.director);
  assert.deepEqual(woken.game.director, table.game.director);
  assert.equal(await woken.alarm(WINDOW), false);
  assert.equal(await woken.alarm(WINDOW + 59_999), false);
  assert.deepEqual(woken.director!.receipts, receipts);
  assert.equal(woken.game.messages.length, messages);
  // Evicted while it waits for a choice: it picks up where it stopped, and
  // the reply still runs each task once.
  const half = FakeTable.automatic();
  await half.alarm(WINDOW);
  const next = half.evicted();
  assert.equal(next.director!.budget, 0);
  assert.equal(next.director!.policy, POLICY_VERSION);
  assert.deepEqual(next.game.director, half.game.director);
  assert.deepEqual(
    obligation(next.game, WINDOW),
    obligation(half.game, WINDOW),
  );
  await investigate(next, 2, 4, WINDOW + 1);
  await next.alarm(WINDOW + 2);
  assert.equal(next.director!.receipts.length, 7);
});

void test('a game reloaded from outside keeps no decision of the revisions it lost', async () => {
  const table = FakeTable.automatic();
  await investigate(table, 2, 4);
  const saved = structuredClone(table.game);
  const kept = table.meta.version;
  const stale = proposalAt(table);
  await table.alarm(WINDOW);
  assert.equal(table.director!.receipts.length, 7);
  const delivered = table.director!.facts.map((f) => f.id);
  assert.ok(delivered.length > 0);
  // The saved copy refused the table's writes: the game goes back to the
  // revision it holds.
  table.reload(saved, kept);
  assert.deepEqual(table.director!.receipts, []);
  // The players were told, so each delivery stays recorded, marked
  // corrected: it is evidence for nothing and opens no thread.
  assert.deepEqual(
    table.director!.facts.map((f) => f.id),
    delivered,
  );
  assert.ok(table.director!.facts.every((f) => f.corrected === kept + 1));
  assert.deepEqual(bookFor(table.game, table.director!.facts).threads, []);
  // The proposal worked out before the reload cannot be applied to it.
  const out = commitProposal(
    table.game,
    table.director!,
    { ...stale, revision: table.meta.version },
    table.meta.version,
    WINDOW,
  );
  assert.deepEqual(out, { refused: 'stale-epoch' });
  // The next turn stops for the organizer instead of carrying on.
  await table.alarm(WINDOW);
  assert.equal(table.game.director!.pause?.reason, 'integrity');
  assert.equal(table.game.director!.pause?.code, 'state-replaced');
  assert.equal(table.game.messages.length, saved.messages.length);
  assert.equal(await table.alarm(WINDOW + 1), false);
  // An administrator's revision that is no longer automatic keeps nothing.
  const other = FakeTable.automatic();
  const human = structuredClone(other.game);
  delete human.director;
  other.reload(human);
  assert.equal(other.director, undefined);
});

void test('old saves are run by people; new saves restore the pinned policy and budget; unknown versions seal the game', async () => {
  // A save from before automatic play has no mark.
  const old = savedGameValue(structuredClone(lanternsFixture()), false);
  assert.equal(old.director, undefined);
  assert.equal(directorTurn(old, undefined, 1, WINDOW), null);
  execute(old, host, { action: 'night', task: 'minioninfo' }, WINDOW);
  assert.deepEqual(old.done, ['minioninfo']);
  // A new save keeps the mark and nothing else under it.
  const table = FakeTable.automatic();
  const round = table.game.director!.round;
  const saved = savedGameValue(
    {
      ...structuredClone(table.game),
      director: { ...table.game.director!, seed: SEED, receipts: [1] },
    } as unknown as Game,
    false,
  );
  assert.deepEqual(saved.director, { policy: POLICY_VERSION, round });
  // The state beside the game is the table object's alone, and comes back.
  assert.deepEqual(table.evicted().director, table.director);
  const sealed = (
    game: Game,
    state: DirectorState | undefined,
    code: string,
  ) => {
    const turn = directorTurn(game, state, 2, WINDOW)!;
    assert.deepEqual(
      [turn.game.director!.pause!.reason, turn.game.director!.pause!.code],
      ['sealed', code],
    );
    assert.equal(turn.game.messages.length, game.messages.length);
    assert.deepEqual(turn.game.done, game.done);
    // Sealed stays sealed, and never becomes a table people run.
    assert.equal(directorTurn(turn.game, turn.director, 3, WINDOW), null);
    assert.throws(() => execute(turn.game, host, { action: 'dawn' }, WINDOW));
  };
  const d = table.director!;
  sealed(table.game, undefined, 'state-missing');
  sealed(table.game, { ...d, version: 99 }, 'unsupported-version');
  sealed(table.game, { ...d, policy: 'clue-utility-0' }, 'unsupported-version');
  sealed(table.game, { ...d, round: 'other' }, 'state-mismatch');
  const future = structuredClone(table.game);
  future.director!.policy = 'clue-utility-9';
  sealed(future, d, 'unsupported-version');
  // A mark that lost its fields still seals the game.
  const damaged = savedGameValue(
    { ...structuredClone(table.game), director: {} } as unknown as Game,
    false,
  );
  assert.deepEqual(damaged.director, { policy: '', round: '' });
  sealed(damaged, d, 'unsupported-version');
});

void test('nothing of a decision reaches a view, the game’s history or the saved copy', async () => {
  const table = FakeTable.automatic();
  await investigate(table, 2, 4);
  await table.alarm(WINDOW);
  const d = table.director!;
  const secrets = [
    SEED,
    d.round,
    ...d.receipts.map((r) => r.id),
    'opens-comparison',
    'clears-a-villager',
    'no-prior-evidence',
    'recipient-can-act',
    POLICY_VERSION,
    '"receipts"',
    '"facts"',
  ];
  const clean = (text: string, where: string) => {
    for (const secret of secrets)
      assert.ok(!text.includes(secret), `${where} holds ${secret}`);
  };
  // Every seat's view and the organizer's, as sockets and replies send it.
  for (const actor of [host, ...table.game.players.map((p) => seat(p.seat))])
    clean(JSON.stringify(view(table.game, actor, 9, WINDOW)), actor.id);
  // What the game keeps of its own history: decisions, log, messages.
  const { director: mark, ...rest } = table.game;
  clean(JSON.stringify(rest), 'the game');
  assert.deepEqual(Object.keys(mark!).sort(), ['policy', 'round']);
  assert.deepEqual(table.game.history, []);
  // The saved copy holds the mark and none of the server's state.
  const parts = splitGame(table.game);
  const copy = parts.core + [...parts.parts.values()].join('');
  for (const secret of [SEED, ...d.receipts.map((r) => r.id), '"receipts"'])
    assert.ok(!copy.includes(secret));
  // A receipt holds six plain fields and nothing about the options.
  for (const r of d.receipts) {
    assert.deepEqual(Object.keys(r).sort(), [
      'budget',
      'effect',
      'id',
      'key',
      'policy',
      'revision',
    ]);
    assert.doesNotMatch(
      JSON.stringify(r),
      /watchman|jester|s\d\+s\d|comparison|score|reason|Yes|No\b/,
    );
    assert.match(r.id, /^[0-9a-f]{16}$/);
  }
  // A step the engine refuses stops the game with a fixed word, not an
  // error text.
  const broken = structuredClone(table.game);
  broken.done = broken.done.filter((k) => k !== DETECTIVE);
  broken.nightChoices![DETECTIVE].target = 'nobody';
  const turn = directorTurn(broken, d, 9, WINDOW + 1)!;
  assert.deepEqual(
    [turn.game.director!.pause!.reason, turn.game.director!.pause!.code],
    ['integrity', 'step-refused'],
  );
  assert.deepEqual(Object.keys(turn.game.director!.pause!).sort(), [
    'at',
    'code',
    'id',
    'reason',
  ]);
});

void test('a receipt outlives withdrawn consent and says nothing of what was observed', async () => {
  const table = FakeTable.automatic();
  await investigate(table, 2, 4);
  await table.alarm(WINDOW);
  const before = structuredClone(table.director!);
  const clue = lastTo(table.game, 1)[0];
  // Something a player made public had been noted against a fact.
  table.meta.director = withdrawConsent({
    ...before,
    facts: before.facts.map((f) => ({ ...f, shared: true })),
  });
  table.parts.save(table.game, table.meta);
  const woken = table.evicted();
  assert.deepEqual(woken.director!.receipts, before.receipts);
  assert.equal(woken.director!.consent, before.consent + 1);
  assert.ok(woken.director!.facts.every((f) => !('shared' in f)));
  assert.equal(lastTo(woken.game, 1)[0], clue);
  // Delivered again, the decision still runs once and its receipt is the
  // same one.
  assert.equal(await woken.alarm(WINDOW), false);
  assert.deepEqual(woken.director!.receipts, before.receipts);
});
