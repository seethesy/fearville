import test from 'node:test';
import assert from 'node:assert/strict';
import type { Curse, Game } from '../lib/game/types.ts';
import { execute, nightChoiceTask, tasks } from '../lib/game/engine.ts';
import { playNight } from '../lib/game/engine/night-run.ts';
import { nextDeadline } from '../lib/game/engine/lifecycle.ts';
import { VAYU_SECONDS } from '../lib/game/hms/vayu.ts';
import { openLastChoice } from '../lib/game/rules/choices.ts';
import { knownMarks } from '../lib/game/rules/shared.ts';
import { nightAnswer } from '../lib/game/rules/night-answer.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  after,
  choose,
  clock,
  finishNight,
  game,
  host,
  lastMessage,
  later,
  resolve,
  step,
  toNight,
  upTo,
} from './celestials.ts';

// Vayu learns who is visiting them once everybody else has chosen, and may
// send each visitor to another player. The visitor is never told.

// Seat 1 Vayu, 2 Halo, 3 Insomniac, 4 Stargazer, 5 Comet, 6 Phobos,
// 7 Astrophage, 8 Shinigami.
const WIND = [
  'vayu',
  'halo',
  'insomniac',
  'stargazer',
  'comet',
  'phobos',
  'astrophage',
  'grimreaper',
];
const table = (
  roles = WIND,
  curses: Record<number, Curse> = {},
  prepare?: (g: Game) => void,
) => game(roles, curses, 'astronaut', prepare);
const own = (g: Game, seat: number) =>
  view(g, { id: P(g, seat).id, host: false }, 1, clock);
const prompt = (g: Game, seat = 1) => own(g, seat).nightChoice;
/** Everybody's time is over, so Vayu's round opens. */
const open = (g: Game) => openLastChoice(g, after(g));
const visitors = (g: Game) => prompt(g)?.visitors?.map((v) => v.name);
/** Vayu sends these visitors on: seat to seat. */
const send = (g: Game, to: Record<number, number>) =>
  choose(g, 1, {
    sends: Object.entries(to).map(([from, seat]) => ({
      visitor: P(g, Number(from)).id,
      to: P(g, seat).id,
    })),
  });
const says = (g: Game) =>
  view(g, host, 1, clock).controls.find((c) => c.action === 'night')!
    .description!;
/** Every seat but Vayu's that has something to say about tonight. */
const others = (g: Game) => g.players.filter((p) => p.seat !== 1);

void test('once everybody has chosen Vayu learns who is coming, by name alone', () => {
  const g = table();
  assert.equal(prompt(g), null, 'nothing to choose yet');
  assert.equal(own(g, 1).choosesLast, true);
  assert.match(own(g, 1).nightNote ?? '', /Once everyone else has chosen/);
  choose(g, 2, { target: P(g, 1).id });
  assert.equal(prompt(g), null, 'somebody is still choosing');
  choose(g, 8, { target: P(g, 1).id });
  open(g);
  assert.deepEqual(visitors(g), ['P2', 'P8']);
  assert.equal(own(g, 1).choosesLast, false);
  // The page says neither what they are nor what they are doing.
  const page = JSON.stringify(prompt(g));
  assert.doesNotMatch(page, /halo|grimreaper|Halo|Shinigami|Evil|mark/);
  // Everybody else reads that the night goes on.
  for (const p of others(g)) {
    const seen = view(g, { id: p.id, host: false }, 1, clock);
    assert.doesNotMatch(JSON.stringify(seen), /[Vv]ayu|visiting you/);
    assert.equal(seen.choosesLast, false);
  }
});

void test('a visit that is sent on takes effect where it lands, under Vayu’s name', () => {
  // The Halo sent to seat 7 counts seat 7's neighbors: Phobos and Shinigami.
  const g = table();
  choose(g, 2, { target: P(g, 1).id });
  choose(g, 8, { target: P(g, 1).id });
  open(g);
  send(g, { 2: 7, 8: 5 });
  upTo(g, 'halo');
  assert.match(says(g), /Vayu \(P1\) sends this visit to P7\. P2 isn’t told/);
  finishNight(g);
  assert.equal(lastMessage(g, 2), '2 of P1’s living neighbors are Evil.');
  assert.equal(P(g, 5).marked, true, 'the mark is where the visit landed');
  assert.ok(!P(g, 1).marked);
  assert.equal(lastMessage(g, 8), 'You mark P1.');
  assert.equal(
    lastMessage(g, 1),
    'P2 and P8 are visiting you tonight. You send P2 to P7 and P8 to P5.',
  );
  for (const p of others(g))
    assert.doesNotMatch(
      JSON.stringify(view(g, { id: p.id, host: false }, 1, clock)),
      /sent on|sends this visit|[Vv]ayu/,
    );
});

