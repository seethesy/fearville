import test from 'node:test';
import assert from 'node:assert/strict';
import type { Curse, Game } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { enqueueDeath } from '../lib/game/hms.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  clock,
  deaths,
  finishNight,
  game,
  host,
  later,
  toNight,
} from './celestials.ts';

// The Aurora: once they are executed, everyone hears how many Evil players
// said yes in the vote that put them there.

// Seat 1 Aurora, 2 Halo, 3 Insomniac, 4 Stargazer, 5 a Traveler (dealt a
// Villager), 6 Quasar, 7 Comet, 8 Astrophage, 9 Dying Star, 10 the Horror.
const TOWN = [
  'aurora',
  'halo',
  'insomniac',
  'stargazer',
  'astronaut',
  'quasar',
  'comet',
  'astrophage',
  'dyingstar',
  'grimreaper',
];
type Curses = Record<number, Curse>;
const seat = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const page = (g: Game, n: number) => view(g, seat(g, n), 1, clock);
const table = (g: Game) => view(g, host, 1, clock);
const line = (n: number, who = 'P1') =>
  `The Aurora lights up the sky: ${n} Evil player${n === 1 ? '' : 's'} voted for ${who}.`;

/** The first day, in the time for nominations. Curses go by seat index. */
function day(curses: Curses = {}, roles = TOWN) {
  const g = game(roles, curses);
  finishNight(g);
  P(g, 5).role = P(g, 5).shown = 'executioner';
  return g;
}
/** Seat `target` is nominated and these seats say yes; the rest say no, apart
 * from those who abstain. */
function vote(g: Game, yes: number[], target = 1, abstain: number[] = []) {
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'nomination', reason: 'testing' },
    later(),
  );
  const by = g.players.find(
    (p) => p.alive && p.id !== P(g, target).id && !g.nominators.includes(p.id),
  )!;
  execute(
    g,
    host,
    { action: 'nominate', by: by.id, target: P(g, target).id },
    later(),
  );
  if (g.phase === 'defense') execute(g, host, { action: 'advance' }, later());
  for (const p of g.players)
    if (p.id !== P(g, target).id && (p.alive || p.ghost))
      execute(
        g,
        host,
        {
          action: 'vote',
          player: p.id,
          yes: abstain.includes(p.seat) ? null : yes.includes(p.seat),
        },
        later(),
      );
  if (g.phase === 'voting') execute(g, host, { action: 'advance' }, later());
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
}
const put = (g: Game, picks = {}, target = 1) =>
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, target).id,
      resolve: true,
      override: true,
      reason: 'testing',
      ...picks,
    },
    later(),
  );
/** What everyone reads: the same on every page and in the public log. */
function told(g: Game) {
  const pages = [table(g), ...g.players.map((p) => page(g, p.seat))];
  const news = new Set(pages.map((v) => v.executionNews));
  assert.equal(news.size, 1);
  const [text] = news;
  const logged = g.log.filter(
    (l) => l.public && l.text.startsWith('The Aurora'),
  );
  if (text) assert.equal(logged.at(-1)?.text, text);
  return { text, logged: logged.length };
}
const form = (g: Game, n = 1) =>
  table(g).ruling!.executions.find((e) => e.player === P(g, n).id)!;

