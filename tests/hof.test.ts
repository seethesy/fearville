import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  HOF_ROLES,
  HMS_ROLES,
  HOF_COUNTS,
  TEAM_ORDER,
  role,
  curseDef,
  type Game,
} from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { deriveResult } from '../lib/social/derive.ts';
import { ROLE_TIPS, roleTips } from '../lib/game/role-tips.ts';
import {
  dealRoles,
  startForm,
  storytellerPicks,
  fillRequiredPicks,
} from './setup-picks.ts';
import { healthy } from '../lib/game/engine/shared.ts';
import { hofCharacterText, isHof } from '../lib/game/hof.ts';
import { hofNightAnswer } from '../lib/game/hof-view/answers.ts';
import { splitGame } from '../lib/game/parts.ts';
import { loadStored } from '../lib/game/part-store.ts';
import { settled } from './night-answer.ts';
import { nightOrWinner } from './end-day.ts';
import { tonightPicks } from '../lib/staging/fixtures.ts';

const host = { id: 'host', host: true };
let clock = 0;
const later = () => (clock += 1000);
const after = (g: Game) =>
  (clock = Math.max(clock, g.nightChoiceDeadline ?? 0) + 1000);

// Seat order follows the role list; seat n is P<n>.
function game(roles: string[], extra: Record<string, unknown> = {}) {
  const g = deal(roles, extra);
  // Keep Guardian wards predictable: the first evil player.
  for (const p of g.players.filter((p) => p.role === 'guardian'))
    p.charge = g.players.find((q) =>
      ['minion', 'demon'].includes(role(q.role)!.team),
    )!.id;
  return g;
}
function deal(roles: string[], extra: Record<string, unknown> = {}) {
  clock = 0;
  const g = newGame('HOF', 'Host');
  // Standard seats 10 and has no Plus-only roles.
  g.script =
    roles.length > 10 || roles.some((r) => role(r)?.plus)
      ? 'horrorsPlus'
      : 'horrors';
  // Plus deals 8 or more: extra seats are unused Villagers after the list.
  if (g.script === 'horrorsPlus')
    for (const extra of ['mortician', 'teacher', 'hoflibrarian', 'hunter'])
      if (roles.length < 8 && !roles.includes(extra)) roles = [...roles, extra];
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  g.bluffs = [];
  fillRequiredPicks(g);
  execute(g, host, { action: 'start', override: true, ...extra }, later());
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
const as = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const order = (g: Game) =>
  tasks(g).map(
    (t) =>
      t.key.split(':')[0] +
      (t.player ? ':' + g.players.find((p) => p.id === t.player)!.seat : ''),
  );
function choose(g: Game, seat: number, c: Record<string, unknown>) {
  const p = P(g, seat);
  const t = nightChoiceTask(g, p.id);
  assert.ok(t, `seat ${seat} has a night choice`);
  return execute(
    g,
    as(g, seat),
    { action: 'nightChoice', task: t.key, round: t.round, ...c },
    clock,
  );
}
// Confirms the current night task with the form's defaults plus overrides.
function resolve(g: Game, c: Record<string, unknown> = {}) {
  const t = tasks(g).find((t) => !t.done)!;
  assert.ok(t, 'a night task remains');
  const control = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'night',
  )!;
  assert.ok(control, 'a night control is offered');
  const base: Record<string, unknown> = Object.fromEntries(
    control.fields.map((f) => [f.key, f.value ?? '']),
  );
  // Fill targets for players who did not choose, as a Storyteller would.
  const others = g.players.filter((p) => p.alive && p.id !== t.player);
  ['target', 'target2'].forEach((k, i) => {
    if (k in base && !base[k] && !c[k])
      base[k] =
        t.role === 'mortician' ? g.hms!.nightStartDead[0] : others[i].id;
  });
  return execute(
    g,
    host,
    settled(
      g,
      {
        ...base,
        choiceId: g.nightChoices?.[t.key]?.id ?? '',
        ...c,
        action: 'night',
        task: t.key,
      },
      clock,
    ),
    after(g),
  );
}
// Resolves pending deaths with the form's defaults plus overrides.
function settle(g: Game, c: Record<string, unknown> = {}) {
  const out: string[] = [];
  for (let d = pendingDeath(g); d; d = pendingDeath(g)) {
    if (d.bodyguard && d.bodyguard.decision === undefined) {
      execute(
        g,
        as(g, g.players.findIndex((p) => p.id === d.bodyguard!.player) + 1),
        {
          action: c.bodyguardAccept ? 'bodyguardAccept' : 'bodyguardDecline',
          death: d.id,
        },
        later(),
      );
      continue;
    }
    const control = view(g, host, 1, clock).controls.find(
      (x) => x.action === 'resolveDeath',
    )!;
    const base = Object.fromEntries(
      control.fields.map((f) => [f.key, f.value ?? '']),
    );
    out.push(
      execute(
        g,
        host,
        { ...base, ...c, action: 'resolveDeath', death: d.id },
        later(),
      ),
    );
  }
  return out;
}
function runNight(
  g: Game,
  c: Record<string, Record<string, unknown>> = {},
  deaths: Record<string, unknown> = {},
) {
  for (let i = 0; i < 40; i++) {
    settle(g, deaths);
    const t = tasks(g).find((t) => !t.done);
    if (!t) break;
    // Attacks nobody chose are skipped rather than invented.
    if (
      ['monster', 'wraith', 'basilisk', 'mortician', 'doctor'].includes(
        t.role,
      ) &&
      !g.nightChoices?.[t.key] &&
      !c[t.role]
    )
      execute(g, host, { action: 'nightSkip' }, after(g));
    else resolve(g, c[t.role] ?? {});
  }
  settle(g, deaths);
}
function dawn(g: Game) {
  runNight(g);
  execute(g, host, { action: 'dawn' }, later());
}
function toNight(g: Game, picks: Record<string, unknown> = tonightPicks(g)) {
  g.phase = 'dayReview';
  execute(g, host, { action: 'finishDay', ...picks }, later());
}

const NINE = [
  'doctor', // 1
  'watchman', // 2
  'basilisk', // 3
  'monster', // 4
  'detective', // 5
  'judge', // 6
  'hunter', // 7
  'guardian', // 8
  'carpenter', // 9
];

void test('every Horrors of Fearville role is unique and counts match the script', () => {
  assert.equal(new Set(HOF_ROLES.map((r) => r.id)).size, HOF_ROLES.length);
  assert.equal(role('hoflibrarian')?.name, 'Librarian');
  assert.match(
    role('vigilante')!.description,
    /^Once per game, during the day/,
  );
  // No Fools; cursed Villagers are a sub-count of the Villagers.
  assert.ok(!HOF_ROLES.some((r) => r.team === 'outsider'));
  for (let n = 5; n <= 20; n++) {
    const [villagers, cursed, travelers, haunts, horrors] = HOF_COUNTS[n];
    assert.equal(villagers + travelers + haunts + horrors, n, `${n} players`);
    assert.ok(cursed <= villagers && cursed <= 5, `${n} players, cursed`);
    if (n > 18) continue; // Plus rows need the Plus roster.
    for (const [t, c] of [
      ['townsfolk', villagers],
      ['traveler', travelers],
      ['minion', haunts],
      ['demon', horrors],
    ] as const)
      assert.ok(
        HOF_ROLES.filter((r) => r.team === t).length >= c,
        `${n} players, ${t}`,
      );
  }
});