void test('the Shinigami goes on believing Vayu is marked', () => {
  const g = table();
  choose(g, 8, { target: P(g, 1).id });
  open(g);
  send(g, { 8: 5 });
  finishNight(g);
  toNight(g);
  const options = prompt(g, 8)!.options;
  const free = (seat: number) =>
    options.find((o) => o.id === P(g, seat).id)!.eligible;
  assert.equal(free(1), false, 'they marked Vayu, as far as they know');
  assert.equal(free(5), true, 'and nothing says that seat 5 is marked');
  finishNight(g);
  g.phase = 'discovery';
  const reap = own(g, 8).controls.find((c) => c.action === 'reap')!;
  const text = JSON.stringify(reap);
  assert.match(text, /P1/, 'the page still names Vayu');
  assert.doesNotMatch(text, /P5/, 'and not who the mark is on');
});

void test('whoever of the two dies, the Shinigami is not told that the visit went elsewhere', () => {
  const marked = (dead: number) => {
    const g = table();
    choose(g, 8, { target: P(g, 1).id });
    open(g);
    send(g, { 8: 5 });
    finishNight(g);
    toNight(g, dead);
    finishNight(g);
    return g;
  };
  const known = (g: Game) =>
    /Marked: ([^.]*)\./.exec(
      JSON.stringify(own(g, 8).controls.find((c) => c.action === 'reap') ?? ''),
    )?.[1];
  // The bearer has died: nothing changes for them, and the reap kills nobody.
  const g = marked(5);
  assert.equal(known(g), 'P1');
  const reap = { action: 'reap', confirm: true };
  const shinigami = { id: P(g, 8).id, host: false };
  assert.equal(execute(g, shinigami, reap, later()), 'You reap your marks.');
  assert.equal(P(g, 1).alive, true);
  assert.equal(known(g), undefined);
  // Vayu has died: that mark is gone for them, whoever really bears it.
  const h = marked(1);
  assert.equal(P(h, 5).marked, true);
  assert.equal(known(h), undefined);
  assert.throws(
    () => execute(h, { id: P(h, 8).id, host: false }, reap, later()),
    /No living player is marked/,
  );
  toNight(h);
  choose(h, 8, { target: P(h, 5).id });
  finishNight(h);
  assert.equal(known(h), 'P5', 'they may mark that player themselves');
});

void test('a visit that is sent on to somebody they had marked leaves both', () => {
  const g = table();
  choose(g, 8, { target: P(g, 5).id });
  finishNight(g);
  toNight(g);
  choose(g, 8, { target: P(g, 1).id });
  open(g);
  send(g, { 8: 5 });
  finishNight(g);
  assert.deepEqual(
    knownMarks(g, P(g, 8)).map((p) => p.name),
    ['P1', 'P5'],
  );
});

void test('visits that come take effect on Vayu', () => {
  const g = table();
  choose(g, 2, { target: P(g, 1).id });
  choose(g, 8, { target: P(g, 1).id });
  open(g);
  send(g, { 8: 3 });
  finishNight(g);
  // Vayu's neighbors are the Halo and the Shinigami.
  assert.equal(lastMessage(g, 2), '1 of P1’s living neighbors is Evil.');
  assert.equal(P(g, 3).marked, true);
  assert.equal(
    lastMessage(g, 1),
    'P2 and P8 are visiting you tonight. You send P8 to P3.',
  );
});

void test('those who learn of visits see them where they landed', () => {
  // Seat 4 watches seat 5 and seat 9 is the Quasar.
  const g = table([...WIND, 'quasar']);
  choose(g, 4, { target: P(g, 5).id });
  finishNight(g);
  toNight(g);
  choose(g, 2, { target: P(g, 1).id });
  choose(g, 6, { target: P(g, 3).id });
  choose(g, 8, { target: P(g, 1).id });
  choose(g, 9, { flag: true });
  open(g);
  send(g, { 2: 5, 8: 3 });
  finishNight(g);
  assert.match(lastMessage(g, 4), /P5 was visited tonight by: P2\./);
  assert.match(lastMessage(g, 3), /P6, P8|P8, P6|P6 and P8|P8 and P6/);
  const quasar = lastMessage(g, 9);
  assert.match(quasar, /P2 visited P5/);
  assert.match(quasar, /P8 visited P3/);
  assert.doesNotMatch(quasar, /visited P1/);
  assert.doesNotMatch(quasar, /P1 visited/, 'Vayu’s choice is no visit');
});

