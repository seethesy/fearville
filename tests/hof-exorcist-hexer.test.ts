// The Exorcist (Plus Villager) lifts a curse once per game, and the
// Voodoo Doctor (Plus Haunt) places one once per game. Both act before every
// information role, so the change affects that night's information.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  scriptRoles,
  HOF_FIRST,
  HOF_OTHER,
  type Game,
} from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { fillRequiredPicks } from './setup-picks.ts';
import { settled } from './night-answer.ts';

const host = { id: 'host', host: true };
let clock = 0;
const later = () => (clock += 1000);
const after = (g: Game) =>
  (clock = Math.max(clock, g.nightChoiceDeadline ?? 0) + 1000);

// Seat n is P<n>: Exorcist 1, Judge 2, Doctor 3, Watchman 4, Voodoo Doctor 5,
// Monster 6, Teacher 7, Basilisk 8.
const ROLES = [
  'exorcist',
  'judge',
  'doctor',
  'watchman',
  'hexer',
  'monster',
  'teacher',
  'basilisk',
];
function game(setup: (g: Game) => void = () => {}) {
  clock = 0;
  const g = newGame('HEX', 'Host');
  g.script = 'horrorsPlus';
  g.players = ROLES.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  g.bluffs = [];
  setup(g);
  // The override never skips a required pick.
  fillRequiredPicks(g);
  execute(g, host, { action: 'start', override: true }, later());
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
const as = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
function choose(g: Game, seat: number, c: Record<string, unknown>) {
  const t = nightChoiceTask(g, P(g, seat).id);
  assert.ok(t, `seat ${seat} has a night choice`);
  return execute(
    g,
    as(g, seat),
    { action: 'nightChoice', task: t.key, round: t.round, ...c },
    clock,
  );
}
const current = (g: Game) => tasks(g).find((t) => !t.done);
const form = (g: Game) =>
  view(g, host, 1, clock).controls.find((x) => x.action === 'night')!;
// Confirms the current night task with the form's defaults plus overrides.
// Players who did not choose get the next living players as targets, except
// that the Exorcist and Voodoo Doctor pass and the Basilisk and Monster are skipped.
function resolve(g: Game, c: Record<string, unknown> = {}) {
  const t = current(g)!;
  const base: Record<string, unknown> = Object.fromEntries(
    form(g).fields.map((f) => [f.key, f.value ?? '']),
  );
  // A Fractured player is told their dealt role.
  if (t.role === 'fractured' && !base.role)
    base.role = g.players.find((p) => p.id === t.player)!.role;
  const chose = !!g.nightChoices?.[t.key];
  if (!chose && !('target' in c)) {
    if (['basilisk', 'monster'].includes(t.role))
      return execute(g, host, { action: 'nightSkip' }, after(g));
    if (!['exorcist', 'hexer'].includes(t.role)) {
      const others = g.players.filter(
        (p) =>
          p.alive &&
          p.id !== t.player &&
          !['exorcist', 'hexer'].includes(p.role),
      );
      ['target', 'target2'].forEach((k, i) => {
        if (k in base && !base[k]) base[k] = others[i].id;
      });
    }
  }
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
// Resolves night tasks until the given role's task is next.
function until(g: Game, r: string) {
  for (let i = 0; i < 30; i++) {
    const t = current(g);
    assert.ok(t, `a ${r} task comes`);
    if (t.role === r) return t;
    resolve(g);
  }
  throw new Error('no ' + r + ' task');
}
function finishNight(g: Game) {
  for (let t = current(g); t; t = current(g)) resolve(g);
}
function toNight(g: Game) {
  finishNight(g);
  execute(g, host, { action: 'dawn' }, later());
  g.phase = 'dayReview';
  execute(g, host, { action: 'finishDay' }, later());
}
// Messages sent during the night, after the deal and introductions.
const inbox = (g: Game, n: number) =>
  g.messages
    .filter((m) => m.to === P(g, n).id && m.at > 1000)
    .filter(
      (m) =>
        !/^(Your character is|You are a Haunt|You are the Horror)/.test(m.text),
    )
    .map((m) => m.text);
const last = (g: Game, n: number) => inbox(g, n).at(-1) ?? '';
const character = (g: Game, n: number) =>
  view(g, as(g, n), 1, clock).character!;

void test('both act before every information role, on night 1 and later nights', () => {
  for (const order of [HOF_FIRST, HOF_OTHER]) {
    const first = Math.min(order.indexOf('hexer'), order.indexOf('exorcist'));
    assert.ok(order.indexOf('hexer') < order.indexOf('exorcist'));
    for (const info of [
      'hoflibrarian',
      'teacher',
      'carpenter',
      'mayor',
      'detective',
      'judge',
      'apothecary',
      'mortician',
      'watchman',
      'tracker',
    ])
      if (order.includes(info)) assert.ok(first < order.indexOf(info), info);
  }
});

void test('an Exorcist visiting a Drunk Villager learns “Drunk” and the Villager’s ability works from then on', () => {
  const g = game((g) => (P(g, 2).curse = 'drunk'));
  choose(g, 1, { target: P(g, 2).id });
  // Judge compares the Doctor (Good) and the Monster (Evil).
  choose(g, 2, { target: P(g, 3).id, target2: P(g, 6).id });
  until(g, 'exorcist');
  const fields = form(g).fields;
  assert.match(
    fields.find((f) => f.key === 'info')!.options![0].label,
    /Use calculated \(Drunk\)/,
  );
  const out = resolve(g);
  assert.match(out, /Send privately to P1/);
  assert.equal(last(g, 1), 'P2 was cursed: Drunk. The curse is lifted.');
  assert.equal(P(g, 2).curse, undefined);
  // A hidden curse lifted is never shown to its holder.
  assert.deepEqual(inbox(g, 2), []);
  assert.equal(character(g, 2).curse, null);
  // The same night the Judge is healthy: the answer must be true.
  until(g, 'judge');
  assert.throws(() => resolve(g, { info: 'Yes' }), /differs/);
  resolve(g, { info: '' });
  assert.match(last(g, 2), /different alignments/);
  // An uncursed player gives “no curse”.
  const h = game();
  choose(h, 1, { target: P(h, 3).id });
  until(h, 'exorcist');
  resolve(h);
  assert.equal(last(h, 1), 'P3: no curse.');
  // A healthy Exorcist's answer must be true.
  const k = game((g) => (P(g, 3).curse = 'sinful'));
  choose(k, 1, { target: P(k, 3).id });
  until(k, 'exorcist');
  assert.throws(() => resolve(k, { info: 'none' }), /differs/);
  resolve(k);
  assert.equal(last(k, 1), 'P3 was cursed: Sinful. The curse is lifted.');
  assert.equal(P(k, 3).curse, undefined);
});

void test('the Exorcist acts on night 1, and only once until a completed Night Rite refreshes it', () => {
  const g = game();
  assert.ok(tasks(g).some((t) => t.role === 'exorcist'));
  // Passing keeps the ability.
  choose(g, 1, { pass: true });
  until(g, 'exorcist');
  resolve(g);
  assert.ok(!P(g, 1).used);
  toNight(g);
  assert.ok(tasks(g).some((t) => t.role === 'exorcist'));
  choose(g, 1, { target: P(g, 3).id });
  until(g, 'exorcist');
  resolve(g);
  assert.equal(P(g, 1).used, true);
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'exorcist'));
  assert.equal(nightChoiceTask(g, P(g, 1).id), null);
  // The Night Rite reward resets p.used for every player
  // (lib/rite/engine/lifecycle.ts).
  P(g, 1).used = false;
  assert.ok(tasks(g).some((t) => t.role === 'exorcist'));
});