void test('tips cover both scripts and the player receives only their perceived role', () => {
  for (const r of HOF_ROLES) assert.ok(ROLE_TIPS.horrors[r.id]?.length, r.id);
  for (const r of HMS_ROLES)
    assert.ok(ROLE_TIPS.holyMoonStars[r.id]?.length, r.id);
  for (const id of ['vengeful', 'fractured', 'amnesiac'])
    assert.equal(ROLE_TIPS.horrors[id]?.length, 2, id);
  for (const id of [
    'drunk',
    'hag',
    'lostwanderer',
    'bodyguard',
    'psychic',
    'sheriff',
    'researcher',
  ])
    assert.equal(ROLE_TIPS.horrors[id], undefined, id);
  const g = game(['doctor', 'judge', 'detective', 'basilisk', 'monster']);
  P(g, 1).curse = 'drunk';
  const shown = view(g, as(g, 1), 1, clock);
  assert.deepEqual(shown.character?.tips, roleTips('horrors', 'doctor'));
  P(g, 1).shown = 'detective';
  assert.deepEqual(
    view(g, as(g, 1), 2, clock).character?.tips,
    roleTips('horrors', 'detective'),
    'tips change with the role the player is told',
  );
});

void test('the Storyteller must choose the Executioner’s target and the Guardian’s ward', () => {
  const g = newGame('PICK', 'Host');
  g.script = 'horrorsPlus';
  g.players = [
    'doctor',
    'watchman',
    'carpenter',
    'apothecary',
    'judge',
    'executioner', // 6
    'guardian', // 7
    'basilisk',
    'monster', // 9
  ].map((r, i) => ({ ...newPlayer('P' + (i + 1), i + 1), role: r, shown: r }));
  g.roleDistribution = {
    townsfolk: 5,
    outsider: 0,
    traveler: 2,
    minion: 1,
    demon: 1,
  };
  g.cursed = 0;
  const bluffs = {
    bluff1: 'hoflibrarian',
    bluff2: 'mortician',
    bluff3: 'tracker',
  };
  const [exec, guard, horror] = [P(g, 6), P(g, 7), P(g, 9)];
  g.bluffs = Object.values(bluffs);
  const start = (picks: Record<string, string>) =>
    execute(g, host, { action: 'start', ...bluffs, ...picks }, later());
  // No target or ward is preselected, and the form names what is missing.
  const form = startForm(g);
  for (const p of [exec, guard]) {
    const field = form.fields.find((f) => f.key === 'charge_' + p.id)!;
    assert.equal(field.value, '');
    assert.ok(field.required);
    // They are listed but greyed out, with the reason: the Horror
    // as a soft rule (the override unlocks it), themself as a hard one.
    const option = (id: string) => field.options!.find((o) => o.value === id)!;
    assert.equal(option(horror.id).disabled, true);
    assert.equal(option(horror.id).soft, true);
    assert.match(option(horror.id).reason!, /P9 is the Horror/);
    assert.equal(option(p.id).disabled, true);
    assert.equal(option(p.id).soft, undefined);
    assert.match(option(p.id).reason!, /can’t be their own/);
    assert.ok(!option(P(g, 1).id).disabled);
  }
  assert.deepEqual(view(g, host, 1, 1).issues, [
    'Choose a target for P6 (Executioner).',
    'Choose a ward for P7 (Guardian).',
  ]);
  assert.match(form.description, /Choose a target for P6 \(Executioner\)/);
  assert.throws(() => start({}), /Choose a target for P6/);
  assert.throws(
    () => start({ ['charge_' + exec.id]: P(g, 1).id }),
    /Choose a ward for P7/,
  );
  // Never the Horror (without the override), never the role holder.
  for (const [p, bad, reason] of [
    [exec, horror, /P9 is the Horror\. The Executioner’s target is never/],
    [exec, exec, /P6 is the Executioner and can’t be their own target/],
    [guard, horror, /P9 is the Horror\. The Guardian’s ward is never/],
    [guard, guard, /P7 is the Guardian and can’t be their own ward/],
  ] as const)
    assert.throws(
      () =>
        start({
          ['charge_' + exec.id]: P(g, 1).id,
          ['charge_' + guard.id]: P(g, 2).id,
          ['charge_' + p.id]: bad.id,
        }),
      reason,
    );
  start({
    ['charge_' + exec.id]: P(g, 1).id,
    ['charge_' + guard.id]: P(g, 2).id,
  });
  assert.equal(g.phase, 'night');
  assert.equal(exec.charge, P(g, 1).id);
  assert.equal(guard.charge, P(g, 2).id);
});

void test('a shuffled role set deals valid setups for 5–18 players', () => {
  for (let n = 5; n <= 18; n++)
    for (let k = 0; k < 10; k++) {
      const g = newGame('HOF', 'Host');
      g.script = n > 10 ? 'horrorsPlus' : 'horrors';
      g.assignmentSeed = `seed-${n}-${k}`;
      g.players = Array.from({ length: n }, (_, i) =>
        newPlayer('P' + i, i + 1),
      );
      // A fixed role set (a preset or the roster rotated by k),
      // shuffled onto the seats.
      dealRoles(g, 1, k);
      // The deal leaves bluffs, targets and wards to the Storyteller.
      const charged = g.players.filter((p) =>
        ['executioner', 'guardian'].includes(p.role),
      );
      const issues = view(g, host, 1, 1).issues;
      assert.deepEqual(g.bluffs, []);
      assert.ok(charged.every((p) => !p.charge));
      // Curses and the Detective's Sinful Villager are picks too.
      const cursed = HOF_COUNTS[n][1];
      const detective = g.players.some((p) => p.role === 'detective');
      assert.ok(g.players.every((p) => !p.curse) && !g.redHerring);
      assert.equal(
        issues.length,
        (n >= 7 ? 1 : 0) +
          charged.length +
          (cursed ? 1 : 0) +
          (detective ? 1 : 0),
        `${n} players, seed ${k}: ${issues.join(' ')}`,
      );
      for (const p of charged)
        assert.ok(
          issues.some((i) => i.includes(p.name)),
          `${n} players, seed ${k}`,
        );
      const counts = TEAM_ORDER.map(
        (t) => g.players.filter((p) => role(p.role)?.team === t).length,
      );
      const [v, , tr, h, d] = HOF_COUNTS[n];
      assert.deepEqual(counts, [v, 0, tr, h, d]);
      const form = startForm(g).fields;
      assert.ok(
        form
          .filter((f) => /^(bluff|charge_)/.test(f.key))
          .every((f) => f.value === ''),
        'no bluff, target or ward is preselected',
      );
      if (issues.length)
        assert.throws(
          () => execute(g, host, { action: 'start' }, 2),
          /Horror masks|Choose a (target|ward)|curse|Sinful/,
        );
      const values = storytellerPicks(g);
      execute(g, host, { ...values, action: 'start' }, 2);
      assert.equal(g.players.filter((p) => p.curse).length, cursed);
      for (const p of g.players.filter((p) =>
        ['executioner', 'guardian'].includes(p.role),
      )) {
        assert.ok(p.charge && p.charge !== p.id);
        if (p.role === 'executioner')
          assert.notEqual(
            role(P(g, g.players.findIndex((q) => q.id === p.charge) + 1).role)
              ?.team,
            'demon',
          );
      }
    }
});

