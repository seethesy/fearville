import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  cursedCount,
  standardCounts,
  scriptRoles,
  HMS_RETIRED_ROLES,
  type Game,
  type Curse,
} from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { storytellerPicks } from './setup-picks.ts';
import { pendingDeath, astrologistSuggestion } from '../lib/game/hms.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { HMS_ROLES } from '../lib/game/types.ts';

const host = { id: 'host', host: true };
let clock = 0;
const later = () => (clock += 1000);
// Storyteller night actions wait for the night-choice window to close.
const after = (g: Game) =>
  (clock = Math.max(clock, g.nightChoiceDeadline ?? 0) + 1000);

// Seat order follows the role list. Curses: [seat index, curse]; a Fractured
// player's second role is `fractured`. Fixtures start with a rules override,
// so a table need not match the standard counts.
function game(
  roles: string[],
  curses: Record<number, Curse> = {},
  fractured = '',
) {
  clock = 0;
  const g = newGame('HMS', 'Host');
  g.script = 'holyMoonStars';
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  for (const [i, k] of Object.entries(curses)) {
    const p = g.players[Number(i)];
    p.curse = k;
    if (k === 'fractured') p.fractured = fractured;
  }
  const used = g.players.flatMap((p) => [p.role, p.fractured ?? '']);
  g.bluffs =
    roles.length >= 7
      ? HMS_ROLES.filter((r) => r.team === 'townsfolk' && !used.includes(r.id))
          .slice(0, 3)
          .map((r) => r.id)
      : [];
  execute(
    g,
    host,
    { action: 'start', override: true, reason: 'testing' },
    later(),
  );
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
const order = (g: Game) =>
  tasks(g).map(
    (t) =>
      t.key.split(':')[0] +
      (t.player && t.player !== 'storyteller'
        ? ':' + g.players.find((p) => p.id === t.player)!.seat
        : t.player
          ? ':ST'
          : ''),
  );
function choose(g: Game, seat: number, c: Record<string, unknown>) {
  const p = P(g, seat);
  const t = nightChoiceTask(g, p.id);
  assert.ok(t, `seat ${seat} has a night choice`);
  const deadline = view(g, { id: p.id, host: false }, 1, clock).nightChoice
    ?.deadline;
  assert.ok(deadline, `seat ${seat} has an active deadline`);
  return execute(
    g,
    { id: p.id, host: false },
    { action: 'nightChoice', task: t.key, round: t.round, ...c },
    deadline - 1,
  );
}
// Confirms the current task with the form's defaults, as a Storyteller would,
// filling in targets for players who did not choose.
function resolve(g: Game, c: Record<string, unknown> = {}) {
  const t = tasks(g).find((t) => !t.done)!;
  assert.ok(t, 'a night task remains');
  const choice = g.nightChoices?.[t.key];
  const control = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'night',
  )!;
  const base: Record<string, unknown> = Object.fromEntries(
    control.fields.map((f) => [f.key, f.value ?? '']),
  );
  Object.assign(base, {
    action: 'night',
    task: t.key,
    choiceId: choice?.id ?? '',
    poisonAcknowledged: true,
  });
  const keys = ['target', 'target2', 'target3'].filter((k) => k in base);
  const others = g.players.filter((p) => p.alive && p.id !== t.player);
  if (!['gravedigger', 'priest', 'necromancer'].includes(t.role))
    keys.forEach((k, i) => {
      if (!base[k])
        base[k] =
          t.role === 'medium' ? g.hms!.nightStartDead[0] : others[i].id;
    });
  if (t.role === 'astrologist' && !base.reveal1)
    [base.reveal1, base.reveal2, base.reveal3] = astrologistSuggestion(
      g,
      keys.map((k) => String(base[k])),
    );
  return execute(g, host, { ...base, ...c, action: 'night' }, after(g));
}
// Tasks that would kill or infect are skipped unless a player chose.
const HARMFUL = ['miasma', 'grimreaper', 'werewolf', 'nightmare'];
function step(g: Game) {
  const t = tasks(g).find((t) => !t.done)!;
  const control = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'night',
  )!;
  if (
    HARMFUL.includes(t.role) &&
    !g.nightChoices?.[t.key] &&
    control.fields.some((f) => f.key === 'target')
  )
    return execute(
      g,
      host,
      { action: 'nightSkip', reason: 'no choice in test' },
      after(g),
    );
  return resolve(g);
}
function deaths(g: Game, c: Record<string, unknown> = {}) {
  const d = pendingDeath(g)!;
  assert.ok(d, 'a death is pending');
  return execute(
    g,
    host,
    { action: 'resolveDeath', death: d.id, ...c },
    later(),
  );
}
function finishNight(g: Game) {
  while (tasks(g).some((t) => !t.done)) {
    if (pendingDeath(g)) deaths(g);
    else step(g);
  }
  while (pendingDeath(g)) deaths(g);
  execute(g, host, { action: 'dawn' }, after(g));
}
function toNight(g: Game, execution?: number) {
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  if (execution) {
    execute(
      g,
      host,
      {
        action: 'execute',
        target: P(g, execution).id,
        override: true,
        reason: 'testing',
      },
      later(),
    );
    while (pendingDeath(g)) deaths(g);
  }
  execute(
    g,
    host,
    {
      action: 'finishDay',
      override: true,
      reason: 'testing',
      ruling: 'continue',
    },
    later(),
  );
  assert.equal(g.phase, 'night');
}
const lastMessage = (g: Game, seat: number) =>
  g.messages.filter((m) => m.to === P(g, seat).id).at(-1)?.text ?? '';