void test('a lifted shown curse is told; a former Amnesiac sees their role name; Fractured keeps the dealt role', () => {
  const g = game((g) => (P(g, 2).curse = 'amnesiac'));
  assert.equal(character(g, 2).name, 'Unknown role');
  choose(g, 1, { target: P(g, 2).id });
  until(g, 'exorcist');
  resolve(g);
  assert.equal(last(g, 1), 'P2 was cursed: Amnesiac. The curse is lifted.');
  assert.equal(
    last(g, 2),
    'Your Amnesiac curse is lifted. Your role is the Judge.',
  );
  assert.equal(character(g, 2).name, 'Judge');
  assert.equal(character(g, 2).curse, null);
  // Vengeful: told, nothing else.
  const v = game((g) => (P(g, 4).curse = 'vengeful'));
  choose(v, 1, { target: P(v, 4).id });
  until(v, 'exorcist');
  resolve(v);
  assert.equal(last(v, 4), 'Your Vengeful curse is lifted.');
  // Fractured: the second role goes and the dealt role stays.
  const f = game((g) => {
    P(g, 4).curse = 'fractured';
    P(g, 4).fractured = 'apothecary';
  });
  choose(f, 1, { target: P(f, 4).id });
  until(f, 'exorcist');
  resolve(f);
  assert.equal(P(f, 4).fractured, undefined);
  assert.equal(
    last(f, 4),
    'Your Fractured curse is lifted. Your role is the Watchman.',
  );
  assert.equal(character(f, 4).name, 'Watchman');
  assert.equal(character(f, 4).roles, null);
  // Hidden curses are never shown, even the Detective's Sinful Villager.
  // (No Detective is dealt here, so the start clears it; set it after.)
  const s = game();
  s.redHerring = P(s, 3).id;
  choose(s, 1, { target: P(s, 3).id });
  until(s, 'exorcist');
  resolve(s);
  assert.equal(last(s, 1), 'P3 was cursed: Sinful. The curse is lifted.');
  assert.equal(s.redHerring, '');
  assert.deepEqual(inbox(s, 3), []);
});

