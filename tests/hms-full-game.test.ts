// Divine Celestials sets up (Randomize, then each role placed) and plays to
// a game end:
// Standard at 5 and 10 players, Plus at 8, 14 and 20. Players make their night choices, the Storyteller confirms
// every task with the form's suggestions, and each day executes someone, so
// abilities, curses, deaths and dawn all run. No step may throw.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  SCRIPTS,
  type RoleScript,
  HMS_RETIRED_ROLES,
  type Game,
  type Command,
} from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { pendingDeath, registersEvil } from '../lib/game/hms.ts';
import { randomizeRoles, storytellerPicks } from './setup-picks.ts';
import { settled } from './night-answer.ts';
import { someGuesses, someSends } from './guesses.ts';
import { nightOrWinner } from './end-day.ts';

const host = { id: 'host', host: true };
const retired = HMS_RETIRED_ROLES.map((r) => r.id);
let clock = 0;
const later = () => (clock += 1000);
const after = (g: Game) =>
  (clock =
    Math.max(
      clock,
      g.nightChoiceDeadline ?? 0,
      ...Object.values(g.nightChoiceDeadlines ?? {}),
    ) + 1000);

// A small seeded generator, so each run plays the same game.
function random(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 2 ** 32;
  };
}

function table(script: RoleScript, n: number): Game {
  clock = 0;
  const g = newGame('CELESTIAL', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return g;
}

type Field = {
  key: string;
  value?: unknown;
  required?: boolean;
  options?: { value: string }[];
};
// The form's values. With `all`, the Storyteller also fills every empty
// list (the first option), as they would after the form asks for a pick.
function defaults(fields: Field[], all = false) {
  return Object.fromEntries(
    fields.map((f) => [
      f.key,
      f.value || !(f.required || all)
        ? (f.value ?? '')
        : (f.options?.find((o) => o.value)?.value ?? ''),
    ]),
  );
}
// Confirms with the form's values. If the engine refuses them, the
// Storyteller fills the empty lists and tries each player for the first
// empty one, as they would after reading the error.
function confirm(g: Game, fields: Field[], command: Record<string, unknown>) {
  try {
    execute(g, host, { ...defaults(fields), ...command } as Command, later());
    return;
  } catch (error) {
    const empty = fields.find((f) => !f.value && f.options?.length);
    const base = { ...defaults(fields, true), ...command };
    for (const o of (empty?.options ?? []).filter((x) => x.value))
      try {
        const filled = { ...base, [empty!.key]: o.value } as Command;
        execute(
          g,
          host,
          filled.action === 'night' ? settled(g, filled, clock) : filled,
          later(),
        );
        return;
      } catch {
        // try the next player
      }
    // A rule no pick can meet: a small table may have no three players of whom
    // one counts as Evil.
    if (!/Use a Storyteller override/.test(String(error))) throw error;
    execute(
      g,
      host,
      { ...base, action: 'night', override: true, reason: 'testing' },
      later(),
    );
  }
}

function settle(g: Game) {
  for (let d = pendingDeath(g); d; d = pendingDeath(g)) {
    const control = view(g, host, 1, clock).controls.find(
      (x) => x.action === 'resolveDeath',
    )!;
    confirm(g, control.fields, { action: 'resolveDeath', death: d.id });
  }
}

// Every player with an open night choice picks eligible players at random
// (and the first value of any list), or passes when that is all they can do.
function choose(g: Game, pick: () => number) {
  for (const p of g.players) {
    const choice = view(g, { id: p.id, host: false }, 1, clock).nightChoice;
    if (!choice) continue;
    const ids = choice.options
      .filter((o) => o.eligible !== false)
      .map((o) => o.id)
      .sort(() => pick() - 0.5)
      .slice(0, choice.count ?? 0);
    const command: Record<string, unknown> = {
      action: 'nightChoice',
      task: choice.task,
      round: choice.round,
      target: ids[0] ?? '',
      target2: ids[1] ?? '',
      target3: ids[2] ?? '',
    };
    if (choice.pick) command.pick = choice.pick.options[0]?.value;
    if (choice.text) command.text = 'Who can I trust?';
    // With nobody to pick, the player leaves it to the Storyteller.
    if (ids.length < (choice.min ?? choice.count ?? 0) && !choice.optional)
      continue;
    const guesses = someGuesses(choice, pick);
    if (guesses) command.guesses = guesses;
    const sends = someSends(choice);
    if (sends) command.sends = sends;
    if (
      (choice.guesses && !guesses) ||
      ids.length < (choice.min ?? choice.count ?? 0)
    )
      command.pass = true;
    if (choice.optional && pick() < 0.3) command.pass = true;
    execute(g, { id: p.id, host: false }, command as Command, later());
  }
}

// The Storyteller confirms each task with the form's suggested values.
function night(g: Game, pick: () => number) {
  for (let i = 0; i < 120 && g.phase === 'night'; i++) {
    choose(g, pick);
    settle(g);
    if (g.phase !== 'night') return;
    if (!tasks(g).some((t) => !t.done)) break;
    const state = view(g, host, 1, after(g));
    const control = state.controls.find((x) => x.action === 'night');
    assert.ok(control, `night ${g.night}: a task is open`);
    // The Constellation's three players are the Storyteller's pick
    //: one registering Evil and two who don't, when possible.
    const stars: Record<string, string> = {};
    if (control.fields.some((f) => f.key === 'star1')) {
      const actor = tasks(g).find((t) => !t.done)!.player;
      const others = g.players.filter((q) => q.id !== actor);
      const evil = others.filter((q) => registersEvil(g, q));
      const good = others.filter((q) => !registersEvil(g, q));
      const trio = [...evil.slice(0, 1), ...good.slice(0, 2), ...others];
      const unique = [...new Set(trio.map((q) => q.id))];
      [stars.star1, stars.star2, stars.star3] = unique;
    }
    const answer = settled(g, defaults(control.fields), clock);
    confirm(g, control.fields, {
      ...(answer.info ? { info: answer.info } : {}),
      ...stars,
      action: 'night',
      choiceId: state.nightConfirmation?.choice?.id ?? '',
      poisonAcknowledged: true,
    });
  }
  settle(g);
  if (g.phase === 'night') execute(g, host, { action: 'dawn' }, after(g));
}

// Each day the town executes a random living player.
function day(g: Game, pick: () => number) {
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, later());
  const living = g.players.filter((p) => p.alive);
  const target = living[Math.floor(pick() * living.length)];
  execute(g, host, { action: 'execute', target: target.id }, later());
  settle(g);
  if (g.phase === 'dayReview') nightOrWinner(g, later());
}

