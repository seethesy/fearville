// The Oracle: the bank of questions and every answer, what each night's three
// keep to, the Storyteller's approval, and what the Oracle is told.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Curse, Game } from '../lib/game/types.ts';
import { execute, setupChecks, tasks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import {
  blanksOf,
  ORACLE_BANK,
  questionKey,
  questionText,
  type OracleQuestion,
} from '../lib/game/oracle.ts';
import { trueAnswer } from '../lib/game/hms/oracle-bank.ts';
import {
  oracles,
  oracleSheet,
  tonightsQuestions,
} from '../lib/game/hms/oracle.ts';
import { oracleApprovals } from '../lib/staging/oracle-questions.ts';
import { approveQuestions } from './end-day.ts';
import {
  after,
  choose,
  clock,
  finishNight,
  game,
  host,
  lastMessage,
  later,
  P,
  resolve,
  toNight,
  upTo,
} from './celestials.ts';

const TABLE = [
  'oracle',
  'halo',
  'astronaut',
  'astrophage',
  'quasar',
  'comet',
  'insomniac',
  'grimreaper',
];
type LastNight = NonNullable<NonNullable<Game['hms']>['lastNight']>;
const names = (g: Game) => (id: string) =>
  g.players.find((p) => p.id === id)!.name;
const say = (g: Game, q: OracleQuestion) => questionText(q, names(g));
const from = (q: OracleQuestion) => ORACLE_BANK[q.id].from;
const task = (g: Game) => tasks(g).find((t) => !t.done)!;
const inPlay = (g: Game, role: string) =>
  g.players.some((p) => p.role === role);

/** The table waiting in its last day step, `night` nights in. */
function dusk(night: number, g = game(TABLE)) {
  finishNight(g);
  while (g.night < night) {
    toNight(g);
    finishNight(g);
  }
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  return g;
}
const nightfall = (g: Game) =>
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );

// ------------------------------------------------------------------ answers

/** Each question with a game where it is true and one where it isn't. */
const ANSWERS: Record<
  string,
  { q: Partial<OracleQuestion>; yes: (g: Game) => void; no: (g: Game) => void }
> = (() => {
  // Seat 8 is the Horror, seat 4 the Haunt; the Oracle sits in seat 1.
  const swap = (g: Game, a: number, b: number) => {
    const [x, y] = [P(g, a), P(g, b)];
    [x.role, y.role] = [y.role, x.role];
  };
  const last = (g: Game) => {
    const night: LastNight = { feared: [], visits: [], dead: [] };
    g.hms!.lastNight = night;
    return night;
  };
  const visited = (g: Game, a: number, b: number) => {
    last(g).visits = [{ from: P(g, a).id, to: P(g, b).id, role: 'miasma' }];
  };
  const ballot = (g: Game, seat: number) => {
    g.ballots = [
      { target: P(g, 2).id, votes: { [P(g, seat).id]: true } },
    ] as unknown as Game['ballots'];
  };
  const none = () => {};
  return {
    inGame: {
      q: { role: 'quasar' },
      yes: none,
      no: (g) => (P(g, 5).role = 'eclipse'),
    },
    feared: {
      q: { count: '2' },
      yes: (g) => (last(g).feared = [P(g, 2).id, P(g, 3).id]),
      no: (g) => (last(g).feared = [P(g, 2).id]),
    },
    curse: {
      q: { curse: 'vengeful' },
      yes: (g) => (P(g, 2).curse = 'vengeful'),
      no: (g) => (P(g, 2).curse = 'drunk'),
    },
    traveler: {
      q: { role: 'juror' },
      yes: (g) => (P(g, 2).role = 'juror'),
      no: none,
    },
    // The Horror sits beside the Oracle, unless seat 7 has the role.
    neighborEvil: { q: {}, yes: none, no: (g) => swap(g, 7, 8) },
    evilPair: { q: {}, yes: (g) => swap(g, 4, 7), no: none },
    horrorVote: {
      q: {},
      yes: (g) => ballot(g, 8),
      no: (g) => ballot(g, 4),
    },
    cursed: {
      q: { player: '2' },
      yes: (g) => (P(g, 2).curse = 'drunk'),
      no: (g) => (P(g, 3).curse = 'drunk'),
    },
    lastExecuted: {
      q: {},
      yes: (g) => (g.hms!.executed = [P(g, 4).id, P(g, 2).id]),
      no: (g) => (g.hms!.executed = [P(g, 2).id, P(g, 4).id]),
    },
    hauntDied: {
      q: {},
      yes: (g) => (P(g, 4).alive = false),
      no: (g) => (P(g, 8).alive = false),
    },
    evilVisitor: {
      q: {},
      yes: (g) => visited(g, 4, 2),
      no: (g) => visited(g, 4, 3),
    },
    evil: { q: { player: '4' }, yes: none, no: (g) => swap(g, 4, 2) },
    isRole: {
      q: { player: '5', role: 'quasar' },
      yes: none,
      no: (g) => swap(g, 5, 6),
    },
    horrorOneOf: {
      q: { player: '2', other: '8' },
      yes: none,
      no: (g) => swap(g, 7, 8),
    },
    sameTeam: {
      q: { player: '2', other: '3' },
      yes: none,
      no: (g) => swap(g, 3, 4),
    },
    visited: {
      q: { player: '5', other: '3' },
      yes: (g) => visited(g, 5, 3),
      no: (g) => visited(g, 3, 5),
    },
    horrorNear: { q: {}, yes: none, no: (g) => swap(g, 8, 5) },
  };
})();

