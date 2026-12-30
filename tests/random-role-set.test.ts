// Randomize in the Storyteller's Roles step: a random role set that the
// server accepts and that passes its own setup checks once the Storyteller
// places it and makes the setup picks, for every player count of both
// versions of each script (Horrors of Fearville and Divine Celestials). It
// decides only which roles and curses are in the game: no seat gets a role
// and no player a curse.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURSES,
  TEAM_ORDER,
  cursedCount,
  ownCurses,
  repeatsIn,
  curseRepeats,
  fitsTable,
  maxPlayers,
  minPlayers,
  newGame,
  newPlayer,
  role,
  scriptRoles,
  setupCounts,
  type Game,
} from '../lib/game/types.ts';
import { execute, setupChecks } from '../lib/game/engine.ts';
import { randomRoleSet } from '../lib/game/random-role-set.ts';
import { placeRoleSet, seeded, storytellerPicks } from './setup-picks.ts';

const host = { id: 'host', host: true };
const SCRIPTS = [
  'horrors',
  'horrorsPlus',
  'holyMoonStars',
  'celestialsPlus',
] as const;
const RUNS = 12;

function lobby(script: (typeof SCRIPTS)[number], n: number) {
  const g = newGame('RANDOM', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return g;
}
// Randomize as the Roles step runs it: from the table's counts, saved with
// the role set command.
function randomize(g: Game, seed: number, now: number) {
  const set = randomRoleSet({
    script: g.script,
    players: g.players.length,
    counts: setupCounts(g)!,
    cursed: ownCurses(g),
    random: seeded(seed),
  });
  assert.ok(set, `${g.script} ${g.players.length}: no role set`);
  execute(g, host, { action: 'setRoleSet', ...set }, now);
  return set;
}
// The setup picks of the form, as the Storyteller would choose them.
const picks = (g: Game) =>
  Object.fromEntries(
    Object.entries(storytellerPicks(g)).filter(([key]) =>
      /^(bluff\d|curse_|fractured(Role|Next)(_2)?$|redHerring$|charge_)/.test(
        key,
      ),
    ),
  );

for (const script of SCRIPTS)
  void test(`${script}: Randomize passes the setup checks at every player count`, () => {
    for (let n = minPlayers(script); n <= maxPlayers(script); n++)
      for (let run = 0; run < RUNS; run++) {
        const at = `${script} ${n} players, run ${run}`;
        const g = lobby(script, n);
        const counts = setupCounts(g)!;
        const set = randomize(g, n * 1000 + run, 1);
        // The table's counts, different roles of this script that fit the
        // table, and the Cursed count of different curses.
        for (const team of TEAM_ORDER)
          assert.equal(
            set.roles.filter((id) => role(id)?.team === team).length,
            counts[team],
            `${at}: ${team}`,
          );
        assert.equal(new Set(set.roles).size, n, at);
        assert.ok(
          set.roles.every((id) =>
            scriptRoles(script).some((r) => r.id === id && fitsTable(r, n)),
          ),
          at,
        );
        assert.equal(set.curses.length, cursedCount(g), at);
        // All different, unless a Celestial asks for more than there are.
        assert.equal(
          repeatsIn(set.curses),
          curseRepeats(ownCurses(g), cursedCount(g)),
          at,
        );
        assert.ok(
          set.curses.every((id) => CURSES.some((k) => k.id === id)),
          at,
        );
        // Saved as the role set; the Roles step has nothing left to do,
        // and no seat has a role and no player a curse yet.
        assert.deepEqual(g.roleSet?.roles, set.roles, at);
        assert.deepEqual(g.roleSet?.curses, set.curses, at);
        assert.deepEqual(
          setupChecks(g).filter((c) => c.step === 'roles'),
          [],
          at,
        );
        assert.ok(
          g.players.every((p) => !p.role && !p.curse),
          at,
        );
        // Placed on seats and with the setup picks made, nothing is left.
        placeRoleSet(g, 2);
        execute(g, host, { action: 'saveSetup', ...picks(g) }, 3);
        assert.deepEqual(
          setupChecks(g).map((c) => c.text),
          [],
          at,
        );
        execute(g, host, { action: 'start', confirmSetup: true }, 4);
        assert.equal(g.phase, 'night', at);
      }
  });

void test('Randomize never puts a role on a seat or a curse on a player', () => {
  for (const script of SCRIPTS) {
    const g = lobby(script, 9);
    // A fresh lobby: every seat stays empty and uncursed.
    randomize(g, 1, 1);
    assert.ok(
      g.players.every((p) => !p.role && !p.curse),
      script,
    );
    // Placed and cursed seats keep what they had, or lose a role that left
    // the set; nobody gets a role or a curse they did not have.
    placeRoleSet(g, 2);
    execute(g, host, { action: 'saveSetup', ...picks(g) }, 3);
    for (let run = 0; run < RUNS; run++) {
      const before = g.players.map((p) => ({ role: p.role, curse: p.curse }));
      randomize(g, 100 + run, 4 + run);
      g.players.forEach((p, i) => {
        assert.ok(p.role === before[i].role || !p.role, `${script} ${p.name}`);
        assert.ok(
          p.curse === before[i].curse || !p.curse,
          `${script} ${p.name}`,
        );
      });
    }
  }
});

void test('Randomize gives a new set from another draw and none for a table it cannot fill', () => {
  const g = lobby('horrors', 10);
  const draw = (seed: number) =>
    randomRoleSet({
      script: g.script,
      players: 10,
      counts: setupCounts(g)!,
      cursed: ownCurses(g),
      random: seeded(seed),
    })!.roles.join(',');
  assert.ok(new Set([1, 2, 3, 4, 5].map(draw)).size > 1);
  // Counts that don't add up to the table, or more Horrors than the script
  // has.
  const counts = setupCounts(g)!;
  assert.equal(
    randomRoleSet({ script: 'horrors', players: 11, counts, cursed: 1 }),
    null,
  );
  assert.equal(
    randomRoleSet({
      script: 'horrors',
      players: 10,
      counts: { ...counts, townsfolk: counts.townsfolk - 3, demon: 4 },
      cursed: 1,
    }),
    null,
  );
});

void test('with every Villager in play Fractured is left out; with every Villager cursed the Detective is', () => {
  const villagers = scriptRoles('horrors').filter(
    (r) => r.team === 'townsfolk',
  ).length;
  const counts = {
    townsfolk: villagers,
    outsider: 0,
    traveler: 0,
    minion: 1,
    demon: 1,
  };
  for (let run = 0; run < RUNS; run++) {
    const full = randomRoleSet({
      script: 'horrors',
      players: villagers + 2,
      counts,
      cursed: 5,
      random: seeded(run),
    })!;
    assert.ok(!full.curses.includes('fractured'));
    const cursed = randomRoleSet({
      script: 'horrorsPlus',
      players: 5,
      counts: { ...counts, townsfolk: 3 },
      cursed: 3,
      random: seeded(run),
    })!;
    assert.ok(!cursed.roles.includes('detective'));
  }
});