void test('each script deals its largest table: Standard 10, Plus 20', () => {
  for (const [script, n] of [
    ['holyMoonStars', 10],
    ['celestialsPlus', 20],
    ['horrorsPlus', 20],
    ['horrors', 10],
  ] as const) {
    const g = newGame('BIG', 'Host');
    g.script = script;
    g.players = Array.from({ length: n }, (_, i) => newPlayer('P' + i, i + 1));
    dealRoles(g, 1);
    execute(g, host, { ...storytellerPicks(g), action: 'start' }, 2);
    assert.equal(g.phase, 'night', script);
  }
});

void test('night order follows the Horrors of Fearville sheet', () => {
  const g = game([
    'carpenter',
    'hoflibrarian',
    'teacher',
    'apothecary',
    'detective',
    'judge',
    'hunter',
    'basilisk',
    'sphinx',
    'wraith',
    'doctor',
    'watchman',
    'tracker',
    'mortician',
  ]);
  // The Carpenter joins the starting roles; the Lamplighter resolves after
  // fear is applied and the Tracker after every other visit.
  assert.deepEqual(order(g), [
    'minioninfo',
    'demoninfo',
    'basilisk:8',
    'hoflibrarian:2',
    'teacher:3',
    'carpenter:1',
    'detective:5',
    'judge:6',
    'apothecary:4',
  ]);
  dawn(g);
  toNight(g);
  assert.deepEqual(order(g), [
    'basilisk:8',
    'doctor:11',
    'wraith:10',
    'detective:5',
    'judge:6',
    'apothecary:4',
    'watchman:12',
    'tracker:13',
  ]);
});

void test('the Doctor saves the Monster’s victim; the Watchman sees both visitors', () => {
  const g = game(NINE);
  dawn(g);
  toNight(g);
  choose(g, 1, { target: P(g, 5).id }); // Doctor saves the Detective
  choose(g, 4, { target: P(g, 5).id, fearTarget: P(g, 6).id }); // Monster attacks the Detective
  choose(g, 2, { target: P(g, 5).id }); // Watchman watches the Detective
  choose(g, 3, { target: P(g, 6).id }); // Basilisk fears the Judge
  runNight(g);
  assert.ok(P(g, 5).alive, 'the save prevents the kill');
  assert.notEqual(
    P(g, 6).fearNight,
    g.night + 1,
    'a saved target causes no Monster fear',
  );
  assert.ok(
    !g.messages.some(
      (m) => m.to === P(g, 9).id && /will die tonight/.test(m.text),
    ),
  );
  const watch = g.messages.filter((m) => m.to === P(g, 2).id).at(-1)!.text;
  assert.match(watch, /P1/);
  assert.match(watch, /P4/);
});

void test('a feared Doctor fails to save; the Monster’s victim dies and a neighbor is feared next night', () => {
  const g = game(NINE);
  dawn(g);
  toNight(g);
  choose(g, 3, { target: P(g, 1).id }); // Basilisk fears the Doctor
  choose(g, 1, { target: P(g, 5).id });
  choose(g, 4, { target: P(g, 5).id });
  runNight(g, {}, { monsterFear: P(g, 6).id });
  assert.ok(P(g, 1).feared);
  assert.equal(P(g, 5).alive, false);
  const neighbor = P(g, 6);
  assert.equal(
    neighbor.fearNight,
    g.night + 1,
    'the neighbor the Storyteller picked is feared',
  );
  execute(g, host, { action: 'dawn' }, later());
  assert.equal(P(g, 1).feared, false, 'fear ends at dawn');
  toNight(g);
  assert.equal(neighbor.feared, true);
});

void test('the Monster picks only a victim; the Storyteller must pick a living neighbor to fear', () => {
  const g = game(NINE.slice(0, 8));
  dawn(g);
  toNight(g);
  const prompt = view(g, as(g, 4), 1, clock).nightChoice!;
  assert.equal(prompt.fearOptions, null, 'the prompt asks only for a victim');
  choose(g, 4, { target: P(g, 5).id, fearTarget: P(g, 6).id });
  assert.ok(
    !g.nightChoices?.['monster:' + P(g, 4).id]?.fearTarget,
    'the Monster cannot choose the neighbor',
  );
  // Run the night up to the Monster's queued death.
  for (let i = 0; i < 40 && !pendingDeath(g); i++) {
    const t = tasks(g).find((t) => !t.done)!;
    if (['basilisk', 'doctor'].includes(t.role) && !g.nightChoices?.[t.key])
      execute(g, host, { action: 'nightSkip' }, after(g));
    else resolve(g);
  }
  const control = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'resolveDeath',
  )!;
  const fear = control.fields.find((f) => f.key === 'monsterFear')!;
  assert.ok(fear.required, 'the Storyteller must pick');
  assert.equal(fear.value, '', 'nothing is preselected');
  assert.deepEqual(
    fear.options!.map((o) => o.value).filter(Boolean),
    [P(g, 6).id, P(g, 4).id],
    'only the victim’s living neighbors',
  );
  const d = pendingDeath(g)!.id;
  assert.throws(
    () => execute(g, host, { action: 'resolveDeath', death: d }, later()),
    /living neighbors/,
  );
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'resolveDeath', death: d, monsterFear: P(g, 8).id },
        later(),
      ),
    /living neighbors/,
  );
  execute(
    g,
    host,
    { action: 'resolveDeath', death: d, monsterFear: P(g, 4).id },
    later(),
  );
  assert.equal(P(g, 5).alive, false);
  assert.equal(P(g, 4).fearNight, g.night + 1);
  assert.notEqual(P(g, 6).fearNight, g.night + 1);
});

void test('a table saved with a retired Bodyguard, Psychic, Sheriff or Researcher still loads and resolves', () => {
  const g = game(NINE);
  // All four are retired; a table saved mid-game keeps them.
  P(g, 2).role = P(g, 2).shown = 'psychic';
  P(g, 7).role = P(g, 7).shown = 'sheriff';
  P(g, 8).role = P(g, 8).shown = 'researcher';
  P(g, 9).role = P(g, 9).shown = 'bodyguard';
  const { core, parts } = splitGame(g);
  const { game: loaded } = loadStored({
    state: core,
    version: 1,
    created: 0,
    parts: JSON.stringify([...parts].map(([k, v]) => [k, 1, v])),
  });
  assert.equal(loaded.players[8].role, 'bodyguard');
  assert.equal(
    view(loaded, as(loaded, 2), 1, clock).character?.name,
    'Psychic',
  );
  assert.ok(order(loaded).includes('sheriff:7'));
  assert.ok(order(loaded).includes('psychic:2'));
  dawn(loaded);
  assert.match(
    loaded.messages.filter((m) => m.to === P(loaded, 7).id).at(-1)!.text,
    /is the Basilisk/,
    'the Sheriff still learns a Haunt',
  );
  assert.ok(
    view(loaded, as(loaded, 8), 1, clock).controls.some(
      (c) => c.action === 'researcherDeclare',
    ),
    'the Researcher can still declare',
  );
  toNight(loaded);
  choose(loaded, 4, { target: P(loaded, 6).id });
  runNight(
    loaded,
    { psychic: { target: P(loaded, 3).id } },
    { bodyguardAccept: true },
  );
  assert.ok(P(loaded, 6).alive, 'the Bodyguard took the death');
  assert.equal(P(loaded, 9).alive, false);
});