const EIGHT = [
  'stargazer',
  'astrologist',
  'gravedigger',
  'astronaut',
  'prophet',
  'insomniac',
  'nightmare',
  'miasma',
];

void test('Divine Celestials starts, deals privately, and follows the Night 1 order', () => {
  const g = game(EIGHT);
  assert.equal(g.phase, 'night');
  assert.deepEqual(order(g), [
    'minioninfo',
    'demoninfo',
    'stargazer:1',
    'astrologist:2',
    'astronaut:4',
    'prophet:5',
    'miasma:8',
    'insomniac:6',
  ]);
  assert.match(lastMessage(g, 1), /Stargazer/);
  const v = view(g, { id: P(g, 1).id, host: false }, 1, clock);
  assert.equal(v.nightChoice?.count, 1);
});

void test('random assignment deals valid setups for every size', () => {
  for (let n = 5; n <= 18; n++)
    for (let k = 0; k < 12; k++) {
      const g = newGame('HMS', 'Host');
      g.script = 'holyMoonStars';
      g.assignmentSeed = `seed-${n}-${k}`;
      g.players = Array.from({ length: n }, (_, i) =>
        newPlayer('P' + i, i + 1),
      );
      execute(g, host, { action: 'randomAssign' }, 1);
      // FEAR-34: Horror masks and curses are left for the Storyteller.
      assert.deepEqual(g.bluffs, []);
      assert.ok(!g.players.some((p) => p.curse));
      assert.equal(
        view(g, host, 1, 1).issues.some((i) => /curse/.test(i)),
        cursedCount(g) > 0,
        `${n} players, seed ${k}`,
      );
      assert.ok(
        !g.players.some((p) =>
          HMS_RETIRED_ROLES.some((r) => r.id === p.role),
        ),
      );
      execute(g, host, { ...storytellerPicks(g), action: 'start' }, 2);
      assert.equal(g.phase, 'night', `${n} players, seed ${k}`);
    }
});

