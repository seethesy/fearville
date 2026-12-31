import test from 'node:test';
import assert from 'node:assert/strict';
import type { Curse, Game } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { GIVES, KEPT, LEARNED } from '../lib/game/hms/wukong.ts';

import { executeAtTable, playNight } from '../lib/game/engine/night-run.ts';
import { openLastChoice } from '../lib/game/rules/choices.ts';
import { eligibleField } from '../lib/game/choices.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  after,
  choose,
  clock,
  dayExecute,
  deaths,
  finishNight,
  game,
  host,
  later,
  order,
  resolve,
  step,
  toNight,
  upTo,
} from './celestials.ts';

// Wukong gains the ability of whoever they visit. The learners answer once,
// the same night; every other ability is kept and used later.

const REST = [
  'halo',
  'priest',
  'comet',
  'insomniac',
  'astrophage',
  'grimreaper',
  'astronaut',
  'redtulip',
];
/** Wukong in seat 1, `roles` from seat 2, and others behind them. */
const table = (
  roles: string[] = [],
  curses: Record<number, Curse> = {},
  prepare?: (g: Game) => void,
) =>
  game(
    ['wukong', ...roles, ...REST.filter((r) => !roles.includes(r))],
    curses,
    'aurora',
    prepare,
  );
const actor = (g: Game, seat = 1) => ({ id: P(g, seat).id, host: false });
const own = (g: Game, seat = 1) => view(g, actor(g, seat), 1, clock);
const page = (g: Game) => own(g).wukong!;
const holds = (g: Game) =>
  page(g).abilities.map((a) => a.role + (a.left === null ? '' : `×${a.left}`));
const visit = (g: Game, seat: number, use?: Record<string, unknown>) =>
  choose(g, 1, { target: P(g, seat).id, ...(use && { use }) });
/** Finishes the night, with Wukong's step taken as `c` says. */
const night = (g: Game, c: Record<string, unknown> = {}) => {
  upTo(g, 'wukong');
  resolve(g, c);
  finishNight(g);
};
/** What the Storyteller reads beside the open step. */
const says = (g: Game) =>
  view(g, host, 1, clock).controls.find((c) => c.action === 'night')!
    .description!;
const statuses = (g: Game) =>
  view(g, host, 1, clock).players[0].statuses!.map((x) => x.label);
const waiting = (g: Game) => view(g, host, 1, clock).waitingClaim!;
const declare = (g: Game, action: string, seat: number) =>
  act(g, { action, target: P(g, seat).id, confirm: true });
const rule = (g: Game, outcome?: string) =>
  execute(
    g,
    host,
    { action: 'ruleClaim', ...(outcome && { outcome }) },
    later(),
  );
const reapOf = (g: Game, seat: number) =>
  own(g, seat).controls.find((c) => c.action === 'reap')!.description!;
const UNSETTLED = /’s ability fails tonight\. Choose what to tell them\./;
/** The open step finished with the choice alone, and nothing picked for it. */
const bare = (g: Game) =>
  execute(
    g,
    host,
    {
      action: 'night',
      task: due(g)!.key,
      ...g.nightChoices?.[due(g)!.key],
      choiceId: g.nightChoices?.[due(g)!.key]?.id ?? '',
      use: g.nightChoices?.[due(g)!.key]?.use?.role ?? '',
      poisonAcknowledged: true,
    },
    after(g),
  );
/** Wukong visits this seat tonight, and dawn comes. */
const gain = (g: Game, seat: number) => {
  visit(g, seat);
  night(g);
};
/** Gives Wukong an ability they gained on an earlier night. */
const give = (g: Game, ...roles: string[]) => {
  ((g.hms!.wukong ??= {})[P(g, 1).id] ??= { held: [] }).held.push(
    ...roles.map((role) => ({ role, night: 0 })),
  );
};
/** What Wukong was told since `from`. */
const told = (g: Game, from = 0) =>
  g.messages
    .filter((m, i) => i >= from && m.to === P(g, 1).id)
    .map((m) => m.text);
const act = (g: Game, c: Record<string, unknown>, seat = 1) =>
  execute(g, actor(g, seat), { action: 'reap', ...c }, later());