void test('the Guardian dies in place of their ward, even when executed', () => {
  const g = game(NINE, { ['charge_' + 'x']: '' });
  const guardian = P(g, 8);
  guardian.charge = P(g, 6).id;
  dawn(g);
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  execute(g, host, { action: 'execute', target: P(g, 6).id }, later());
  settle(g);
  assert.ok(P(g, 6).alive);
  assert.equal(guardian.alive, false);
});

void test('the Guardian dies in place of their ward at night', () => {
  const g = game(NINE);
  const guardian = P(g, 8);
  guardian.charge = P(g, 6).id;
  dawn(g);
  toNight(g);
  choose(g, 4, { target: P(g, 6).id });
  runNight(g);
  assert.ok(P(g, 6).alive);
  assert.equal(guardian.alive, false);
  assert.ok(!P(g, 5).fearNight && !P(g, 7).fearNight, 'the ward did not die');
});

void test('a table saved with the role id sphinx loads and shows the Nightstalker', () => {
  const g = game(['sphinx', 'doctor', 'watchman', 'judge', 'monster']);
  const { core, parts } = splitGame(g);
  const { game: loaded } = loadStored({
    state: core,
    version: 1,
    created: 0,
    parts: JSON.stringify([...parts].map(([k, v]) => [k, 1, v])),
  });
  assert.equal(loaded.players[0].role, 'sphinx');
  assert.equal(role('sphinx')?.name, 'Nightstalker');
  const mine = view(loaded, as(loaded, 1), 1, clock);
  assert.equal(mine.character?.name, 'Nightstalker');
  assert.equal(mine.glimpse?.entries[0].role, 'Nightstalker');
  assert.deepEqual(roleTips('horrors', 'sphinx'), ROLE_TIPS.horrors.sphinx);
  const host = JSON.stringify(
    view(loaded, { id: 'host', host: true }, 1, clock),
  );
  assert.doesNotMatch(host, /Sphinx/, 'the Storyteller never sees “Sphinx”');
  assert.doesNotMatch(JSON.stringify(mine), /Sphinx/);
  assert.ok(!HOF_ROLES.some((r) => /Sphinx/.test(r.name + r.description)));
});

void test('a hidden Wraith is not seen by the Watchman or the Mortician', () => {
  const g = game([
    'watchman',
    'mortician',
    'basilisk',
    'wraith',
    'judge',
    'doctor',
    'detective',
  ]);
  dawn(g);
  toNight(g);
  choose(g, 4, { target: P(g, 5).id, flag: true });
  choose(g, 1, { target: P(g, 5).id });
  runNight(g);
  assert.equal(P(g, 5).alive, false);
  assert.match(
    g.messages.filter((m) => m.to === P(g, 1).id).at(-1)!.text,
    /Nobody visited P5/,
  );
  execute(g, host, { action: 'dawn' }, later());
  toNight(g);
  choose(g, 2, { target: P(g, 5).id });
  runNight(g);
  const text = g.messages.filter((m) => m.to === P(g, 2).id).at(-1)!.text;
  assert.match(text, /Watchman/);
  assert.doesNotMatch(text, /Wraith/);
  assert.ok(!P(g, 2).used, 'the Mortician is not once per game');
});

void test('the Mortician acts every night after the first, never learns a name', () => {
  const g = game([
    'mortician',
    'watchman',
    'basilisk',
    'monster',
    'judge',
    'doctor',
    'detective',
  ]);
  assert.ok(!order(g).some((t) => t.startsWith('mortician')), 'not night 1');
  dawn(g);
  toNight(g);
  assert.ok(
    !order(g).some((t) => t.startsWith('mortician')),
    'no task while nobody is dead',
  );
  // The Basilisk fears the Watchman, who still visits the Judge with the
  // Detective; then the Monster kills the Judge.
  choose(g, 3, { target: P(g, 2).id });
  choose(g, 2, { target: P(g, 5).id });
  choose(g, 6, { target: P(g, 1).id });
  choose(g, 4, { target: P(g, 5).id });
  choose(g, 7, { target: P(g, 5).id, target2: P(g, 4).id });
  runNight(g, {}, { monsterFear: P(g, 6).id });
  assert.equal(P(g, 5).alive, false);
  assert.ok(P(g, 2).feared);
  execute(g, host, { action: 'dawn' }, later());
  for (let night = 0; night < 2; night++) {
    toNight(g);
    assert.ok(order(g).includes('mortician:1'), `night ${g.night}`);
    const prompt = view(g, as(g, 1), 1, clock).nightChoice!;
    assert.equal(prompt.optional, true, 'the Mortician may pass');
    assert.deepEqual(
      prompt.options.filter((o) => o.eligible).map((o) => o.id),
      [P(g, 5).id],
      'only dead players',
    );
    choose(g, 1, { target: P(g, 5).id });
    runNight(g, { mortician: { name: P(g, 4).id } });
    const text = g.messages.filter((m) => m.to === P(g, 1).id).at(-1)!.text;
    assert.match(text, /Roles that visited P5 this game: /);
    for (const r of ['Watchman', 'Monster', 'Detective'])
      assert.match(text, new RegExp(r), 'feared visitors still count');
    assert.doesNotMatch(text, /P2|P3|P4|P7|One of their visitors/);
    assert.ok(!P(g, 1).used);
    execute(g, host, { action: 'dawn' }, later());
  }
  // The Mortician may pass, from the phone or on the Storyteller's form.
  toNight(g);
  choose(g, 1, { pass: true });
  assert.equal(g.nightChoices![`mortician:${P(g, 1).id}`].pass, true);
  while (tasks(g).find((t) => !t.done)?.role !== 'mortician')
    execute(g, host, { action: 'nightSkip' }, after(g));
  resolve(g, {
    target: '',
    choiceId: g.nightChoices![`mortician:${P(g, 1).id}`].id,
  });
  assert.equal(
    g.messages.filter((m) => m.to === P(g, 1).id).at(-1)!.text,
    'You did not use your ability tonight.',
  );
});

void test('an unset script is Horrors of Fearville', () => {
  const g = game(NINE);
  delete g.script;
  assert.equal(isHof(g), true);
});

void test('the Judge visits two other players; Good and a Traveler differ', () => {
  const g = game(NINE);
  const prompt = view(g, as(g, 6), 1, clock).nightChoice!;
  assert.equal(
    prompt.options.find((o) => o.id === P(g, 6).id)?.eligible,
    false,
  );
  assert.throws(
    () => choose(g, 6, { target: P(g, 6).id, target2: P(g, 1).id }),
    /eligible/,
  );
  choose(g, 6, { target: P(g, 2).id, target2: P(g, 8).id });
  for (let t = tasks(g).find((t) => !t.done); t?.role !== 'judge';) {
    if (t!.role === 'basilisk')
      execute(g, host, { action: 'nightSkip' }, after(g));
    else resolve(g);
    t = tasks(g).find((t) => !t.done);
  }
  assert.throws(
    () =>
      resolve(g, { target: P(g, 6).id, target2: P(g, 1).id, override: true }),
    /two other players/,
  );
  runNight(g);
  assert.match(
    g.messages.filter((m) => m.to === P(g, 6).id).at(-1)!.text,
    /P2 and P8 are different alignments/,
  );
});