for (const [script, n] of [
  ['holyMoonStars', 5],
  ['holyMoonStars', 10],
  ['celestialsPlus', 8],
  ['celestialsPlus', 14],
  ['celestialsPlus', 20],
] as const)
  void test(`${SCRIPTS[script]} at ${n} players plays to a game end`, () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const label = `${script} ${n} players, seed ${seed}`;
      const pick = random(`${script}-${n}-${seed}`);
      const g = table(script, n);
      randomizeRoles(g, later(), `celestials-${n}-${seed}`);
      execute(g, host, { ...storytellerPicks(g), action: 'start' }, later());
      assert.equal(g.phase, 'night', `${label}: starts`);
      for (const p of g.players) {
        assert.ok(!retired.includes(p.role), `${label}: ${p.role} retired`);
        assert.ok(role(p.role), `${label}: ${p.role} is a known role`);
      }
      const phase = () => g.phase as string;
      // While a Celestial lives, days pass in which nobody Good can die.
      for (let round = 0; round < 60 && phase() !== 'ended'; round++) {
        if (phase() === 'night') night(g, pick);
        if (phase() !== 'ended') day(g, pick);
      }
      assert.equal(phase(), 'ended', `${label}: reaches a game end`);
      assert.match(g.winner, /^(Good|Evil)/, `${label}: has a winner`);
    }
  });