void test('Night 1 information and visits feed the Insomniac', () => {
  const g = game(EIGHT);
  choose(g, 1, { target: P(g, 6).id });
  choose(g, 2, {
    target: P(g, 6).id,
    target2: P(g, 7).id,
    target3: P(g, 8).id,
  });
  choose(g, 8, { target: P(g, 6).id });
  resolve(g);
  resolve(g);
  assert.match(lastMessage(g, 7), /Horror is P8/);
  assert.match(lastMessage(g, 8), /Haunts: P7 \(Nightmare\)/);
  resolve(g);
  assert.equal(g.hms!.stargazer[P(g, 1).id], P(g, 6).id);
  // The Astrologist's suggestion is accepted; a wrong set is refused.
  assert.throws(
    () =>
      resolve(g, { reveal1: 'medium', reveal2: 'celestial', reveal3: 'priest' }),
    /Exactly one/,
  );
  resolve(g, { reveal1: 'nightmare', reveal2: 'celestial', reveal3: 'priest' });
  assert.match(lastMessage(g, 2), /Nightmare, Celestial, Priest/);
  resolve(g);
  assert.match(lastMessage(g, 4), /nearest evil player is 3 seats/);
  resolve(g);
  assert.match(lastMessage(g, 5), /Nightmare, Miasma/);
  resolve(g);
  assert.equal(g.hms!.infected!.target, P(g, 6).id);
  resolve(g);
  assert.match(
    lastMessage(g, 6),
    /Visited by: P1, P2, P8\. Neighbors who visited someone: 0/,
  );
  execute(g, host, { action: 'dawn' }, after(g));
  assert.equal(g.phase, 'discovery');
});

void test('the plague kills first and fears neighbors before they act', () => {
  const g = game(EIGHT);
  choose(g, 8, { target: P(g, 4).id });
  finishNight(g);
  toNight(g);
  assert.deepEqual(order(g).slice(0, 1), ['plague']);
  resolve(g);
  assert.equal(P(g, 3).poisoned, true);
  assert.equal(P(g, 5).poisoned, true);
  // Night tasks wait for the plague death.
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'night', task: tasks(g).find((t) => !t.done)!.key },
        after(g),
      ),
    /pending death/,
  );
  deaths(g);
  assert.equal(P(g, 4).alive, false);
  assert.equal(P(g, 4).publicAlive, true);
  finishNight(g);
  assert.deepEqual(g.dawnAnnouncement!.names, ['P4']);
  toNight(g);
  assert.equal(P(g, 3).poisoned, false);
});

void test('Werewolf deaths wait until after the Insomniac, then pass through prevention', () => {
  const g = game([
    'astronaut',
    'stargazer',
    'insomniac',
    'priest',
    'gravedigger',
    'prophet',
    'astrophage',
    'werewolf',
  ]);
  finishNight(g);
  toNight(g);
  finishNight(g);
  toNight(g);
  assert.equal(g.night, 3);
  P(g, 2).extraLife = 1;
  choose(g, 8, {
    target: P(g, 2).id,
    target2: P(g, 4).id,
    target3: P(g, 6).id,
  });
  assert.deepEqual(order(g), ['werewolf:8', 'insomniac:3']);
  resolve(g);
  assert.equal(g.hms!.deathQueue.length, 3);
  assert.equal(pendingDeath(g), null);
  resolve(g);
  resolve(g);
  // P2 survives on an extra life.
  deaths(g);
  assert.equal(P(g, 2).alive, true);
  assert.equal(P(g, 2).extraLife, 0);
  // P4 is the Priest: killed, they return at dawn as an out-of-play Villager.
  deaths(g, { priestRole: 'medium' });
  deaths(g);
  execute(g, host, { action: 'dawn' }, after(g));
  assert.equal(P(g, 4).alive, true);
  assert.equal(P(g, 4).role, 'medium');
  assert.deepEqual(g.dawnAnnouncement!.names, ['P6']);
});

void test('the Celestial stops good deaths by day; an executed Celestial fears everyone and makes a Villager drunk', () => {
  const g = game([
    'celestial',
    'astronaut',
    'insomniac',
    'astrophage',
    'grimreaper',
  ]);
  finishNight(g);
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, 2).id,
      override: true,
      reason: 'testing',
    },
    later(),
  );
  assert.match(
    view(g, host, 1, clock).controls.find((c) => c.action === 'resolveDeath')!
      .description,
    /Celestial/,
  );
  deaths(g);
  assert.equal(P(g, 2).alive, true);
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
  finishNight(g);
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, 1).id,
      override: true,
      reason: 'testing',
    },
    later(),
  );
  deaths(g, { celestialDrunk: P(g, 3).id });
  assert.ok(g.players.every((p) => p.poisoned));
  assert.equal(P(g, 3).drunk, true);
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
  assert.ok(
    g.players.every((p) => p.poisoned),
    'fear lasts through the next night',
  );
  finishNight(g);
  toNight(g);
  assert.ok(
    g.players.every((p) => !p.poisoned),
    'fear ends at the following dusk',
  );
  assert.equal(P(g, 3).drunk, true);
});