const kill = (g: Game, seat: number) => {
  P(g, seat).alive = false;
  P(g, seat).publicAlive = false;
};
const dead = (g: Game) =>
  g.players
    .filter((p) => !p.publicAlive && p.name.startsWith('P'))
    .map((p) => p.seat);
const due = (g: Game) => tasks(g).find((t) => !t.done);
const toDay = (g: Game) =>
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'discussion', reason: 'testing' },
    later(),
  );

for (const r of KEPT)
  void test(`a visit to the ${r} brings an ability they keep, and a life`, () => {
    const g = table([r]);
    gain(g, 2);
    assert.deepEqual(
      page(g).abilities.map((a) => a.role),
      [r],
    );
    assert.equal(page(g).lives, 1);
    assert.equal(P(g, 1).role, 'wukong', 'they stay who they are');
    assert.equal(P(g, 2).used, false, 'the owner has lost nothing');
    assert.match(
      told(g).join('\n'),
      /You gain the .*’s ability and an extra life\./,
    );
    // The same player again brings the same again.
    toNight(g);
    if (P(g, 2).alive) {
      gain(g, 2);
      assert.equal(page(g).lives, 2);
    }
  });
void test('their page keeps what the first night brings until dawn', () => {
  const g = table(['insomniac']);
  const before = page(g);
  visit(g, 2);
  upTo(g, 'wukong');
  resolve(g);
  assert.equal(P(g, 1).extraLife, 1, 'the life already protects them');
  assert.deepEqual(page(g), before);
  finishNight(g);
  assert.equal(page(g).lives, 1);
});
for (const r of LEARNED)
  void test(`a visit to the ${r} brings an answer for tonight, and a life`, () => {
    const g = table([r]);
    visit(g, 2);
    upTo(g, 'wukong');
    resolve(g);
    assert.ok(
      order(g).includes(`${r}:1`),
      `${r} has a step for Wukong: ${order(g).join(' ')}`,
    );
    const from = g.messages.length;
    /** The Storyteller picks a Constellation's three players themselves. */
    const until = (key: string) => {
      while (due(g) && due(g)!.key !== key)
        if (due(g)!.role === 'asterism') resolve(g, lesson(g, 'asterism'));
        else step(g);
    };
    until(`${r}:${P(g, 1).id}`);
    resolve(g, lesson(g, r));
    assert.ok(told(g, from).length, 'they learn something');
    if (r === 'asterism') until('');
    finishNight(g);
    assert.deepEqual(page(g).abilities, [], 'none is kept');
    assert.equal(page(g).lives, 1);
  });
/** What a field of the Storyteller's open step offers. */
const options = (g: Game, key: string) =>
  (
    view(g, host, 1, clock)
      .controls.find((c) => c.action === 'night')!
      .fields.find((f) => f.key === key)?.options ?? []
  ).map((o) => o.value);
/** What the Storyteller picks for the answers that need it. */
function lesson(g: Game, r: string): Record<string, unknown> {
  const evil = g.players.find((p) => p.role === 'astrophage')!.id;
  const good = g.players
    .filter(
      (p) =>
        ['priest', 'comet', 'halo', 'astronaut'].includes(p.role) && p.alive,
    )
    .map((p) => p.id);
  if (r === 'asterism') return { star1: evil, star2: good[0], star3: good[1] };
  if (r === 'prophet')
    return {
      learn: `priest:${g.players.find((p) => p.role === 'priest')!.id}`,
    };
  if (r === 'oracle') return { question: options(g, 'question')[1] };
  return {};
}
for (const r of [
  'celestial',
  'starcrossed',
  'redtulip',
  'aurora',
  'blackhole',
  'loki',
  'vayu',
  'isis',
])
  void test(`a visit to the ${r} brings nothing at all`, () => {
    const g = table([r], {}, (x) => {
      if (r === 'starcrossed') P(x, 2).charge = P(x, 3).id;
    });
    gain(g, 2);
    assert.deepEqual([page(g).abilities, page(g).lives], [[], 0]);
    assert.match(told(g).join('\n'), /You gain no ability and no life\./);
  });