void test('the Detective’s Sinful Villager and the Judge’s neutral Travelers', () => {
  const g = game(NINE);
  g.redHerring = P(g, 2).id;
  choose(g, 5, { target: P(g, 2).id, target2: P(g, 6).id });
  choose(g, 6, { target: P(g, 1).id, target2: P(g, 8).id });
  runNight(g);
  const detective = g.messages.filter((m) => m.to === P(g, 5).id).at(-1)!.text;
  assert.match(detective, /Yes/);
  const judge = g.messages.filter((m) => m.to === P(g, 6).id).at(-1)!.text;
  assert.match(judge, /different alignments/, 'a Traveler is neutral');
  assert.match(
    g.messages.find((m) => m.to === P(g, 8).id)!.text,
    /alignment is neutral/,
  );
  assert.equal(view(g, as(g, 8), 1, clock).character?.alignment, 'neutral');
});

void test('the Vigilante declares once by day; the Storyteller rules', () => {
  const g = game([
    'vigilante',
    'doctor',
    'watchman',
    'basilisk',
    'monster',
    'judge',
  ]);
  assert.ok(
    !view(g, as(g, 1), 1, clock).controls.some(
      (c) => c.action === 'vigilanteDeclare',
    ),
    'not at night',
  );
  dawn(g);
  execute(
    g,
    as(g, 1),
    { action: 'vigilanteDeclare', target: P(g, 5).id, confirm: true },
    later(),
  );
  assert.equal(
    g.messages.at(-1)!.text,
    'P1 declares: I am the Vigilante, and I kill P5.',
  );
  assert.ok(P(g, 1).used);
  execute(g, host, { action: 'ruleClaim' }, later());
  settle(g);
  assert.equal(P(g, 5).alive, false);
  assert.equal(
    view(g, as(g, 1), 1, clock).controls.find(
      (c) => c.action === 'vigilanteDeclare',
    )?.reason,
    'You have already declared this.',
  );
});

void test('a declaration kills whatever side its target is on, and only its maker’s view keeps it, for the day', () => {
  const g = game([
    'vigilante',
    'doctor',
    'watchman',
    'basilisk',
    'monster',
    'judge',
  ]);
  dawn(g);
  const own = (n: number) => view(g, as(g, n), 1, clock).ownDeclaration;
  assert.equal(own(1), null);
  const target = P(g, 4);
  execute(
    g,
    as(g, 1),
    { action: 'vigilanteDeclare', target: target.id, confirm: true },
    later(),
  );
  assert.deepEqual(own(1), { what: 'kill', target: target.name });
  assert.equal(own(2), null);
  execute(g, host, { action: 'ruleClaim' }, later());
  settle(g);
  assert.equal(target.alive, false, 'an Evil target dies too');
  assert.deepEqual(own(1), { what: 'kill', target: target.name });
  g.phase = 'night';
  assert.equal(own(1), null);
  g.phase = 'discovery';
  g.day += 1;
  assert.equal(own(1), null, 'a new day starts without it');
});

void test('Drifter and Executioner wins are added to the team result', () => {
  const g = game([
    'jester',
    'executioner',
    'doctor',
    'watchman',
    'basilisk',
    'monster',
    'judge',
  ]);
  // The Drifter is retired; a table saved mid-game with one still plays.
  P(g, 1).role = P(g, 1).shown = 'drifter';
  const exec = P(g, 2);
  exec.charge = P(g, 4).id;
  dawn(g);
  P(g, 2).alive = false;
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  execute(g, host, { action: 'execute', target: P(g, 4).id }, later());
  settle(g);
  P(g, 6).alive = false;
  nightOrWinner(g, later());
  assert.equal(g.phase, 'ended');
  // A living Drifter is listed as a winning Traveler.
  assert.match(
    g.winner,
    /^Good · Travelers: P1 \(Drifter\), P2 \(Executioner\) also win$/,
  );
  const record = deriveResult(g, 1, 2)!;
  const seat = (n: number) =>
    record.seats.find((s) => s.player === P(g, n).id)!;
  assert.equal(seat(1).team, 'neutral');
  assert.equal(seat(1).won, true);
  assert.equal(seat(3).won, true);
  assert.equal(seat(6).won, false);
});

void test('a living Drifter wins whichever team wins; a dead Drifter does not', () => {
  for (const [winner, alive] of [
    ['evil', true],
    ['good', true],
    ['evil', false],
  ] as const) {
    const g = game(['jester', 'doctor', 'watchman', 'basilisk', 'monster']);
    P(g, 1).role = P(g, 1).shown = 'drifter';
    P(g, 1).alive = alive;
    execute(g, host, { action: 'end', winner }, later());
    assert.equal(
      g.winner,
      `${winner === 'good' ? 'Good' : 'Evil'} · Travelers: ${alive ? 'P1 (Drifter) also win' : 'none won'}`,
    );
    assert.equal(
      deriveResult(g, 1, 2)!.seats.find((s) => s.player === P(g, 1).id)!.won,
      alive,
    );
  }
});

void test('a legacy Hag (saved table) declares by day; the target dies that night only if Good', () => {
  const g = game([
    'judge',
    'doctor',
    'watchman',
    'basilisk',
    'monster',
    'hunter',
    'executioner',
  ]);
  // The Hag is retired; a table saved mid-game with one still plays.
  P(g, 1).role = P(g, 1).shown = 'hag';
  dawn(g);
  toNight(g);
  choose(g, 5, { target: P(g, 1).id });
  runNight(g, {}, { monsterFear: P(g, 2).id });
  assert.equal(P(g, 1).alive, false);
  assert.throws(
    () =>
      execute(
        g,
        as(g, 1),
        { action: 'hagDeclare', target: P(g, 2).id },
        later(),
      ),
    /morning/,
  );
  // The Hag was the Executioner's target.
  execute(
    g,
    host,
    { action: 'newTarget', player: P(g, 7).id, target: P(g, 2).id },
    later(),
  );
  execute(g, host, { action: 'dawn' }, later());
  execute(g, as(g, 1), { action: 'hagDeclare', target: P(g, 7).id }, later());
  assert.match(g.messages.at(-1)!.text, /I am the Hag/);
  toNight(g);
  runNight(g);
  assert.ok(P(g, 7).alive, 'a neutral Traveler is not Good');
});

void test('an executed Banshee fears every Villager that night', () => {
  const g = game([
    'banshee',
    'doctor',
    'watchman',
    'judge',
    'monster',
    'hunter',
  ]);
  dawn(g);
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  execute(g, host, { action: 'execute', target: P(g, 1).id }, later());
  settle(g);
  execute(g, host, { action: 'finishDay' }, later());
  for (const n of [2, 3, 4, 6]) assert.equal(P(g, n).feared, true, `seat ${n}`);
  assert.notEqual(P(g, 5).feared, true);
});