void test('Vayu sends a visitor only to somebody living whom they do not visit', () => {
  // Seat 8 is the Dreameater, who visits both Vayu and seat 3. Seat 4 is dead.
  const g = table([...WIND.slice(0, 7), 'dreameater', 'astronaut'], {}, (x) => {
    P(x, 4).alive = false;
    P(x, 4).publicAlive = false;
  });
  finishNight(g);
  toNight(g);
  choose(g, 2, { target: P(g, 1).id });
  choose(g, 8, {
    guesses: [
      { player: P(g, 1).id, role: 'halo' },
      { player: P(g, 3).id, role: 'halo' },
    ],
  });
  open(g);
  const of = (seat: number) =>
    prompt(g)!
      .visitors!.find((v) => v.name === 'P' + seat)!
      .to.map((id) => g.players.find((p) => p.id === id)!.seat);
  assert.deepEqual(of(2), [3, 5, 6, 7, 8, 9]);
  assert.deepEqual(of(8), [2, 5, 6, 7, 9], 'not where a guess already goes');
  for (const [from, to] of [
    [2, 1],
    [2, 2],
    [2, 4],
    [8, 3],
    [5, 3],
  ])
    assert.throws(
      () => send(g, { [from]: to }),
      /Send each visitor to another living player/,
      `${from} to ${to}`,
    );
  assert.throws(
    () =>
      choose(g, 1, {
        sends: [3, 5].map((n) => ({ visitor: P(g, 2).id, to: P(g, n).id })),
      }),
    /Send each visitor/,
    'one place for each',
  );
});

void test('a Dreameater’s guess about Vayu is about whoever it reaches', () => {
  const g = table([...WIND.slice(0, 7), 'dreameater', 'astronaut']);
  finishNight(g);
  toNight(g);
  choose(g, 8, { guesses: [{ player: P(g, 1).id, role: 'insomniac' }] });
  open(g);
  send(g, { 8: 3 });
  finishNight(g);
  assert.equal(P(g, 3).alive, false, 'right about the Insomniac');
  assert.equal(P(g, 1).alive, true);
  assert.equal(P(g, 8).misses ?? 0, 0);
});

void test('a visit is feared where it lands, not where it was going', () => {
  for (const [sat, to, feared] of [
    [1, 5, false],
    [5, 5, true],
    [5, 3, false],
  ] as const) {
    const g = table();
    choose(g, 6, { target: P(g, sat).id });
    choose(g, 2, { target: P(g, 1).id });
    open(g);
    // Phobos visits too: where Vayu is sat on, Phobos is on the list.
    assert.deepEqual(visitors(g), sat === 1 ? ['P2', 'P6'] : ['P2']);
    send(g, { 2: to });
    upTo(g, 'halo');
    const label = `on P${sat}, sent to P${to}`;
    assert.equal(/feared by Phobos/.test(says(g)), feared, label);
    if (feared)
      assert.deepEqual(
        nightAnswer(
          g,
          tasks(g).find((t) => t.role === 'halo')!,
        )!.fearedAt,
        [1, 5],
        'the seat they picked is where it lands',
      );
    resolve(g, feared ? { info: '0' } : {});
    assert.equal(P(g, 2).poisoned, feared, label);
  }
});

void test('Phobos sent on sits on the player they are sent to', () => {
  const g = table();
  choose(g, 6, { target: P(g, 1).id });
  choose(g, 2, { target: P(g, 1).id });
  choose(g, 5, { target: P(g, 3).id });
  open(g);
  send(g, { 6: 3 });
  upTo(g, 'comet');
  assert.match(says(g), /P5 is feared by Phobos for visiting P3/);
  resolve(g, { info: 'Good' });
  finishNight(g);
  assert.equal(lastMessage(g, 6), 'You sit on P1.', 'as they chose');
  assert.equal(lastMessage(g, 2), '1 of P1’s living neighbors is Evil.');
});