void test('a Voodoo Doctor’s Sinful makes the Judge read that Villager as Evil the same night; a Vengeful target is told', () => {
  const g = game();
  // The Voodoo Doctor must choose a curse.
  assert.throws(() => choose(g, 5, { target: P(g, 3).id }), /Choose a curse/);
  choose(g, 5, { target: P(g, 3).id, pick: 'sinful' });
  // Judge compares the Doctor and the Monster.
  choose(g, 2, { target: P(g, 3).id, target2: P(g, 6).id });
  until(g, 'hexer');
  const fields = form(g).fields;
  assert.equal(fields.find((f) => f.key === 'curse')!.value, 'sinful');
  const out = resolve(g);
  assert.match(out, /Voodoo Doctor curses P3: Sinful/);
  assert.equal(P(g, 3).curse, 'sinful');
  // The Voodoo Doctor is told nothing; a hidden curse tells nobody.
  assert.deepEqual(inbox(g, 5), []);
  assert.deepEqual(inbox(g, 3), []);
  until(g, 'judge');
  resolve(g);
  assert.equal(last(g, 2), 'P3 and P6 are the same alignment.');
  // Vengeful is a shown curse: its new holder is told.
  const v = game();
  choose(v, 5, { target: P(v, 4).id, pick: 'vengeful' });
  until(v, 'hexer');
  resolve(v);
  assert.equal(P(v, 4).curse, 'vengeful');
  assert.match(last(v, 4), /^You are now cursed\. [\s\S]*You are Vengeful:/);
  assert.equal(character(v, 4).curse?.id, 'vengeful');
  assert.deepEqual(inbox(v, 5), []);
  // The Storyteller can't swap the Voodoo Doctor's curse without an override.
  const o = game();
  choose(o, 5, { target: P(o, 4).id, pick: 'drunk' });
  until(o, 'hexer');
  assert.throws(() => resolve(o, { curse: 'sinful' }), /different curse/);
});

void test('a Voodoo Doctor’s Fractured needs the Storyteller’s second role, then the target is told their roles', () => {
  const g = game();
  choose(g, 5, { target: P(g, 4).id, pick: 'fractured' });
  until(g, 'hexer');
  assert.ok(form(g).fields.some((f) => f.key === 'fracturedRole'));
  assert.throws(() => resolve(g), /second Villager role/);
  // An in-play role needs an override.
  assert.throws(() => resolve(g, { fracturedRole: 'judge' }), /out-of-play/);
  resolve(g, { fracturedRole: 'apothecary' });
  assert.equal(P(g, 4).curse, 'fractured');
  assert.equal(P(g, 4).fractured, 'apothecary');
  assert.match(
    last(g, 4),
    /^You are now cursed\. You are Fractured\. Your two roles are the Lamplighter and the Watchman/,
  );
  // The Storyteller tells them tonight's role next.
  assert.equal(current(g)!.key, 'fractured:' + P(g, 4).id);
});