void test('Grim Reaper marks and reaps on confirmation; the Astrophage ends the day', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'gravedigger',
    'priest',
    'medium',
    'astrophage',
    'grimreaper',
  ]);
  choose(g, 8, { target: P(g, 2).id });
  finishNight(g);
  assert.equal(P(g, 2).marked, true);
  const reaper = { id: P(g, 8).id, host: false };
  assert.ok(
    view(g, reaper, 1, clock).controls.some((c) => c.action === 'reap'),
  );
  assert.throws(
    () => execute(g, reaper, { action: 'reap' }, later()),
    /Confirm/,
  );
  execute(g, reaper, { action: 'reap', confirm: true }, later());
  deaths(g);
  assert.equal(P(g, 2).alive, false);
  assert.equal(P(g, 2).publicAlive, false);
  const astro = { id: P(g, 7).id, host: false };
  execute(g, astro, { action: 'astrophage', confirm: true }, later());
  assert.equal(g.phase, 'night');
  assert.ok(
    g.messages.some((m) => m.to === 'all' && /day ends early/.test(m.text)),
  );
  assert.throws(
    () => execute(g, astro, { action: 'astrophage', confirm: true }, later()),
    /cannot end/,
  );
});

void test('Dreameater: correct guesses die, the third wrong guess kills it and voids that night', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'gravedigger',
    'priest',
    'medium',
    'necromancer',
    'dreameater',
  ]);
  choose(g, 8, {
    guesses: [
      { player: P(g, 1).id, role: 'astronaut' },
      { player: P(g, 2).id, role: 'celestial' },
    ],
  });
  finishNight(g);
  assert.equal(P(g, 1).alive, false);
  assert.equal(P(g, 8).misses, 1);
  toNight(g);
  choose(g, 8, {
    guesses: [
      { player: P(g, 3).id, role: 'celestial' },
      { player: P(g, 4).id, role: 'medium' },
      { player: P(g, 5).id, role: 'astronaut' },
    ],
  });
  finishNight(g);
  assert.equal(P(g, 8).alive, false);
  assert.equal(P(g, 3).alive, true);
  assert.ok(
    view(g, host, 1, clock).hints.includes('No living Horror: good wins.'),
  );
});

void test('Medium opens a private channel, grants a dead player their ability, and hides the channel at dawn', () => {
  const g = game([
    'medium',
    'insomniac',
    'stargazer',
    'prophet',
    'gravedigger',
    'astronaut',
    'necromancer',
    'dreameater',
  ]);
  finishNight(g);
  toNight(g, 2);
  choose(g, 1, { target: P(g, 2).id });
  assert.equal(order(g)[0], 'medium:1');
  resolve(g);
  assert.ok(order(g).includes('insomniac:2'), 'dead Insomniac acts tonight');
  const dead = { id: P(g, 2).id, host: false };
  execute(
    g,
    dead,
    { action: 'chat', to: 'channel', text: 'hello from beyond' },
    later(),
  );
  assert.equal(
    view(g, { id: P(g, 1).id, host: false }, 1, clock).channel?.with,
    'P2',
  );
  assert.ok(
    view(g, { id: P(g, 1).id, host: false }, 1, clock).messages.some(
      (m) => m.text === 'hello from beyond',
    ),
  );
  assert.ok(
    !view(g, { id: P(g, 3).id, host: false }, 1, clock).messages.some(
      (m) => m.text === 'hello from beyond',
    ),
  );
  finishNight(g);
  assert.ok(
    !view(g, { id: P(g, 1).id, host: false }, 1, clock).messages.some(
      (m) => m.text === 'hello from beyond',
    ),
  );
  assert.ok(
    g.log.some((l) => /Medium channel[\s\S]*hello from beyond/.test(l.text)),
  );
});