void test('a Stargazer sent on watches the player they reached, and names the one they picked', () => {
  const g = table();
  choose(g, 4, { target: P(g, 1).id });
  open(g);
  send(g, { 4: 5 });
  finishNight(g);
  assert.match(lastMessage(g, 4), /You are watching P1\./);
  toNight(g);
  choose(g, 2, { target: P(g, 5).id });
  choose(g, 8, { target: P(g, 3).id });
  finishNight(g);
  assert.match(lastMessage(g, 4), /^P1 was visited tonight by: P2\./);
});

void test('nobody comes: Vayu is told so and has nothing to choose', () => {
  const g = table();
  choose(g, 2, { target: P(g, 3).id });
  open(g);
  assert.equal(prompt(g), null);
  assert.equal(own(g, 1).choosesLast, false);
  assert.match(own(g, 1).nightNote ?? '', /Nobody is visiting you tonight/);
  finishNight(g);
  assert.equal(lastMessage(g, 1), 'Nobody is visiting you tonight.');
});

void test('a mark placed without a visit is not on the list', () => {
  const g = table();
  finishNight(g);
  // A revival gives the Shinigami a free mark on whoever returned.
  toNight(g);
  g.hms!.revived = [{ player: P(g, 1).id, by: 'priest' }];
  choose(g, 8, { target: P(g, 3).id, also: [P(g, 1).id] });
  open(g);
  assert.equal(prompt(g), null);
});

void test('a Black Hole’s choice is no visit', () => {
  const g = table([...WIND.slice(0, 6), 'blackhole', 'grimreaper']);
  choose(g, 7, { target: P(g, 1).id, pick: 'sinful' });
  open(g);
  assert.equal(prompt(g), null);
});

void test('Vayu’s time: at least 45 seconds, the rest of the night’s where there is more', () => {
  const late = table();
  choose(late, 2, { target: P(late, 1).id });
  const shared = late.nightChoiceDeadline!;
  assert.equal(nextDeadline(late, clock), shared);
  assert.equal(openLastChoice(late, shared - 1), false, 'not a moment before');
  playNight(late, shared);
  const own45 = late.nightChoiceDeadlines!['vayu:' + P(late, 1).id];
  assert.equal(own45, shared + VAYU_SECONDS * 1000);
  assert.equal(nextDeadline(late, shared), own45, 'the table wakes for it');
  assert.equal(late.nightChoiceDeadline, shared, 'nobody else’s clock moves');

  // Everybody chose early: the shared time is Vayu's to use.
  const early = table(['vayu', 'halo', 'insomniac', 'astrophage', 'phobos']);
  const until = early.nightChoiceDeadline!;
  const at = 5000;
  const pick = (seat: number, target: number) =>
    execute(
      early,
      { id: P(early, seat).id, host: false },
      {
        action: 'nightChoice',
        task: nightChoiceTask(early, P(early, seat).id)!.key,
        round: nightChoiceTask(early, P(early, seat).id)!.round,
        target: P(early, target).id,
      },
      at,
    );
  pick(2, 1);
  pick(5, 1);
  assert.deepEqual(visitors(early), ['P2', 'P5'], 'opens with the last one');
  assert.equal(early.nightChoiceDeadlines!['vayu:' + P(early, 1).id], until);
});

void test('time runs out: whoever has no place of their own comes, and the night goes on by itself', () => {
  const g = table(['vayu', 'halo', 'insomniac', 'astrophage', 'phobos']);
  choose(g, 2, { target: P(g, 1).id });
  choose(g, 5, { target: P(g, 3).id });
  playNight(g, clock);
  assert.deepEqual(visitors(g), ['P2']);
  assert.equal(
    tasks(g).some((t) => t.done && t.role === 'halo'),
    false,
    'the night waits for Vayu',
  );
  assert.match(
    view(g, host, 1, clock).nightNote ?? '',
    /P1 \(Vayu\) is deciding/,
  );
  playNight(g, g.nightChoiceDeadlines!['vayu:' + P(g, 1).id]);
  assert.ok(tasks(g).every((t) => t.done || t.key === 'deaths'));
  assert.equal(lastMessage(g, 1), 'P2 is visiting you tonight.');
  assert.equal(lastMessage(g, 2), '1 of P1’s living neighbors is Evil.');
});