void test('a Hunter killed at night takes a Haunt the Storyteller must pick', () => {
  const g = game([
    'hunter',
    'doctor',
    'watchman',
    'basilisk',
    'monster',
    'judge',
  ]);
  dawn(g);
  toNight(g);
  choose(g, 5, { target: P(g, 1).id });
  assert.throws(
    () => runNight(g, {}, { monsterFear: P(g, 2).id }),
    /living Haunt for the Hunter/,
  );
  const control = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'resolveDeath',
  )!;
  const haunt = control.fields.find((f) => f.key === 'hunterHaunt')!;
  assert.ok(haunt.required);
  assert.equal(haunt.value, '');
  assert.deepEqual(haunt.options!.map((o) => o.value).filter(Boolean), [
    P(g, 4).id,
  ]);
  assert.throws(
    () => settle(g, { monsterFear: P(g, 2).id, hunterHaunt: P(g, 5).id }),
    /living Haunt/,
  );
  runNight(g, {}, { monsterFear: P(g, 2).id, hunterHaunt: P(g, 4).id });
  assert.equal(P(g, 1).alive, false);
  assert.equal(P(g, 4).alive, false);
  assert.equal(tasks(g).filter((t) => !t.done).length, 0);
});

void test('the Nightstalker sees every role until the night-choice timer ends', () => {
  const g = game([
    'sphinx',
    'doctor',
    'watchman',
    'judge',
    'monster',
    'hunter',
    'mortician',
    'teacher',
  ]);
  P(g, 6).curse = 'drunk';
  const v = view(g, as(g, 1), 1, clock);
  assert.ok(v.glimpse);
  assert.deepEqual(
    v.glimpse.entries.map((e) => e.role),
    [
      'Nightstalker',
      'Doctor',
      'Watchman',
      'Judge',
      'Monster',
      'Hunter',
      'Mortician',
      'Teacher',
    ],
  );
  assert.equal(view(g, as(g, 2), 1, clock).glimpse, null);
  assert.equal(view(g, as(g, 1), 1, g.nightChoiceDeadline! + 1).glimpse, null);
});

// ------------------------------------------------------------ curses

void test('curses: the Storyteller places every curse and the Sinful Villager before roles are dealt', () => {
  const g = newGame('CURSE', 'Host');
  g.script = 'horrorsPlus'; // Plus, so three Villagers are left for bluffs
  // 10 players: 7 Villagers (2 Cursed), 1 Traveler, 1 Haunt, 1 Horror.
  g.players = [
    'doctor',
    'detective',
    'watchman',
    'judge',
    'mortician',
    'teacher',
    'hunter',
    'executioner',
    'basilisk',
    'monster',
  ].map((r, i) => ({ ...newPlayer('P' + (i + 1), i + 1), role: r, shown: r }));
  const bluffs = {
    bluff1: 'carpenter',
    bluff2: 'hoflibrarian',
    bluff3: 'vigilante',
  };
  const charge = { ['charge_' + P(g, 8).id]: P(g, 1).id };
  const start = (picks: Record<string, string>) =>
    execute(
      g,
      host,
      { action: 'start', ...bluffs, ...charge, ...picks },
      later(),
    );
  const form = startForm(g);
  for (const k of ['drunk', 'vengeful', 'sinful', 'fractured', 'amnesiac']) {
    const field = form.fields.find((f) => f.key === 'curse_' + k)!;
    assert.equal(field.value, '', `${k} is not preselected`);
    // Non-Villagers are listed, greyed out for good.
    assert.ok(
      field
        .options!.filter((o) =>
          [P(g, 8).id, P(g, 9).id, P(g, 10).id].includes(o.value),
        )
        .every(
          (o) => o.disabled && !o.soft && /Only Villagers/.test(o.reason!),
        ),
      'only Villagers can be chosen',
    );
  }
  assert.equal(form.fields.find((f) => f.key === 'redHerring')!.value, '');
  assert.match(form.description, /Place 2 curses on different Villagers/);
  assert.throws(() => start({}), /Place exactly 2 curses/);
  assert.throws(
    () => start({ curse_drunk: P(g, 1).id, curse_sinful: P(g, 1).id }),
    /at most one/,
  );
  assert.throws(
    () => start({ curse_drunk: P(g, 1).id, curse_vengeful: P(g, 9).id }),
    /Only Villagers can be cursed/,
  );
  assert.throws(
    () => start({ curse_drunk: P(g, 1).id, curse_vengeful: P(g, 3).id }),
    /Detective’s Sinful Villager/,
  );
  assert.throws(
    () =>
      start({
        curse_drunk: P(g, 1).id,
        curse_vengeful: P(g, 3).id,
        redHerring: P(g, 3).id,
      }),
    /P3 carries the Vengeful curse\. The Sinful Villager is uncursed\./,
  );
  assert.throws(
    () =>
      start({
        curse_fractured: P(g, 1).id,
        curse_vengeful: P(g, 3).id,
        redHerring: P(g, 4).id,
      }),
    /second role \(Fractured\)/,
  );
  assert.throws(
    () =>
      start({
        curse_fractured: P(g, 1).id,
        fracturedRole: 'apothecary',
        curse_vengeful: P(g, 3).id,
        redHerring: P(g, 4).id,
      }),
    /which of P1’s two roles they have on the first night/,
  );
  start({
    curse_fractured: P(g, 1).id,
    fracturedRole: 'apothecary',
    fracturedNext: 'apothecary',
    curse_vengeful: P(g, 3).id,
    redHerring: P(g, 4).id,
  });
  assert.equal(g.phase, 'night');
  assert.equal(P(g, 1).curse, 'fractured');
  assert.equal(P(g, 1).fractured, 'apothecary');
  assert.equal(P(g, 3).curse, 'vengeful');
  assert.equal(g.redHerring, P(g, 4).id);
  // Shown curses are told to their holder at the start.
  const told = (n: number) =>
    g.messages
      .filter((m) => m.to === P(g, n).id)
      .map((m) => m.text)
      .join('\n');
  assert.match(told(3), /You are Vengeful/);
  assert.match(told(1), /You are Fractured/);
  assert.match(told(1), /Doctor/);
  assert.match(told(1), /Lamplighter/);
  assert.match(told(1), /Tonight you have the Lamplighter/);
  assert.doesNotMatch(told(4), /Sinful/);
});

void test('curses: a Drunk Doctor’s save never works, and the player is never told', () => {
  const g = game(NINE);
  P(g, 1).curse = 'drunk';
  dawn(g);
  toNight(g);
  choose(g, 1, { target: P(g, 5).id }); // Drunk Doctor saves the Detective
  choose(g, 4, { target: P(g, 5).id }); // Monster attacks the Detective
  runNight(g, {}, { monsterFear: P(g, 6).id });
  assert.equal(P(g, 5).alive, false, 'the save did not work');
  const doctor = JSON.stringify(view(g, as(g, 1), 1, clock));
  assert.doesNotMatch(doctor, /Drunk/);
  assert.match(
    g.messages.filter((m) => m.to === P(g, 1).id).at(-1)!.text,
    /to save them tonight/,
  );
});

void test('curses: a Sinful Villager reads as Evil to the Judge and a Horror to the Detective, but stays Good', () => {
  const g = game(NINE);
  P(g, 2).curse = 'sinful';
  choose(g, 5, { target: P(g, 2).id, target2: P(g, 1).id });
  choose(g, 6, { target: P(g, 2).id, target2: P(g, 1).id });
  runNight(g);
  const last = (n: number) =>
    g.messages.filter((m) => m.to === P(g, n).id).at(-1)!.text;
  assert.match(last(5), /: Yes\./);
  assert.match(last(6), /different alignments/);
  assert.equal(view(g, as(g, 2), 1, clock).character?.alignment, 'good');
  assert.doesNotMatch(JSON.stringify(view(g, as(g, 2), 1, clock)), /Sinful/);
});