// Seats 1 to 8 a Voodoo Doctor may be offered: one of each kind, and only the
// Teacher is a living Villager with no curse.
function everyKind() {
  const g = game((g) => {
    P(g, 1).role = P(g, 1).shown = 'executioner';
    P(g, 2).curse = 'drunk';
    P(g, 4).alive = P(g, 4).publicAlive = false;
  });
  // No Detective is dealt here, so the Sinful Villager is named by hand.
  g.redHerring = P(g, 3).id;
  return g;
}
const card = (g: Game, n: number) => view(g, as(g, n), 1, clock).nightChoice!;
const offered = (g: Game) =>
  card(g, 5)
    .options.filter((o) => o.eligible)
    .map((o) => o.name);

void test('only a living Villager with no curse can be picked, and everybody else carries one reason', () => {
  const g = everyKind();
  assert.deepEqual(offered(g), ['P7']);
  assert.equal(card(g, 5).barred, 'Can’t be cursed');
  // What a barred player is sent with is the same for every kind.
  const barred = card(g, 5).options.filter((o) => !o.eligible);
  assert.equal(barred.length, 7);
  for (const { id: _id, name: _name, seat: _seat, ...rest } of barred)
    assert.deepEqual(rest, { eligible: false, knownRole: undefined });
  // Other choices keep a reason for each player.
  assert.equal(card(g, 8).barred, undefined);
});

void test('anybody else is refused, from the player and from the Storyteller, override or not', () => {
  const g = everyKind();
  for (const n of [1, 2, 3, 4, 5, 6, 8])
    assert.throws(
      () => choose(g, 5, { target: P(g, n).id, pick: 'drunk' }),
      /Choose an eligible player/,
    );
  until(g, 'hexer');
  const options = form(g).fields.find((f) => f.key === 'target')!.options!;
  for (const n of [1, 2, 3, 4, 5, 6, 8]) {
    const option = options.find((o) => o.value === P(g, n).id)!;
    assert.ok(option.disabled && !option.soft, option.label);
    for (const override of [false, true])
      assert.throws(
        () =>
          resolve(structuredClone(g), {
            target: P(g, n).id,
            curse: 'drunk',
            override,
          }),
        /is dead|curses a living Villager with no curse/,
      );
  }
  resolve(g, { target: P(g, 7).id, curse: 'drunk' });
  assert.equal(P(g, 7).curse, 'drunk');
});

void test('with nobody to curse, the Voodoo Doctor passes and keeps the ability for a later night', () => {
  const g = game((g) => {
    for (const n of [1, 2, 3, 4, 7]) P(g, n).curse = 'sinful';
  });
  assert.deepEqual(offered(g), []);
  choose(g, 5, { pass: true });
  until(g, 'hexer');
  resolve(g);
  assert.ok(!P(g, 5).used);
  delete P(g, 4).curse;
  toNight(g);
  assert.deepEqual(offered(g), ['P4']);
  choose(g, 5, { target: P(g, 4).id, pick: 'drunk' });
  until(g, 'hexer');
  resolve(g);
  assert.equal(P(g, 4).curse, 'drunk');
  assert.equal(P(g, 5).used, true);
});

void test('fear changes nothing on the Voodoo Doctor’s list, and the rule changes nobody else’s page', () => {
  const fine = everyKind();
  const feared = everyKind();
  P(feared, 5).feared = true;
  const seen = (g: Game) =>
    card(g, 5).options.map((o) => [o.name, o.eligible] as const);
  assert.deepEqual(seen(feared), seen(fine));
  assert.equal(card(feared, 5).barred, card(fine, 5).barred);
  for (const n of [1, 2, 3, 4, 6, 7, 8])
    assert.doesNotMatch(
      JSON.stringify(view(fine, as(fine, n), 1, clock)),
      /be cursed/,
      'seat ' + n,
    );
});