for (const [name, curses] of [
  ['Drunk', { 0: 'drunk' }],
  ['feared', {}],
] as const)
  void test(`a ${name} Vayu sees what the Storyteller picks and moves nobody`, () => {
    const g = table(WIND, curses);
    if (name === 'feared') P(g, 1).poisoned = true;
    choose(g, 2, { target: P(g, 1).id });
    choose(g, 8, { target: P(g, 3).id });
    playNight(g, after(g));
    assert.equal(prompt(g), null, 'nothing until the Storyteller has picked');
    assert.equal(own(g, 1).choosesLast, true);
    const task = tasks(g).find((t) => !t.done && !t.key.endsWith('info'))!;
    assert.equal(task.key.split(':')[0], 'vayulist');
    const answer = nightAnswer(g, task)!;
    assert.deepEqual(answer.truths['']?.values, [P(g, 2).id]);
    assert.ok(answer.options.every((o) => o.value !== P(g, 1).id));
    resolve(g, { info: [P(g, 4).id, P(g, 8).id].join(';') });
    assert.deepEqual(visitors(g), ['P4', 'P8']);
    // Where they cannot be sent says nothing about where they truly go.
    assert.ok(
      prompt(g)!
        .visitors!.find((v) => v.name === 'P8')!
        .to.includes(P(g, 3).id),
    );
    send(g, { 8: 5 });
    finishNight(g);
    assert.equal(P(g, 3).marked, true, 'the visit went where it was going');
    assert.ok(!P(g, 5).marked);
    assert.equal(lastMessage(g, 2), '1 of P1’s living neighbors is Evil.');
    assert.equal(
      lastMessage(g, 1),
      'P4 and P8 are visiting you tonight. You send P8 to P5.',
    );
    assert.doesNotMatch(
      JSON.stringify(own(g, 1)),
      /impaired|Drunk|feared|fails/i,
    );
  });

void test('an impaired Vayu’s list may name nobody', () => {
  const g = table(WIND, { 0: 'drunk' });
  choose(g, 2, { target: P(g, 1).id });
  open(g);
  upTo(g, 'vayu');
  resolve(g, { info: 'nobody' });
  assert.equal(prompt(g), null);
  finishNight(g);
  assert.equal(lastMessage(g, 1), 'Nobody is visiting you tonight.');
});

void test('the Storyteller can send the visitors in Vayu’s place', () => {
  const g = table();
  choose(g, 2, { target: P(g, 1).id });
  choose(g, 8, { target: P(g, 1).id });
  choose(g, 6, { target: P(g, 3).id });
  open(g);
  after(g);
  upTo(g, 'vayu');
  assert.throws(
    () => resolve(g, { ['send_' + P(g, 2).id]: P(g, 2).id }),
    /can’t be sent there/,
  );
  resolve(g, { ['send_' + P(g, 2).id]: P(g, 7).id });
  finishNight(g);
  assert.equal(lastMessage(g, 2), '2 of P1’s living neighbors are Evil.');
  assert.equal(P(g, 1).marked, true, 'the other one came');
});

/** Runs days and nights until this day has begun, killing nobody. */
function until(g: Game, day: number) {
  finishNight(g);
  while (g.night < day) {
    toNight(g);
    finishNight(g);
  }
}
const won = (g: Game) => !!g.hms!.travelerWins?.includes(P(g, 1).id);
const TEN = [...WIND, 'astronaut', 'prophet'];
for (const [size, day] of [
  [10, 4],
  [11, 5],
] as const)
  void test(`with ${size} players Vayu wins as Day ${day} begins, and the game goes on`, () => {
    const g = table(size === 10 ? TEN : [...TEN, 'polestar']);
    until(g, day - 1);
    assert.equal(won(g), false);
    toNight(g);
    until(g, day);
    assert.equal(won(g), true);
    assert.notEqual(g.phase, 'ended');
    // Dying later takes nothing back.
    P(g, 1).alive = P(g, 1).publicAlive = false;
    toNight(g);
    finishNight(g);
    assert.equal(won(g), true);
  });
void test('Vayu wins only alive, after that dawn’s deaths', () => {
  const g = table(TEN);
  until(g, 3);
  toNight(g);
  P(g, 1).alive = false;
  finishNight(g);
  assert.equal(g.night, 4);
  assert.equal(won(g), false);
});
void test('a visitor’s step never says where they were sent on their own page', () => {
  const g = table();
  choose(g, 2, { target: P(g, 1).id });
  open(g);
  send(g, { 2: 5 });
  while (tasks(g).some((t) => !t.done)) step(g);
  later();
  const page = own(g, 2);
  assert.equal(page.nightChoice?.choice?.target ?? P(g, 1).id, P(g, 1).id);
  assert.doesNotMatch(JSON.stringify(page), /Vayu/);
});