void test('the bank and the answers cover the same questions', () => {
  assert.deepEqual(
    Object.keys(ANSWERS).sort(),
    Object.keys(ORACLE_BANK).sort(),
  );
  assert.equal(Object.keys(ORACLE_BANK).length, 17);
});
for (const [id, { q, yes, no }] of Object.entries(ANSWERS))
  void test(`“${ORACLE_BANK[id].text}” is answered yes and no`, () => {
    for (const [set, answer] of [
      [yes, 'Yes'],
      [no, 'No'],
    ] as const) {
      const g = game(TABLE);
      // A player is written as their seat.
      const asked: OracleQuestion = { id, ...q };
      if (q.player) asked.player = P(g, Number(q.player)).id;
      if (q.other) asked.other = P(g, Number(q.other)).id;
      set(g);
      assert.equal(trueAnswer(g, P(g, 1), asked), answer, say(g, asked));
      assert.doesNotMatch(say(g, asked), /[{}…]/, 'every blank is filled in');
    }
  });

void test('a Sinful Villager is Evil to the Oracle, and the Storyteller decides whether they are the Horror', () => {
  const g = game(TABLE);
  P(g, 2).curse = 'sinful';
  const at = (q: OracleQuestion) => trueAnswer(g, P(g, 1), q);
  const [two, three, four, eight] = [2, 3, 4, 8].map((n) => P(g, n).id);
  assert.equal(at({ id: 'evil', player: two }), 'Yes');
  assert.equal(at({ id: 'sameTeam', player: two, other: four }), 'Yes');
  assert.equal(at({ id: 'sameTeam', player: two, other: three }), 'No');
  // What role they have is what is asked, not how they seem.
  assert.equal(at({ id: 'isRole', player: two, role: 'halo' }), 'Yes');
  assert.equal(at({ id: 'horrorOneOf', player: two, other: three }), null);
  assert.equal(at({ id: 'horrorOneOf', player: two, other: eight }), 'Yes');
  assert.equal(at({ id: 'horrorOneOf', player: three, other: four }), 'No');
});

void test('visits count where they landed, and one nobody may know of doesn’t', () => {
  const g = game(TABLE);
  const visit = (hidden: boolean) =>
    (g.hms!.lastNight = {
      feared: [],
      dead: [],
      visits: [
        { from: P(g, 4).id, to: P(g, 2).id, role: 'astrophage', hidden },
      ] as never,
    });
  const asked = { id: 'visited', player: P(g, 4).id, other: P(g, 2).id };
  visit(false);
  assert.equal(trueAnswer(g, P(g, 1), asked), 'Yes');
  visit(true);
  assert.equal(trueAnswer(g, P(g, 1), asked), 'No');
});

// ------------------------------------------------------------------ the three