void test('a choice already sent resolves as it stands: on anybody else the curse does nothing, untold, and is spent', () => {
  for (const [seat, setup] of [
    [2, (g: Game) => (P(g, 2).curse = 'drunk')],
    [6, () => {}],
    [8, () => {}],
  ] as const) {
    const g = game(setup);
    const before = P(g, seat).curse;
    // Sent while any living player could still be named.
    choose(g, 5, { target: P(g, 7).id, pick: 'amnesiac' });
    const sent = Object.values(g.nightChoices!).find((c) => c.pick)!;
    sent.target = P(g, seat).id;
    until(g, 'hexer');
    assert.match(resolve(g), /no effect/);
    assert.equal(P(g, seat).curse, before);
    assert.deepEqual(inbox(g, 5), []);
    assert.deepEqual(inbox(g, seat), []);
    assert.equal(P(g, 5).used, true);
    toNight(g);
    assert.ok(!tasks(g).some((t) => t.role === 'hexer'));
  }
});

void test('a feared or Drunk Exorcist or Voodoo Doctor changes nothing that night, and the ability is spent', () => {
  // A Drunk Exorcist lifts nothing and may be given a false answer.
  const g = game((g) => {
    P(g, 1).curse = 'drunk';
    P(g, 3).curse = 'sinful';
  });
  choose(g, 1, { target: P(g, 3).id });
  until(g, 'exorcist');
  resolve(g, { info: 'none' });
  assert.equal(last(g, 1), 'P3: no curse.');
  assert.equal(P(g, 3).curse, 'sinful');
  assert.equal(P(g, 1).used, true);
  // A Voodoo Doctor feared by the Basilisk tonight places nothing.
  const h = game();
  choose(h, 8, { target: P(h, 5).id });
  choose(h, 5, { target: P(h, 3).id, pick: 'drunk' });
  until(h, 'hexer');
  assert.equal(P(h, 5).feared, true);
  assert.match(resolve(h), /no effect \(the Voodoo Doctor is impaired\)/);
  assert.equal(P(h, 3).curse, undefined);
  assert.equal(P(h, 5).used, true);
  // A feared Exorcist lifts nothing.
  const f = game((g) => (P(g, 2).curse = 'drunk'));
  choose(f, 8, { target: P(f, 1).id });
  choose(f, 1, { target: P(f, 2).id });
  until(f, 'exorcist');
  resolve(f);
  assert.equal(P(f, 2).curse, 'drunk');
  assert.equal(P(f, 1).used, true);
});

void test('both are Plus only, with the tips from the issue', () => {
  assert.equal(role('exorcist')?.team, 'townsfolk');
  assert.equal(role('hexer')?.team, 'minion');
  for (const id of ['exorcist', 'hexer']) {
    assert.equal(role(id)?.plus, true, id);
    assert.ok(!scriptRoles('horrors').some((r) => r.id === id), id);
    assert.ok(
      scriptRoles('horrorsPlus').some((r) => r.id === id),
      id,
    );
  }
  assert.equal(
    role('exorcist')?.description,
    'Once per game, at night, visit a player. If they are cursed, the curse is lifted and you learn which curse it was.',
  );
  assert.equal(
    role('hexer')?.description,
    'Once per game, at night, visit a Villager who is not cursed and choose a curse. They carry it for the rest of the game.',
  );
  assert.deepEqual(roleTips('horrorsPlus', 'exorcist'), [
    'Use your one visit on a player whose results seem wrong; if they are cursed, the curse ends and you learn which.',
    'A “no curse” answer says nothing about alignment, so that player may still be Evil.',
  ]);
  assert.deepEqual(roleTips('horrorsPlus', 'hexer'), [
    'Curse an uncursed Villager whose ability hurts your team; a Drunk curse silently ruins their results.',
    'You aren’t told if the curse fails, and a known curse tells its target, so a hidden curse is the quieter choice.',
  ]);
  // The player sees their own tips (the Game Flow tips list).
  const g = game();
  assert.deepEqual(character(g, 1).tips, roleTips('horrors', 'exorcist'));
  assert.deepEqual(character(g, 5).tips, roleTips('horrors', 'hexer'));
});