// Seats: 2 the player visited, 3 Priest, 4 Comet, 5 Astrophage, 6 Shinigami,
// 7 Halo or Aurora, 8 Red Tulip, 9 Phobos.
const LESSONS: Record<string, RegExp> = {
  astronaut: /The nearest Evil player is 2 seats away\./,
  stargazer: /P2 was visited tonight by: P6\./,
  insomniac: /Visited by: P4\. Living neighbors who visited someone: 0\./,
  halo: /0 of P2’s living neighbors are Evil\./,
  quasar: /P1 visited P2\.\nP4 visited P1\.\nP6 visited P2\.\n/,
};
for (const [r, answer] of Object.entries(LESSONS))
  void test(`what the ${r} teaches is about Wukong’s own night`, () => {
    const g = table(
      [
        r,
        'priest',
        'comet',
        'astrophage',
        'grimreaper',
        r === 'halo' ? 'aurora' : 'halo',
        'redtulip',
        'polestar',
        'necromancer',
      ].slice(0, 9),
    );
    toNight(g);
    const from = g.messages.length;
    visit(g, 2);
    choose(g, 4, { target: P(g, 1).id });
    choose(g, 6, { target: P(g, 2).id });
    // The app does it all: nothing here is the Storyteller's to decide.
    playNight(g, after(g));
    for (let i = 0; i < 9 && due(g)?.role !== 'deaths' && due(g); i++) {
      assert.notEqual(
        due(g)!.player,
        P(g, 1).id,
        'never one of Wukong’s steps',
      );
      executeAtTable(
        g,
        host,
        { action: 'nightSkip', reason: 'testing' },
        after(g),
      );
      playNight(g, after(g));
    }
    const heard = told(g, from);
    assert.match(heard[0], /^You visit P2\. You gain the .* for tonight/);
    assert.match(heard.join('\n'), answer);
  });

void test('the Storyteller names no role of the Prophet they visited', () => {
  const g = table(['prophet', 'priest']);
  visit(g, 2);
  upTo(g, 'wukong');
  resolve(g);
  upTo(g, 'prophet');
  assert.equal(
    options(g, 'learn').some((v) => v.startsWith('prophet')),
    false,
  );
  // The form offers the roles in play, although nobody named any.
  const page = view(g, host, 1, clock);
  const step = page.controls.find((c) => c.action === 'night')!;
  const learn = step.fields.find((f) => f.key === 'learn')!;
  assert.deepEqual(eligibleField(learn, step, {}, page), learn);
  resolve(g, { learn: `priest:${P(g, 3).id}` });
  assert.equal(told(g).at(-1), 'P3 is the Priest.');
});

void test('every role gives something or nothing, none twice', () => {
  assert.equal(new Set(GIVES).size, KEPT.length + LEARNED.length);
});

// ------------------------------------------------------------ using by night

const seatOf = (g: Game, r: string) =>
  g.players.findIndex((p) => p.role === r) + 1;

void test('a kept ability is used on a later night, in place of a visit', () => {
  const g = table(['priest', 'halo']);
  gain(g, 2);
  assert.deepEqual(holds(g), ['priest×1']);
  kill(g, 3);
  toNight(g);
  // The card asks for a visit, or for the ability with its own question.
  const card = own(g).nightChoice!;
  assert.deepEqual(
    card.uses!.map((u) => [u.role, u.name, u.asks?.count]),
    [['priest', 'Priest', 1]],
  );
  assert.deepEqual(
    card.uses![0].asks!.options.filter((o) => o.eligible).map((o) => o.name),
    ['P3'],
    'the dead, as on the Priest’s own card',
  );
  assert.throws(
    () => choose(g, 1, {}),
    /Choose a player to visit or an ability to use\./,
  );
  choose(g, 1, { use: { role: 'priest', target: P(g, 3).id } });
  assert.deepEqual(own(g).nightChoice!.choice!.use, {
    role: 'priest',
    target: P(g, 3).id,
  });
  finishNight(g);
  assert.equal(P(g, 3).alive, true, 'the Halo is back');
  assert.deepEqual(holds(g), ['priest×0']);
  assert.equal(P(g, 2).used, false, 'the Priest still has theirs');
  // Spent: the next night asks for a visit alone.
  toNight(g);
  assert.deepEqual(own(g).nightChoice!.uses, []);
  assert.throws(
    () => choose(g, 1, { use: { role: 'priest', target: P(g, 3).id } }),
    /Choose an ability you can use tonight\./,
  );
});