void test('Priest and Necromancer revive at dawn with switched alignment; the Gravedigger becomes the character', () => {
  const g = game([
    'priest',
    'gravedigger',
    'astronaut',
    'insomniac',
    'stargazer',
    'prophet',
    'necromancer',
    'grimreaper',
  ]);
  finishNight(g);
  toNight(g, 3);
  finishNight(g);
  toNight(g, 4);
  choose(g, 7, { target: P(g, 4).id });
  choose(g, 2, { target: P(g, 3).id });
  assert.deepEqual(order(g).slice(0, 3), [
    'gravedigger:2',
    'priest:1',
    'necromancer:7',
  ]);
  resolve(g);
  resolve(g);
  assert.match(lastMessage(g, 1), /did not use/);
  assert.throws(() => resolve(g), /out-of-play Haunt/);
  resolve(g, { newRole: 'nightmare' });
  finishNight(g);
  assert.equal(P(g, 4).alive, true);
  assert.equal(P(g, 4).role, 'nightmare');
  assert.match(lastMessage(g, 4), /alignment is evil/);
  assert.equal(P(g, 2).role, 'astronaut');
});

void test('a Prophet reveal queues deaths for the night; rewind restores the script state', () => {
  const g = game(EIGHT);
  finishNight(g);
  execute(
    g,
    host,
    { action: 'prophetReveal', player: P(g, 5).id, neighbor: P(g, 4).id },
    later(),
  );
  assert.equal(g.hms!.deathQueue.length, 2);
  assert.equal(pendingDeath(g), null);
  execute(g, host, { action: 'undo' }, later());
  assert.equal(g.hms!.deathQueue.length, 0);
  execute(g, host, { action: 'prophetReveal', player: P(g, 5).id }, later());
  toNight(g);
  finishNight(g);
  assert.equal(P(g, 5).alive, false);
});

// ---------------------------------------------------------------- FEAR-87, FEAR-88

// The standard rows: Villagers (incl. Cursed), Cursed, Haunts, Horrors.
const ROWS: Record<number, number[]> = {
  5: [3, 0, 1, 1],
  7: [5, 1, 1, 1],
  10: [7, 2, 2, 1],
  15: [11, 3, 3, 1],
  18: [13, 3, 4, 1],
};
void test('FEAR-88 AC1: each table size needs its curses, Haunts and Horrors before dealing', () => {
  for (const [n, [villagers, cursed, haunts, horrors]] of Object.entries(
    ROWS,
  )) {
    const g = newGame('HMS', 'Host');
    g.script = 'holyMoonStars';
    g.players = Array.from({ length: Number(n) }, (_, i) =>
      newPlayer('P' + i, i + 1),
    );
    assert.deepEqual(standardCounts(g.script, Number(n)), {
      townsfolk: villagers,
      outsider: 0,
      traveler: 0,
      minion: haunts,
      demon: horrors,
    });
    assert.equal(cursedCount(g), cursed);
    const issues = view(g, host, 1, 1).issues.join(' ');
    assert.match(
      issues,
      new RegExp(
        `Expected ${villagers} Villagers${cursed ? ` \\(${cursed} Cursed\\)` : ''}, ${haunts} Haunts?`,
      ),
    );
    if (Number(n) > 10) continue; // Dealt in full once every role exists.
    execute(g, host, { action: 'randomAssign' }, 1);
    if (cursed) {
      assert.throws(
        () => execute(g, host, { action: 'start' }, 2),
        new RegExp(`Place exactly ${cursed} curses?`),
      );
      // Curse fields are in the start form, one per curse.
      const form = view(g, host, 1, 1).controls.find(
        (c) => c.action === 'start',
      )!;
      assert.equal(
        form.fields.filter((f) => f.key.startsWith('curse_')).length,
        5,
      );
    }
    execute(g, host, { ...storytellerPicks(g), action: 'start' }, 2);
    assert.equal(g.phase, 'night');
    assert.equal(g.players.filter((p) => p.curse).length, cursed);
  }
});