void test('a Haunt, the Horror and a Sinful Villager count; a Traveler and two Good don’t', () => {
  const g = day({ 3: 'sinful' });
  vote(g, [2, 3, 4, 5, 8, 10]);
  assert.match(form(g).notes.join(' '), /was the Aurora and that 3 of those/);
  put(g);
  assert.equal(P(g, 1).alive, false);
  assert.deepEqual(told(g), { text: line(3), logged: 1 });
});
void test('a dead Evil player’s last vote counts; a no and an abstention don’t', () => {
  const g = day();
  P(g, 8).alive = P(g, 8).publicAlive = false;
  vote(g, [2, 3, 4, 6, 7, 8], 1, [9]);
  assert.equal(P(g, 8).ghost, false);
  put(g);
  assert.equal(told(g).text, line(1));
});
void test('without a vote the number is 0', () => {
  const g = day();
  toNight(g);
  finishNight(g);
  vote(g, [2, 3, 4, 6, 7, 8, 9, 10], 2);
  put(g);
  assert.equal(told(g).text, line(0));
});
void test('an execution they live through announces nothing', () => {
  const saves: Record<string, (g: Game) => void> = {
    Celestial: (g) => (P(g, 2).role = P(g, 2).shown = 'celestial'),
    'an extra life': (g) => (P(g, 1).extraLife = 1),
  };
  for (const [why, save] of Object.entries(saves)) {
    const g = day();
    save(g);
    vote(g, [2, 3, 4, 6, 7, 8]);
    assert.doesNotMatch(form(g).notes.join(' '), /Aurora/);
    put(g);
    assert.equal(P(g, 1).alive, true, why);
    assert.deepEqual(told(g), { text: '', logged: 0 }, why);
  }
});
void test('any other death announces nothing', () => {
  const g = day();
  for (const cause of ['reaped', 'Supernova', 'testing']) {
    const other = structuredClone(g);
    enqueueDeath(other, P(other, 1).id, cause, { ready: true });
    deaths(other);
    assert.equal(P(other, 1).alive, false, cause);
    assert.deepEqual(told(other), { text: '', logged: 0 }, cause);
  }
});

const impaired: [string, (g: Game) => void][] = [
  ['Drunk', (g) => (P(g, 1).curse = 'drunk')],
  ['feared', (g) => (P(g, 1).poisoned = true)],
];
for (const [name, impair] of impaired)
  void test(`a ${name} Aurora’s number is the Storyteller’s, and nobody else can tell`, () => {
    const g = day();
    impair(g);
    vote(g, [2, 3, 4, 6, 8, 10]);
    const [field] = form(g).fields;
    assert.deepEqual(
      field.options!.map((o) => o.value),
      ['0', '1', '2', '3', '4', '5', '6'],
    );
    assert.equal(field.value, '');
    assert.match(form(g).notes.join(' '), /The true one is 2\./);
    for (const auroraVotes of [undefined, '', '7', '-1', 'two'])
      assert.throws(
        () => put(structuredClone(g), { auroraVotes }),
        /Choose how many Evil players/,
      );
    put(g, { auroraVotes: '5' });
    assert.deepEqual(told(g), { text: line(5), logged: 1 });
    for (const p of g.players) {
      const seen = JSON.stringify(page(g, p.seat));
      assert.doesNotMatch(seen, /impaired|Storyteller’s number/);
    }
    // A vote nobody said yes to leaves nothing to pick.
    const none = day();
    impair(none);
    vote(none, []);
    assert.deepEqual(form(none).fields, []);
    put(none);
    assert.equal(told(none).text, line(0));
  });

void test('it is told at every execution, and lasts until the next dawn', () => {
  const g = day();
  vote(g, [2, 3, 4, 6, 7, 10]);
  put(g);
  assert.equal(told(g).text, line(1));
  toNight(g);
  assert.equal(told(g).text, line(1));
  finishNight(g);
  assert.equal(told(g).text, '');
  P(g, 1).alive = P(g, 1).publicAlive = true;
  vote(g, [2, 3, 4, 8, 9, 10]);
  put(g);
  assert.deepEqual(told(g), { text: line(3), logged: 2 });
});
void test('undoing the execution takes the announcement back', () => {
  const g = day();
  vote(g, [2, 3, 4, 6, 7, 10]);
  put(g);
  execute(g, host, { action: 'undo' }, later());
  assert.equal(P(g, 1).alive, true);
  assert.equal(told(g).text, '');
  // The log is a history: it keeps both lines, the correction last.
  assert.match(
    g.log.findLast((l) => l.public)!.text,
    /corrected an earlier decision/,
  );
});
void test('nothing shows that an Aurora is in play before the execution', () => {
  const g = day();
  vote(g, [2, 3, 4, 6, 7, 10]);
  for (const p of g.players.slice(1)) {
    const { character, ...seen } = page(g, p.seat);
    assert.ok(character);
    assert.doesNotMatch(JSON.stringify(seen), /aurora/i, `seat ${p.seat}`);
  }
});