void test('an ability is not used on the night it was gained', () => {
  const g = table(['priest', 'halo']);
  kill(g, 3);
  assert.throws(
    () => visit(g, 2, { role: 'priest', target: P(g, 3).id }),
    /Choose an ability you can use tonight\./,
  );
});

void test('a visit to a learner leaves the night’s use of an ability free', () => {
  const g = table(['priest', 'halo', 'astrologist', 'comet']);
  gain(g, 2);
  kill(g, 4);
  toNight(g);
  const from = g.messages.length;
  // The Halo's visit, and who the Priest's ability is for if it is free.
  visit(g, 3, { role: 'priest', target: P(g, 4).id });
  finishNight(g);
  assert.match(told(g, from).join('\n'), /P3/, 'the Halo’s number');
  assert.equal(P(g, 4).alive, true, 'and the revival on the same night');
  assert.equal(page(g).lives, 2);
  assert.deepEqual(holds(g), ['priest×0']);
});

void test('any other visit leaves the ability unused and unspent', () => {
  const g = table(['priest', 'halo', 'astrologist', 'comet']);
  gain(g, 2);
  kill(g, 4);
  toNight(g);
  const from = g.messages.length;
  visit(g, 5, { role: 'priest', target: P(g, 4).id });
  finishNight(g);
  assert.equal(P(g, 4).alive, false);
  assert.deepEqual(holds(g), ['priest×1', 'comet×1']);
  assert.match(
    told(g, from).join('\n'),
    /You don’t use the Priest’s ability tonight\./,
  );
});

// ---------------------------------------------------------------------- lives

void test('every life prevents one death, of any kind', () => {
  const g = table();
  P(g, 1).extraLife = 3;
  for (const left of [2, 1, 0]) {
    dayExecute(g, 1);
    assert.equal(P(g, 1).alive, true, `${left} left`);
    assert.equal(page(g).lives, left);
    finishNight(g);
  }
  dayExecute(g, 1);
  assert.equal(P(g, 1).alive, false, 'the fourth execution kills them');
});

void test('a life gained tonight already helps against tonight’s deaths', () => {
  const g = table(['halo'], {}, undefined);
  toNight(g);
  visit(g, 2);
  choose(g, seatOf(g, 'grimreaper'), { target: P(g, 1).id });
  finishNight(g);
  toDay(g);
  act(g, { confirm: true }, seatOf(g, 'grimreaper'));
  while (pendingDeath(g)) deaths(g);
  assert.equal(P(g, 1).alive, true);
  assert.equal(page(g).lives, 0);
});

// -------------------------------------------------------------- using by day

void test('one held ability by day: a reap or a declaration, not both', () => {
  const g = table(['halo']);
  give(g, 'polestar', 'grimreaper');
  toNight(g);
  choose(g, 1, { use: { role: 'grimreaper', target: P(g, 2).id } });
  finishNight(g);
  toDay(g);
  const reap = own(g).controls.find((c) => c.action === 'reap')!;
  assert.match(reap.description!, /Marked: P2\./);
  act(g, { confirm: true });
  while (pendingDeath(g)) deaths(g);
  assert.deepEqual(dead(g), [2]);
  assert.equal(page(g).dayUsed, true);
  // The Sunlight's declaration can still be made, and does nothing.
  assert.equal(
    own(g).controls.some((c) => c.action === 'reap'),
    false,
  );
  declare(g, 'polestar', 4);
  assert.match(waiting(g).text, /has already used an ability today/);
  rule(g);
  assert.equal(g.hms!.polestar, undefined, 'nothing happens');
  assert.deepEqual(holds(g), ['polestar×1', 'grimreaper'], 'and it is kept');
});