void test('FEAR-87 AC2, FEAR-88 AC2: no Fools or retired roles are offered or dealt', () => {
  const ids = scriptRoles('holyMoonStars').map((r) => r.id);
  assert.ok(!scriptRoles('holyMoonStars').some((r) => r.team === 'outsider'));
  for (const id of [
    'atheist',
    'spirit',
    'mystic',
    'diviner',
    'fateweaver',
    'constellation',
    'zealot',
    'lostsoul',
    'dazed',
    'moonshiner',
  ]) {
    assert.ok(!ids.includes(id), id);
    assert.ok(
      HMS_RETIRED_ROLES.some((r) => r.id === id),
      `${id} still loads`,
    );
  }
  const g = newGame('HMS', 'Host');
  g.script = 'holyMoonStars';
  g.players = Array.from({ length: 8 }, (_, i) => newPlayer('P' + i, i + 1));
  assert.throws(
    () => execute(g, host, { action: 'randomAssign', roles: ['zealot'] }, 1),
    /one unique character/,
  );
  g.players[0].role = g.players[0].shown = 'atheist';
  assert.ok(
    view(g, host, 1, 1).issues.some((i) =>
      /Assign a Divine Celestials character/.test(i),
    ),
  );
});

void test('FEAR-87 AC3, FEAR-88 AC4: a saved table holding retired roles loads and can be finished', () => {
  // Dealt before the roles retired, so the table started with them.
  const g = game(EIGHT);
  [
    'atheist',
    'spirit',
    'mystic',
    'diviner',
    'fateweaver',
    'lostsoul',
    'moonshiner',
    'dreameater',
  ].forEach((r, i) => (g.players[i].role = g.players[i].shown = r));
  g.players[5].acts = 'astrologist';
  g.players[5].drunk = true;
  const saved = savedGame(JSON.stringify(g));
  assert.deepEqual(
    saved.players.map((p) => view(saved, { id: p.id, host: false }, 1, clock)
      .character?.name),
    [
      'Atheist',
      'Spirit',
      'Mystic',
      'Diviner',
      'Fateweaver',
      'Lost Soul',
      'Moonshiner',
      'Dreameater',
    ],
  );
  assert.equal(view(saved, host, 1, clock).scriptName, 'Divine Celestials');
  finishNight(saved);
  execute(
    saved,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    saved,
    host,
    { action: 'execute', target: P(saved, 8).id, override: true },
    later(),
  );
  while (pendingDeath(saved)) deaths(saved);
  execute(
    saved,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
  assert.equal(saved.phase, 'ended');
  assert.match(saved.winner, /Good/);
});

void test('FEAR-87 AC4: no player-facing Divine Celestials text says poison', () => {
  const g = game(EIGHT);
  for (const p of g.players) p.poisoned = true;
  const text = JSON.stringify([
    view(g, host, 1, clock),
    ...g.players.map((p) => view(g, { id: p.id, host: false }, 1, clock)),
    scriptRoles('holyMoonStars'),
  ]);
  assert.doesNotMatch(text.replace(/"poison[A-Za-z]*"/g, ''), /poison/i);
});

void test('FEAR-88 AC3: the Drunk curse impairs the ability all game', () => {
  const g = game(
    ['astronaut', 'insomniac', 'stargazer', 'astrophage', 'miasma'],
    { 0: 'drunk' },
  );
  const astronaut = view(g, { id: P(g, 1).id, host: false }, 1, clock);
  assert.equal(astronaut.character?.curse, null, 'Drunk is hidden');
  while (tasks(g).find((t) => !t.done)!.role !== 'astronaut') step(g);
  const form = view(g, host, 1, clock).controls.find(
    (c) => c.action === 'night',
  )!;
  assert.match(form.description, /Drunk curse/);
  assert.equal(
    view(g, host, 1, clock).nightConfirmation?.impaired,
    true,
  );
});

void test('FEAR-88 AC3: a dead Vengeful player declares; a Good target dies, an Evil one survives publicly', () => {
  const g = game(
    ['astronaut', 'insomniac', 'stargazer', 'prophet', 'astrophage', 'miasma'],
    { 0: 'vengeful', 1: 'vengeful' },
  );
  assert.equal(
    view(g, { id: P(g, 1).id, host: false }, 1, clock).character?.curse?.id,
    'vengeful',
  );
  finishNight(g);
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    { action: 'execute', target: P(g, 1).id, override: true },
    later(),
  );
  deaths(g);
  const me = { id: P(g, 1).id, host: false };
  assert.ok(
    view(g, me, 1, clock).controls.some((c) => c.action === 'hagDeclare'),
  );
  execute(g, me, { action: 'hagDeclare', target: P(g, 5).id }, later());
  assert.ok(P(g, 5).alive, 'an Evil target survives');
  assert.ok(
    g.log.some((l) => l.public && /survives P1/.test(l.text)),
    'in public view',
  );
  assert.ok(
    !view(g, me, 1, clock).controls.some((c) => c.action === 'hagDeclare'),
    'one declaration',
  );
  // A second Vengeful player, killed, takes a Good player with them.
  P(g, 2).alive = false;
  g.hms!.hag![P(g, 2).id] = true;
  execute(
    g,
    { id: P(g, 2).id, host: false },
    { action: 'hagDeclare', target: P(g, 3).id },
    later(),
  );
  deaths(g);
  assert.equal(P(g, 3).alive, false);
});