void test('curses: a Vengeful player killed at night declares next morning; a Good target dies at once', () => {
  const g = game(NINE);
  P(g, 2).curse = 'vengeful';
  dawn(g);
  toNight(g);
  choose(g, 4, { target: P(g, 2).id }); // Monster kills the Vengeful Watchman
  runNight(g, {}, { monsterFear: P(g, 3).id });
  assert.equal(P(g, 2).alive, false);
  assert.throws(
    () =>
      execute(
        g,
        as(g, 2),
        { action: 'hagDeclare', target: P(g, 6).id },
        later(),
      ),
    /morning/,
  );
  execute(g, host, { action: 'dawn' }, later());
  assert.ok(
    view(g, as(g, 2), 1, clock).controls.some((c) => c.action === 'hagDeclare'),
    'the Vengeful player is prompted',
  );
  execute(g, as(g, 2), { action: 'hagDeclare', target: P(g, 6).id }, later());
  assert.match(g.messages.at(-1)!.text, /I am Vengeful/);
  settle(g);
  assert.equal(P(g, 6).alive, false, 'a Good target dies at once');
});

void test('curses: an executed Vengeful player declares at once; an Evil or Neutral target survives publicly', () => {
  const g = game(NINE);
  P(g, 6).curse = 'vengeful';
  dawn(g);
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  execute(g, host, { action: 'execute', target: P(g, 6).id }, later());
  settle(g);
  assert.equal(P(g, 6).alive, false);
  execute(g, as(g, 6), { action: 'hagDeclare', target: P(g, 3).id }, later());
  settle(g);
  assert.ok(P(g, 3).alive, 'an Evil target survives');
  assert.ok(
    g.log.some(
      (l) => l.public && /survives P6’s Vengeful declaration/.test(l.text),
    ),
    'the public log says so',
  );
});

void test('curses: a Fractured player is told each night which role they have; the other works like fear', () => {
  const g = game(NINE);
  // The Doctor is Fractured with the Watchman as their second role.
  P(g, 1).curse = 'fractured';
  P(g, 1).fractured = 'mortician';
  const card = view(g, as(g, 1), 1, clock).character!;
  assert.deepEqual(
    card.roles?.map((r) => r.id),
    ['doctor', 'mortician'],
  );
  runNight(g, { fractured: { role: 'doctor' } });
  execute(g, host, { action: 'dawn' }, later());
  // Night 2: the Storyteller picks the Doctor (their dealt role).
  toNight(g, { ['fractured_' + P(g, 1).id]: 'doctor' });
  assert.ok(g.done.includes('fractured:' + P(g, 1).id));
  assert.match(
    g.messages.filter((m) => m.to === P(g, 1).id).at(-1)!.text,
    /Tonight you have the Doctor/,
  );
  assert.ok(tasks(g).some((t) => t.key === 'doctor:' + P(g, 1).id));
  // Their role's night choice is open with everyone else's.
  assert.equal(
    view(g, as(g, 1), 1, clock).nightChoice?.deadline,
    g.nightChoiceDeadline,
  );
  choose(g, 1, { target: P(g, 2).id });
  runNight(g);
  assert.ok(
    g.hms?.history?.some((v) => v.from === P(g, 1).id && v.role === 'doctor'),
  );
  execute(g, host, { action: 'dawn' }, later());
  assert.equal(P(g, 1).fracturedTonight, undefined, 'told again each night');
  // Night 3: the role they were not dealt acts, and works like fear.
  g.players[8].alive = false; // a dead player for the Mortician
  toNight(g, { ['fractured_' + P(g, 1).id]: 'mortician' });
  assert.ok(
    tasks(g).some((t) => t.player === P(g, 1).id && t.role === 'mortician'),
    'the other role acts',
  );
  assert.ok(!tasks(g).some((t) => t.key === 'doctor:' + P(g, 1).id));
  clock =
    Math.max(...Object.values(g.nightChoiceDeadlines ?? {}), clock) + 1000;
  for (
    let t = tasks(g).find((t) => !t.done);
    t && t.role !== 'mortician';
    t = tasks(g).find((t) => !t.done)
  )
    execute(g, host, { action: 'nightSkip' }, after(g));
  assert.equal(view(g, host, 1, clock).nightConfirmation?.impaired, true);
});