void test('a held declaration is true, and takes the day as well', () => {
  const g = table(['halo']);
  give(g, 'polestar', 'polestar', 'astrophage');
  toDay(g);
  assert.ok(own(g).controls.some((c) => c.action === 'astrophage'));
  declare(g, 'polestar', 4);
  assert.match(waiting(g).text, /P1 has the .*’s ability/);
  assert.equal(
    own(g).controls.some((c) => c.action === 'astrophage'),
    false,
  );
  rule(g);
  assert.equal(g.hms!.polestar?.target, P(g, 4).id);
  assert.deepEqual(holds(g), ['polestar×1', 'astrophage×1']);
  // Gained twice, declared twice.
  toNight(g);
  finishNight(g);
  toDay(g);
  declare(g, 'polestar', 5);
  rule(g);
  assert.equal(g.hms!.polestar?.target, P(g, 5).id);
  assert.deepEqual(holds(g), ['polestar×0', 'astrophage×1']);
});

void test('a held supernova names a player, and both die', () => {
  const g = table(['halo']);
  give(g, 'dyingstar');
  toDay(g);
  declare(g, 'dyingStar', 4);
  rule(g, 'works');
  while (pendingDeath(g)) deaths(g);
  assert.deepEqual(dead(g), [1, 4]);
});

void test('a held Astrophage ends the day, a held Amaterasu skips the night', () => {
  const g = table(['halo']);
  give(g, 'astrophage', 'amaterasu');
  toDay(g);
  act(g, { action: 'amaterasu', confirm: true });
  assert.equal(g.hms!.skipNight, 2);
  assert.throws(
    () => act(g, { action: 'astrophage', confirm: true }),
    /You cannot end the day\./,
  );
  const h = table(['halo']);
  give(h, 'astrophage');
  toDay(h);
  act(h, { action: 'astrophage', confirm: true });
  assert.equal(h.phase, 'dayReview');
  assert.deepEqual(holds(h), ['astrophage×0']);
  assert.equal(P(h, seatOf(h, 'astrophage')).used, false);
});

// ------------------------------------------------------- each ability by night

void test('their marks are apart from the Shinigami’s, and each reap takes its own', () => {
  const g = table(['halo', 'grimreaper']);
  give(g, 'grimreaper');
  toNight(g);
  choose(g, 1, { use: { role: 'grimreaper', target: P(g, 4).id } });
  choose(g, 3, { target: P(g, 5).id });
  finishNight(g);
  toDay(g);
  assert.match(reapOf(g, 1), /Marked: P4\./);
  assert.match(reapOf(g, 3), /Marked: P5\./);
  act(g, { confirm: true }, 3);
  while (pendingDeath(g)) deaths(g);
  assert.deepEqual(dead(g), [5]);
  act(g, { confirm: true });
  while (pendingDeath(g)) deaths(g);
  assert.deepEqual(dead(g), [4, 5]);
  assert.equal(P(g, 3).marked, false);
  assert.equal(
    own(g).controls.some((c) => c.action === 'reap'),
    false,
  );
});

void test('a held Phobos fears whoever visits the player they sit on', () => {
  const g = table(['halo', 'comet']);
  give(g, 'phobos');
  toNight(g);
  choose(g, 1, { use: { role: 'phobos', target: P(g, 4).id } });
  choose(g, 2, { target: P(g, 4).id });
  upTo(g, 'halo');
  assert.match(says(g), /feared|fails/i);
});

void test('a held Phobos is in place before the other visits, beside a lesson too', () => {
  const g = table(['halo', 'solareclipse']);
  give(g, 'phobos');
  toNight(g);
  visit(g, 2, { role: 'phobos', target: P(g, 5).id });
  choose(g, 3, { target: P(g, 5).id });
  finishNight(g);
  assert.equal(g.hms!.eclipsed, undefined, 'the Solar Eclipse was feared');
});