void test('FEAR-88 AC3: a Sinful Villager registers as Evil to Divine Celestials checks', () => {
  const g = game(
    ['astronaut', 'insomniac', 'stargazer', 'prophet', 'astrophage', 'miasma'],
    { 1: 'sinful' },
  );
  assert.equal(
    view(g, { id: P(g, 2).id, host: false }, 1, clock).character?.curse,
    null,
    'Sinful is hidden',
  );
  while (tasks(g).find((t) => !t.done)!.role !== 'astronaut') step(g);
  resolve(g);
  assert.match(lastMessage(g, 1), /nearest evil player is 1 seat /);
});

void test('FEAR-88 AC3: a Fractured player learns both roles and is told each night which one they have', () => {
  const g = game(
    ['astronaut', 'insomniac', 'medium', 'prophet', 'astrophage', 'miasma'],
    { 0: 'fractured' },
    'stargazer',
  );
  const v = view(g, { id: P(g, 1).id, host: false }, 1, clock);
  assert.equal(v.character?.name, 'Astronaut or Stargazer');
  assert.equal(order(g)[0], 'fractured:1');
  // No choice until the Storyteller tells them tonight's role.
  assert.equal(nightChoiceTask(g, P(g, 1).id), null);
  resolve(g, { role: 'stargazer' });
  assert.match(lastMessage(g, 1), /Tonight you have the Stargazer/);
  assert.ok(order(g).includes('stargazer:1'));
  assert.ok(!order(g).includes('astronaut:1'));
  assert.equal(nightChoiceTask(g, P(g, 1).id)!.role, 'stargazer');
  choose(g, 1, { target: P(g, 3).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'stargazer') step(g);
  // The role they were not dealt works like fear.
  assert.equal(view(g, host, 1, clock).nightConfirmation?.impaired, true);
  finishNight(g);
  assert.equal(P(g, 1).fracturedTonight, undefined);
});

void test('FEAR-88 AC3: an Amnesiac gets generic prompts and raw results', () => {
  const g = game(
    ['stargazer', 'astronaut', 'insomniac', 'prophet', 'astrophage', 'miasma'],
    { 0: 'amnesiac', 1: 'amnesiac' },
  );
  const v = view(g, { id: P(g, 1).id, host: false }, 1, clock);
  assert.equal(v.character?.name, 'Unknown role');
  assert.equal(v.nightChoice?.label, 'Choose a player');
  assert.equal(v.nightChoice?.task, 'choice');
  while (tasks(g).find((t) => !t.done)!.role !== 'astronaut') step(g);
  resolve(g);
  assert.equal(lastMessage(g, 2), '2');
});