void test('night 1: one Evil and two Villager roles, one or two of them in the game', () => {
  for (let i = 0; i < 40; i++) {
    const g = game(TABLE, {}, '', (x) => (x.code = `T${i}`));
    const three = g.hms!.oracle![P(g, 1).id].tonight!.questions;
    const roles = three.map((q) => q.role!);
    assert.equal(three.length, 3);
    assert.ok(three.every((q) => q.id === 'inGame'));
    assert.equal(
      three.filter(
        (q) =>
          oracleSheet(g, P(g, 1)).roles.find((r) => r.id === q.role)!.side ===
          'evil',
      ).length,
      1,
      roles.join(),
    );
    const yes = roles.filter((r) => inPlay(g, r)).length;
    assert.ok(yes === 1 || yes === 2, `${roles.join()}: ${yes} true`);
    assert.ok(!roles.includes('oracle'));
  }
});

void test('ten nights ask thirty different questions, each night’s from the sets it opens', () => {
  const g = game(TABLE);
  const me = P(g, 1).id;
  const seen: string[] = [];
  for (let night = 1; night <= 10; night++) {
    const three = tonightsQuestions(g, P(g, 1));
    assert.equal(three.length, 3, `night ${night}`);
    const newest = (n: number) => three.filter((q) => from(q) === n).length;
    if (night === 2 || night === 3) {
      assert.ok(newest(2) >= 1, `night ${night}: one from the second set`);
      assert.equal(newest(4), 0, `night ${night}: none from the third`);
    }
    if (night >= 4) assert.ok(newest(4) >= 2, `night ${night}: two of three`);
    seen.push(...three.map(questionKey));
    // Asking one or none makes no difference: all three are gone.
    if (night % 2) choose(g, 1, { pick: questionKey(three[1]) });
    finishNight(g);
    if (night === 10) break;
    execute(
      g,
      host,
      { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
      later(),
    );
    // Nobody is named until the Storyteller does.
    for (const q of oracleSheet(g, P(g, 1)).questions)
      assert.ok(!q.player && !q.other, `night ${night + 1}: ${q.id}`);
    approveQuestions(g, later());
    nightfall(g);
  }
  assert.equal(new Set(seen).size, 30);
  assert.deepEqual(g.hms!.oracle![me].asked, seen);
});

void test('a question that has no answer yet is not proposed', () => {
  const g = dusk(1);
  const kinds = () => oracleSheet(g, P(g, 1)).kinds.map((k) => k.id);
  assert.ok(!kinds().includes('lastExecuted'));
  assert.ok(!kinds().includes('horrorVote'));
  assert.ok(!kinds().includes('evil'), 'not before night 4');
  assert.ok(kinds().includes('feared'));
  g.hms!.executed = [P(g, 2).id];
  g.ballots = [{ target: P(g, 2).id, votes: {} }] as never;
  assert.ok(kinds().includes('lastExecuted'));
  assert.ok(kinds().includes('horrorVote'));
});

// ---------------------------------------------------------------- approval

void test('a table saved in a night before the questions existed still asks one', () => {
  const g = game(TABLE);
  delete g.hms!.startPlayers;
  delete g.hms!.oracle;
  g.nightChoices = {};
  const three = tonightsQuestions(g, P(g, 1));
  assert.equal(new Set(three.map(questionKey)).size, 3);
  assert.ok(three.every((q) => q.id === 'inGame'));
  assert.ok(new Set(three.map((q) => inPlay(g, q.role!))).size > 1);
  upTo(g, 'oracle');
  resolve(g, { question: questionKey(three[0]) });
  assert.match(lastMessage(g, 1), /^Is there an? .+ in the game\? (Yes|No)\.$/);
  finishNight(g);
  // The next night's three are approved, as at any table.
  toNight(g);
  assert.equal(g.hms!.oracle![P(g, 1).id].tonight!.night, 2);
});

void test('the first night waits until the Storyteller approves the questions', () => {
  const g = game(TABLE);
  g.phase = 'lobby';
  g.night = 0;
  g.hms = undefined;
  const start = () =>
    execute(
      g,
      host,
      { action: 'start', override: true, reason: 'testing' },
      later(),
    );
  // The lobby says so too, and its Setup step stays open until then.
  const waits = () =>
    setupChecks(g).some(
      (c) => c.step === 'setup' && c.text === 'Approve P1’s three questions.',
    );
  assert.ok(waits());
  assert.throws(start, /P1’s questions for the first night/);
  assert.equal(view(g, host, 1, clock).oracleSheets!.length, 1);
  approveQuestions(g, later());
  assert.equal(view(g, host, 1, clock).oracleSheets![0].approved, true);
  assert.ok(!waits());
  start();
  assert.equal(g.phase, 'night');
  assert.equal(tonightsQuestions(g, P(g, 1)).length, 3);
});

void test('every later night waits too, until every named player is picked', () => {
  const g = dusk(3);
  const finish = () =>
    view(g, host, 1, clock).controls.find((c) => c.action === 'finishDay')!;
  assert.throws(() => nightfall(g), /Approve tonight’s questions for P1/);
  assert.match(finish().reason!, /Approve tonight’s questions for P1/);
  const [command] = oracleApprovals(g);
  const questions = command.questions as OracleQuestion[];
  assert.ok(questions.some((q) => q.player));
  const send = (list: OracleQuestion[]) =>
    execute(g, host, { ...command, questions: list }, later());
  assert.throws(
    () =>
      send(
        questions.map(({ player, ...q }) =>
          player ? { ...q, player: '' } : q,
        ),
      ),
    /Pick every player/,
  );
  assert.throws(() => send(questions.slice(1)), /Choose three questions/);
  assert.throws(
    () => send([questions[0], questions[0], questions[2]]),
    /is there twice/,
  );
  // Anybody else is refused, and learns nothing by it.
  assert.throws(
    () => execute(g, { id: P(g, 1).id, host: false }, command, later()),
    /Storyteller/,
  );
  send(questions);
  assert.equal(finish().reason, '');
  nightfall(g);
  assert.deepEqual(tonightsQuestions(g, P(g, 1)), questions);
});

void test('a day ended early looks the same with an Oracle’s questions waiting and without', () => {
  const pages = (first: string) => {
    const g = game([first, ...TABLE.slice(1)]);
    finishNight(g);
    const said = execute(
      g,
      { id: P(g, 4).id, host: false },
      { action: 'astrophage', confirm: true },
      later(),
    );
    assert.equal(oracles(g).length, first === 'oracle' ? 1 : 0);
    return [
      said,
      ...g.players.slice(1).map((p) => {
        const page = view(g, { id: p.id, host: false }, 1, clock);
        const { phase, night, day, noExecution } = page;
        const heard = [page.messages.at(-1), ...page.log].map((m) => m?.text);
        return { phase, night, day, noExecution, heard };
      }),
    ];
  };
  assert.deepEqual(pages('oracle'), pages('gravedigger'));
});

void test('one that ends the day at once waits as well', () => {
  const g = dusk(1);
  assert.equal(oracles(g).length, 1);
  assert.throws(() => nightfall(g), /Approve/);
  // A dead Oracle has no more questions, unless a Medium may wake them.
  P(g, 1).alive = false;
  assert.equal(oracles(g).length, 0);
  P(g, 2).role = 'medium';
  assert.equal(oracles(g).length, 1);
});

void test('a question shown before can’t be asked again, whoever swaps it in', () => {
  const g = game(TABLE);
  const [old] = tonightsQuestions(g, P(g, 1));
  dusk(1, g);
  const [command] = oracleApprovals(g);
  const questions = command.questions as OracleQuestion[];
  assert.throws(
    () =>
      execute(
        g,
        host,
        { ...command, questions: [...questions.slice(0, 2), old] },
        later(),
      ),
    /have been shown “Is there an? .* in the game\?” before/,
  );
  // Three from the first set leave out the kind this night opens.
  const roles = oracleSheet(g, P(g, 1)).roles.filter(
    (r) => r.side !== 'neutral',
  );
  const asked = g.hms!.oracle![P(g, 1).id].asked;
  const fresh = roles
    .map((r) => ({ id: 'inGame', role: r.id }))
    .filter((q) => !asked.includes(questionKey(q)))
    .slice(0, 3);
  assert.throws(
    () => execute(g, host, { ...command, questions: fresh }, later()),
    /At least one of the three must be a question from night 2/,
  );
});

void test('undoing a night brings back the same three questions', () => {
  const g = dusk(2);
  approveQuestions(g, later());
  const before = oracleSheet(g, P(g, 1)).questions;
  nightfall(g);
  const shown = tonightsQuestions(g, P(g, 1));
  assert.deepEqual(shown, before);
  execute(g, host, { action: 'undo' }, later());
  assert.equal(g.phase, 'dayReview');
  assert.deepEqual(oracleSheet(g, P(g, 1)).questions, before);
  assert.equal(oracleSheet(g, P(g, 1)).approved, true);
  nightfall(g);
  assert.deepEqual(tonightsQuestions(g, P(g, 1)), before);
});

// ------------------------------------------------------------------ the night

void test('the Oracle submits one and gets it back with its answer, and nobody else hears of any', () => {
  const g = game(TABLE);
  const me = { id: P(g, 1).id, host: false };
  const three = tonightsQuestions(g, P(g, 1));
  const card = view(g, me, 1, clock).nightChoice!;
  assert.deepEqual(
    card.pick!.options.map((o) => o.label),
    three.map((q) => say(g, q)),
  );
  assert.equal(card.pick!.open, true);
  assert.throws(() => choose(g, 1, { pass: true }));
  assert.throws(() => choose(g, 1, { pick: 'inGame/oracle' }), /Choose/);
  const [q] = three;
  choose(g, 1, { pick: questionKey(q) });
  finishNight(g);
  const answer = inPlay(g, q.role!) ? 'Yes' : 'No';
  const heard = g.messages.filter((m) => m.text.includes(say(g, q)));
  assert.deepEqual(
    heard.map((m) => [m.to, m.text]),
    [[P(g, 1).id, `${say(g, q)} ${answer}.`]],
  );
  // No visit is recorded, and no other seat's view holds any of them.
  assert.ok(!(g.hms!.visits ?? []).some((v) => v.from === P(g, 1).id));
  const texts = three.map((x) => say(g, x));
  for (const p of g.players.slice(1)) {
    const seen = view(g, { id: p.id, host: false }, 1, clock);
    assert.equal(seen.oracleSheets, undefined, p.name);
    const sent = JSON.stringify(seen);
    for (const text of texts) assert.ok(!sent.includes(text), p.name);
  }
  assert.equal(view(g, me, 1, clock).oracleSheets, undefined);
});

void test('before the night nobody but the Storyteller sees what will be asked', () => {
  const g = dusk(2);
  approveQuestions(g, later());
  const texts = oracleSheet(g, P(g, 1)).questions.map((q) => say(g, q));
  for (const p of g.players) {
    const sent = JSON.stringify(view(g, { id: p.id, host: false }, 1, clock));
    for (const text of texts) assert.ok(!sent.includes(text), p.name);
    assert.ok(!/oracleSheets|approveQuestions/.test(sent), p.name);
  }
});

void test('with no question submitted they learn nothing, and the three are gone', () => {
  const g = game(TABLE);
  const three = tonightsQuestions(g, P(g, 1)).map(questionKey);
  upTo(g, 'oracle');
  resolve(g);
  assert.equal(
    lastMessage(g, 1),
    'You asked no question tonight, so you learn nothing.',
  );
  finishNight(g);
  assert.deepEqual(g.hms!.oracle![P(g, 1).id].asked, three);
});

void test('a feared or Drunk Oracle’s answer is the Storyteller’s to pick', () => {
  for (const curses of [{}, { 0: 'drunk' }] as Record<number, Curse>[]) {
    const g = game(TABLE, curses);
    if (!curses[0]) P(g, 1).poisoned = true;
    const [q] = tonightsQuestions(g, P(g, 1));
    choose(g, 1, { pick: questionKey(q) });
    upTo(g, 'oracle');
    const answer = view(g, host, 1, clock).nightConfirmation!.answer!;
    assert.equal(answer.fails, true);
    assert.equal(answer.suggest, false, 'nothing is suggested');
    const t = task(g);
    const confirm = (extra: Record<string, unknown>) =>
      execute(
        g,
        host,
        {
          action: 'night',
          task: t.key,
          choiceId: g.nightChoices![t.key].id,
          poisonAcknowledged: true,
          ...extra,
        },
        after(g),
      );
    assert.throws(() => confirm({}), /ability fails tonight/);
    assert.throws(() => confirm({ info: 'Perhaps' }), /Choose yes or no/);
    const lie = inPlay(g, q.role!) ? 'No' : 'Yes';
    confirm({ info: lie });
    assert.equal(lastMessage(g, 1), `${say(g, q)} ${lie}.`);
  }
});

void test('an answer a Sinful Villager leaves open waits for the Storyteller', () => {
  const g = game(TABLE);
  P(g, 2).curse = 'sinful';
  const q = { id: 'horrorOneOf', player: P(g, 2).id, other: P(g, 3).id };
  g.hms!.oracle![P(g, 1).id].tonight!.questions[0] = q;
  choose(g, 1, { pick: questionKey(q) });
  upTo(g, 'oracle');
  const { nightConfirmation, controls } = view(g, host, 1, clock);
  assert.equal(nightConfirmation!.answer!.truths[questionKey(q)], undefined);
  assert.ok(
    JSON.stringify([nightConfirmation, controls]).includes(
      'P2 is Sinful: you decide',
    ),
  );
  const t = task(g);
  const confirm = (info: string) =>
    execute(
      g,
      host,
      {
        action: 'night',
        task: t.key,
        choiceId: g.nightChoices![t.key].id,
        info,
      },
      after(g),
    );
  assert.throws(() => confirm(''), /Choose yes or no/);
  confirm('Yes');
  assert.equal(lastMessage(g, 1), 'Is the Horror one of P2 and P3? Yes.');
});

void test('whoever else uses the ability gets three questions of their own', () => {
  // The Gravedigger adopts the dead Oracle's ability.
  const g = game([...TABLE.slice(0, 7), 'gravedigger', 'eclipse', 'miasma']);
  const digger = P(g, 8);
  finishNight(g);
  P(g, 1).alive = P(g, 1).publicAlive = false;
  digger.copy = { role: 'oracle', from: P(g, 1).id };
  digger.used = true;
  toNight(g);
  const [mine, theirs] = [1, 8].map((n) =>
    tonightsQuestions(g, P(g, n)).map(questionKey),
  );
  assert.equal(mine.length, 0, 'the dead Oracle is shown none');
  assert.equal(theirs.length, 3);
  assert.equal(g.hms!.oracle![digger.id].asked.length, 3);
  const [q] = tonightsQuestions(g, digger);
  choose(g, 8, { pick: questionKey(q) });
  finishNight(g);
  assert.ok(
    g.messages.some((m) => m.to === digger.id && m.text.startsWith(say(g, q))),
  );
});

void test('a Medium who wakes a dead Oracle opens the questions approved for them', () => {
  const g = game([...TABLE.slice(0, 7).with(2, 'medium'), 'miasma']);
  finishNight(g);
  toNight(g, 1);
  const waiting = g.hms!.oracle![P(g, 1).id];
  assert.ok(waiting.next, 'kept until they are woken');
  const kept = waiting.asked.length;
  choose(g, 3, { target: P(g, 1).id });
  // They are woken at once.
  const three = tonightsQuestions(g, P(g, 1));
  assert.equal(three.length, 3);
  assert.equal(waiting.asked.length, kept + 3);
  choose(g, 1, { pick: questionKey(three[0]) });
  finishNight(g);
  assert.ok(
    g.messages.some(
      (m) => m.to === P(g, 1).id && m.text.startsWith(say(g, three[0])),
    ),
  );
});

void test('a pair is one question whichever player is named first', () => {
  assert.equal(
    questionKey({ id: 'sameTeam', player: 'a', other: 'b' }),
    questionKey({ id: 'sameTeam', player: 'b', other: 'a' }),
  );
  assert.notEqual(
    questionKey({ id: 'visited', player: 'a', other: 'b' }),
    questionKey({ id: 'visited', player: 'b', other: 'a' }),
  );
  assert.deepEqual(blanksOf('isRole'), ['player', 'role']);
});