void test('a held Solar Eclipse brings a death in Discovery', () => {
  const g = table(['halo', 'solareclipse']);
  give(g, 'solareclipse');
  toNight(g);
  choose(g, 1, { use: { role: 'solareclipse', target: P(g, 4).id } });
  choose(g, 3, { target: P(g, 5).id });
  finishNight(g);
  assert.deepEqual(
    g.hms!.eclipsed!.map((e) => e.player).sort(),
    [P(g, 4).id, P(g, 5).id].sort(),
  );
  for (const seat of [4, 5])
    execute(
      g,
      host,
      { action: 'eclipseFalls', player: P(g, seat).id },
      later(),
    );
  while (pendingDeath(g)) deaths(g);
  assert.deepEqual(dead(g), [4, 5]);
});

void test('a held Necromancer brings back a Haunt, a held Comet lights a player', () => {
  const g = table(['halo', 'comet']);
  give(g, 'necromancer', 'comet');
  kill(g, seatOf(g, 'astrophage'));
  toNight(g);
  choose(g, 1, {
    use: { role: 'necromancer', target: P(g, seatOf(g, 'astrophage')).id },
  });
  finishNight(g);
  assert.equal(P(g, seatOf(g, 'astrophage')).alive, true);
  toNight(g);
  choose(g, 1, { use: { role: 'comet', target: P(g, 2).id } });
  finishNight(g);
  assert.ok(
    g.messages.some(
      (m) => m.to === 'all' && /identified P2 as Good/.test(m.text),
    ),
    'the whole table hears it',
  );
  assert.deepEqual(holds(g), ['necromancer×0', 'comet×0']);
  assert.equal(P(g, 3).used, false);
});

void test('a held Gravedigger’s find becomes one more ability they hold', () => {
  const g = table(['halo', 'comet']);
  give(g, 'gravedigger');
  kill(g, 3);
  P(g, 3).used = true;
  kill(g, 2);
  toNight(g);
  choose(g, 1, { use: { role: 'gravedigger', target: P(g, 2).id } });
  finishNight(g);
  assert.equal(P(g, 1).copy, undefined);
  assert.deepEqual(holds(g), ['gravedigger×0', 'halo']);
  // The Halo's ability is now one they use, on nobody they visit.
  toNight(g);
  const from = g.messages.length;
  choose(g, 1, { use: { role: 'halo', target: P(g, 4).id } });
  finishNight(g);
  assert.match(told(g, from).join('\n'), /P4/);
  assert.equal(page(g).lives, 0, 'it was no visit of Wukong’s own');
});

void test('a held Dreameater counts misses of its own, and the third kills them', () => {
  const g = table(['halo', 'dreameater']);
  give(g, 'dreameater');
  const guess = (seat: number, role: string) => ({
    use: { role: 'dreameater', guesses: [{ player: P(g, seat).id, role }] },
  });
  toNight(g);
  assert.throws(
    () => choose(g, 1, { use: { role: 'dreameater' } }),
    /Make at least one guess/,
  );
  choose(g, 1, guess(4, 'priest'));
  finishNight(g);
  assert.deepEqual(dead(g), [4], 'a right guess kills');
  for (const seat of [5, 6, 7]) {
    assert.equal(P(g, 1).alive, true);
    toNight(g);
    choose(g, 1, guess(seat, 'quasar'));
    finishNight(g);
  }
  assert.equal(P(g, 1).alive, false);
  assert.equal(P(g, 3).misses ?? 0, 0, 'the Dreameater has made none');
  assert.equal(view(g, host, 1, clock).rulesWinner, null, 'Evil has not lost');
});

void test('past the third miss only another miss costs a life, and a return forgets none', () => {
  const g = table(['halo', 'dreameater']);
  give(g, 'dreameater');
  P(g, 1).misses = 2;
  P(g, 1).extraLife = 1;
  const guess = (seat: number, role: string) => {
    toNight(g);
    choose(g, 1, {
      use: { role: 'dreameater', guesses: [{ player: P(g, seat).id, role }] },
    });
    finishNight(g);
    return [P(g, 1).alive, P(g, 1).extraLife ?? 0, P(g, 1).misses];
  };
  assert.deepEqual(guess(5, 'quasar'), [true, 0, 3], 'the life is spent');
  assert.deepEqual(guess(4, 'priest'), [true, 0, 3], 'a right guess is free');
  assert.deepEqual(dead(g), [4]);
  assert.deepEqual(guess(6, 'quasar'), [false, 0, 4]);
  g.hms!.dawnChanges.push({
    id: 'back',
    kind: 'revive',
    player: P(g, 1).id,
    role: 'wukong',
    by: P(g, 1).id,
  });
  assert.deepEqual(guessless(g), [true, 4]);
});
/** A night without a guess, and what it leaves of Wukong. */
function guessless(g: Game) {
  toNight(g);
  finishNight(g);
  return [P(g, 1).alive, P(g, 1).misses];
}