void test('curses: an Amnesiac never sees their role name; the Storyteller does', () => {
  const g = game(NINE);
  P(g, 6).curse = 'amnesiac'; // the Judge
  // The start message is covered by hofCharacterText; this table was
  // cursed after the deal, so drop the uncursed start message.
  g.messages = [];
  assert.doesNotMatch(hofCharacterText(g, P(g, 6))!, /Judge/);
  const wire = () => JSON.stringify(view(g, as(g, 6), 1, clock));
  assert.doesNotMatch(wire(), /Judge|"judge/);
  const v = view(g, as(g, 6), 1, clock);
  assert.equal(v.character?.name, 'Unknown role');
  assert.deepEqual(v.character?.tips, roleTips('horrors', 'amnesiac'));
  assert.equal(v.nightChoice?.task, 'choice');
  assert.equal(v.nightChoice?.label, 'Choose two players.');
  execute(
    g,
    as(g, 6),
    {
      action: 'nightChoice',
      task: 'choice',
      round: v.nightChoice!.round,
      target: P(g, 1).id,
      target2: P(g, 2).id,
    },
    clock,
  );
  runNight(g);
  assert.doesNotMatch(wire(), /Judge|"judge|alignment\b.*same/);
  assert.match(
    g.messages.filter((m) => m.to === P(g, 6).id).at(-1)!.text,
    /^P1 and P2: (Yes|No)\.$/,
  );
  assert.match(JSON.stringify(view(g, host, 1, clock)), /"curse":"amnesiac"/);
});

void test('curses: no player view reveals a hidden curse', () => {
  const g = game(NINE);
  P(g, 1).curse = 'drunk';
  P(g, 2).curse = 'sinful';
  for (const p of g.players) {
    const wire = JSON.stringify(view(g, { id: p.id, host: false }, 1, clock));
    assert.doesNotMatch(wire, /"curse":"/);
    for (const k of ['drunk', 'sinful'])
      assert.ok(!wire.includes(curseDef(k)!.description), `${p.name}: ${k}`);
  }
});

void test('curses: a table saved with a Drunk or Lost Wanderer still plays', () => {
  const g = game(NINE);
  // Both are retired; a mid-game save keeps them.
  P(g, 7).role = 'drunk';
  P(g, 7).shown = 'doctor';
  P(g, 1).role = P(g, 1).shown = 'lostwanderer';
  dawn(g);
  toNight(g);
  const keys = tasks(g).map((t) => t.key);
  assert.ok(keys.includes('lostwanderer:' + P(g, 1).id));
  assert.ok(
    keys.includes('doctor:' + P(g, 7).id),
    'the legacy Drunk acts as their shown role',
  );
  runNight(g);
  execute(g, host, { action: 'dawn' }, later());
  assert.equal(g.phase, 'discovery');
});

// ---------------------------------------------------------- Standard roster
// roles

const skipTo = (g: Game, r: string) => {
  for (
    let t = tasks(g).find((t) => !t.done);
    t && t.role !== r;
    t = tasks(g).find((t) => !t.done)
  )
    execute(g, host, { action: 'nightSkip' }, after(g));
};
const lastTo = (g: Game, n: number) =>
  g.messages.filter((m) => m.to === P(g, n).id).at(-1)!.text;

void test('the Carpenter learns how many seats apart the two closest Evil players sit', () => {
  // 10 seats with Evil only in seats 2 and 9: 3 apart the short way.
  const seats = [
    'carpenter',
    'basilisk', // 2
    'doctor', // 3
    'watchman',
    'judge',
    'mortician',
    'teacher',
    'vigilante',
    'monster', // 9
    'pastor',
  ];
  const learn = (third: string, sinful = false) => {
    const g = game(seats.map((r, i) => (i === 2 ? third : r)));
    assert.equal(g.script, 'horrors', 'the Carpenter is a Standard role');
    if (sinful) P(g, 3).curse = 'sinful';
    skipTo(g, 'carpenter');
    resolve(g);
    return lastTo(g, 1);
  };
  assert.equal(
    learn('doctor'),
    'The two closest Evil players sit 3 seats apart.',
  );
  assert.equal(
    learn('doctor', true),
    'The two closest Evil players sit 1 seat apart.',
    'a Sinful Villager counts as Evil',
  );
  assert.equal(
    learn('executioner'),
    'The two closest Evil players sit 3 seats apart.',
    'a Traveler does not',
  );
  // The Storyteller sees the calculation; a working Carpenter can't be lied to.
  const g = game(seats);
  skipTo(g, 'carpenter');
  const form = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'night',
  )!;
  assert.equal(
    form.fields.find((f) => f.key === 'info')!.options![0].label,
    'Use calculated (3)',
  );
  assert.throws(() => resolve(g, { info: '2' }), /actual seating/);
  P(g, 1).curse = 'drunk';
  resolve(g, { info: '2' });
  assert.equal(lastTo(g, 1), 'The two closest Evil players sit 2 seats apart.');
});

void test('the Lamplighter learns if a player is feared, and nothing about curses', () => {
  const g = game([
    'apothecary',
    'basilisk',
    'doctor',
    'watchman',
    'judge',
    'monster',
  ]);
  P(g, 3).curse = 'sinful';
  Object.assign(P(g, 4), { curse: 'fractured', fractured: 'teacher' });
  P(g, 5).curse = 'drunk';
  /** What the Storyteller is offered to say, and what the player then reads. */
  const check = (n: number) => {
    choose(g, 1, { target: P(g, n).id });
    const task = tasks(g).find((t) => t.role === 'apothecary')!;
    const offered = hofNightAnswer(g, task, P(g, 1))!;
    for (
      let t = tasks(g).find((t) => !t.done)!;
      t.role !== 'apothecary';
      t = tasks(g).find((t) => !t.done)!
    )
      if (g.nightChoices?.[t.key]) resolve(g);
      else execute(g, host, { action: 'nightSkip' }, after(g));
    const [answer] = offered.tell!([P(g, n)])!.values!;
    runNight(g);
    assert.equal(lastTo(g, 1), `Is P${n} feared tonight? ${answer}.`);
    return answer;
  };
  const next = () => {
    execute(g, host, { action: 'dawn' }, later());
    toNight(g);
  };
  assert.equal(check(5), 'No', 'Drunk, not feared');
  next();
  // The Basilisk's fear is applied before the Lamplighter resolves.
  choose(g, 2, { target: P(g, 5).id });
  assert.equal(check(5), 'Yes', 'Drunk and feared');
  next();
  assert.equal(check(5), 'No', 'the fear has ended');
  next();
  assert.equal(check(3), 'No', 'Sinful');
  next();
  P(g, 4).fracturedTonight = 'teacher';
  assert.ok(!healthy(P(g, 4)), 'they use the role they were not dealt');
  assert.equal(check(4), 'No', 'Fractured');
});

void test('the Tracker learns whom their target visited, except a hidden Wraith', () => {
  const g = game([
    'tracker',
    'watchman',
    'basilisk',
    'wraith',
    'detective',
    'doctor',
    'judge',
  ]);
  assert.ok(
    !order(g).some((t) => t.startsWith('tracker')),
    'not on the first night',
  );
  dawn(g);
  toNight(g);
  // Every visit the target made tonight, by name.
  choose(g, 5, { target: P(g, 2).id, target2: P(g, 3).id });
  choose(g, 1, { target: P(g, 5).id });
  runNight(g);
  assert.equal(lastTo(g, 1), 'P5 visited P2, P3 tonight.');
  execute(g, host, { action: 'dawn' }, later());
  toNight(g);
  choose(g, 4, { target: P(g, 7).id, flag: true });
  choose(g, 1, { target: P(g, 4).id });
  runNight(g);
  assert.equal(P(g, 7).alive, false);
  assert.equal(lastTo(g, 1), 'P4 visited nobody tonight.', 'a hidden visit');
  execute(g, host, { action: 'dawn' }, later());
  toNight(g);
  choose(g, 4, { target: P(g, 6).id });
  choose(g, 1, { target: P(g, 4).id });
  runNight(g);
  assert.equal(lastTo(g, 1), 'P4 visited P6 tonight.');
});

void test('the Carpenter, Lamplighter and Jester are dealt in both versions, the Tracker only in Plus and the retired ones never', () => {
  const added = ['carpenter', 'apothecary', 'tracker', 'jester'];
  const retired = ['bodyguard', 'psychic', 'sheriff', 'researcher', 'drifter'];
  for (const script of ['horrors', 'horrorsPlus'] as const) {
    const n = script === 'horrors' ? 10 : 18;
    const dealt = new Set<string>();
    for (let k = 0; k < 40; k++) {
      const g = newGame('NEW', 'Host');
      g.script = script;
      g.assignmentSeed = `fear38-${script}-${k}`;
      g.players = Array.from({ length: n }, (_, i) =>
        newPlayer('P' + i, i + 1),
      );
      dealRoles(g, 1, k);
      for (const p of g.players) dealt.add(p.role);
      // With 11 Standard Villagers, a 10-player table has three Horror masks
      // again.
      if (script === 'horrors')
        assert.ok(
          view(g, host, 1, 1).issues.includes(
            'Choose three distinct, out-of-play good characters as Horror masks.',
          ),
        );
    }
    for (const id of added)
      assert.equal(
        dealt.has(id),
        id !== 'tracker' || script === 'horrorsPlus',
        `${script}: ${id}`,
      );
    for (const id of retired) assert.ok(!dealt.has(id), `${script}: ${id}`);
  }
  for (const id of added) assert.equal(!!role(id)!.plus, id === 'tracker', id);
  for (const id of retired) {
    assert.ok(!HOF_ROLES.some((r) => r.id === id), id);
    assert.ok(role(id), `${id} still resolves for saved tables`);
  }
  // The issue's tips reach the player's Game flow tips.
  const g = game([
    'carpenter',
    'apothecary',
    'tracker',
    'jester',
    'basilisk',
    'monster',
  ]);
  for (const [n, id] of added.entries())
    assert.deepEqual(
      view(g, as(g, n + 1), 1, clock).character?.tips,
      roleTips('horrors', id),
    );
  assert.equal(
    roleTips('horrors', 'tracker')[1],
    'A Wraith that hides its visit won’t show, so an empty result is not proof of innocence.',
  );
});