// ---------------------------------------------------------- visits that fail

void test('a visit that fails gives nothing that works', () => {
  const g = table(['priest', 'halo']);
  kill(g, 3);
  toNight(g);
  P(g, 1).poisoned = true;
  visit(g, 2);
  upTo(g, 'wukong');
  // The app never decides what they are told.
  assert.throws(() => bare(g), UNSETTLED);
  resolve(g, { gain: 'priest' });
  assert.match(
    told(g).at(-1)!,
    /You gain the Priest’s ability and an extra life\./,
  );
  finishNight(g);
  P(g, 1).poisoned = false;
  // Their own page can't tell it from the real thing.
  assert.deepEqual([holds(g), page(g).lives], [['priest×1'], 1]);
  assert.equal(P(g, 1).extraLife ?? 0, 0);
  assert.deepEqual(statuses(g).slice(-2), [
    'Holds Priest (fails)',
    '1 false extra life',
  ]);
  toNight(g);
  choose(g, 1, { use: { role: 'priest', target: P(g, 3).id } });
  finishNight(g);
  assert.equal(P(g, 3).alive, false, 'the use fails, and is spent');
  assert.deepEqual(holds(g), ['priest×0']);
  dayExecute(g, 1);
  assert.equal(P(g, 1).alive, false, 'the false life saves nobody');
});

void test('the Storyteller answers a learner’s failed visit, or says it brought nothing', () => {
  const g = table(['halo', 'priest']);
  toNight(g);
  P(g, 1).poisoned = true;
  visit(g, 2);
  upTo(g, 'wukong');
  resolve(g, { gain: 'halo' });
  upTo(g, 'halo');
  assert.throws(() => bare(g), UNSETTLED);
  resolve(g, { info: '2' });
  finishNight(g);
  assert.match(told(g).join('\n'), /2/);
  toNight(g);
  P(g, 1).poisoned = true;
  visit(g, 2);
  upTo(g, 'wukong');
  resolve(g, { gain: 'nothing' });
  assert.match(told(g).at(-1)!, /You gain no ability and no life\./);
});

void test('a visit to a player Phobos sits on fails without the player knowing', () => {
  const g = table(['priest', 'halo', 'phobos']);
  toNight(g);
  visit(g, 2);
  choose(g, 4, { target: P(g, 2).id });
  upTo(g, 'wukong');
  assert.throws(() => bare(g), UNSETTLED);
  resolve(g, { gain: 'comet' });
  finishNight(g);
  assert.deepEqual(holds(g), ['comet×1']);
  assert.equal(P(g, 1).extraLife ?? 0, 0);
});

void test('an impaired use fails, and is spent', () => {
  const g = table(['halo', 'comet']);
  give(g, 'priest');
  kill(g, 2);
  toNight(g);
  P(g, 1).poisoned = true;
  choose(g, 1, { use: { role: 'priest', target: P(g, 2).id } });
  finishNight(g);
  assert.equal(P(g, 2).alive, false);
  assert.deepEqual(holds(g), ['priest×0']);
});

// ------------------------------------------------------- whose ability it is

void test('a visit Vayu sent on brings the ability of whoever it reached', () => {
  const g = table(['vayu', 'halo', 'priest']);
  toNight(g);
  visit(g, 2);
  openLastChoice(g, after(g));
  choose(g, 2, { sends: [{ visitor: P(g, 1).id, to: P(g, 4).id }] });
  finishNight(g);
  assert.deepEqual(holds(g), ['priest×1']);
  assert.match(
    told(g).join('\n'),
    /You visit P2\. You gain the Priest’s ability/,
  );
});

void test('a Fractured player gives the role they have tonight', () => {
  const g = table(['halo', 'priest'], { 1: 'fractured' }, (x) => {
    P(x, 2).fracturedNext = 'aurora';
  });
  visit(g, 2);
  while (due(g)!.role !== 'wukong')
    if (due(g)!.role === 'fractured') resolve(g, { role: 'aurora' });
    else step(g);
  resolve(g);
  assert.match(told(g).at(-1)!, /You gain no ability and no life\./);
});

// ------------------------------------------------------------------ the guess

const everyRole = (g: Game) =>
  Object.fromEntries(g.players.slice(1).map((p) => [p.id, p.role]));
const guess = (g: Game, roles: Record<string, string>) =>
  act(g, { action: 'wukongGuess', roles });

void test('naming every role wins, whenever they send it in', () => {
  const g = table(['halo'], { 1: 'fractured', 2: 'drunk' });
  kill(g, 4);
  assert.throws(
    () => guess(g, { [P(g, 2).id]: 'halo' }),
    /Choose a role for every other player\./,
  );
  const wrong = { ...everyRole(g), [P(g, 4).id]: 'quasar' };
  assert.equal(guess(g, wrong), 'Not every role is right.');
  assert.deepEqual(page(g).list, {
    roles: Object.entries(wrong).map(([player, role]) => ({ player, role })),
    right: false,
  });
  assert.deepEqual(g.hms!.travelerWins ?? [], []);
  // As often as they like, by day and by night, and it uses nothing.
  assert.equal(guess(g, wrong), 'Not every role is right.');
  finishNight(g);
  toDay(g);
  const from = g.messages.length;
  assert.equal(guess(g, everyRole(g)), 'Every role is right.');
  assert.equal(page(g).dayUsed, false);
  assert.deepEqual(g.hms!.travelerWins, [P(g, 1).id]);
  assert.equal(g.phase, 'discussion', 'the game goes on');
  assert.equal(g.messages.length, from, 'and nobody else hears of it');
  const seat = view(g, host, 1, clock).players[0];
  assert.equal(seat.guessed!.right, true);
  assert.equal(seat.guessed!.roles.length, g.players.length - 1);
});

void test('a dead Wukong names nobody, and others never can', () => {
  const g = table(['halo']);
  assert.throws(
    () => act(g, { action: 'wukongGuess', roles: everyRole(g) }, 2),
    /You cannot send in a list of roles\./,
  );
  kill(g, 1);
  assert.throws(() => guess(g, everyRole(g)), /You cannot send in/);
});

// --------------------------------------------------------- who learns of it

void test('nothing about Wukong reaches another player', () => {
  const plain = () => {
    const g = table(['halo', 'priest', 'comet']);
    toNight(g);
    return g;
  };
  /** Every other player's page and notifications, without what is random. */
  const seen = (g: Game) =>
    g.players.slice(1).map((p) => {
      const {
        messages,
        wukong: _none,
        ...rest
      } = view(g, { id: p.id, host: false }, 1, 0);
      return JSON.stringify({ ...rest, messages: messages.map((m) => m.text) });
    });
  const g = plain();
  visit(g, 3);
  finishNight(g);
  toDay(g);
  guess(g, everyRole(g));
  for (const [i, text] of seen(g).entries()) {
    const seat = i + 2;
    assert.doesNotMatch(text, /wukong|Wukong/, `seat ${seat}`);
    assert.doesNotMatch(
      text,
      /\bgain|extra life|Every role|"held"/i,
      `seat ${seat}`,
    );
    assert.equal(own(g, seat).wukong, null);
  }
  // The public log says nothing either.
  assert.doesNotMatch(
    g.log
      .filter((l) => l.public)
      .map((l) => l.text)
      .join('\n'),
    /Wukong|gain/,
  );
  // The Storyteller sees it all.
  assert.ok(statuses(g).includes('Holds Priest'));
  assert.ok(statuses(g).includes('Extra life'));
  assert.equal(view(g, host, 1, clock).wukong, null);
});
