// The positive list of setups the server deals: one complete Standard role
// set per family at every table size from five to ten, each Balanced, each
// covering the roles it names, and the committed coverage report built
// from rehearsing all of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROLE_PRESETS } from '../lib/game/hof/presets.ts';
import { BALANCE_MARGIN, teamStrength } from '../lib/game/hof/strength.ts';
import { clueOptions } from '../lib/game/storyteller/clues.ts';
import { standardRoleIds } from '../lib/game/storyteller/coverage.ts';
import {
  casesFrom,
  compare,
  PERSONALITIES,
} from '../lib/game/storyteller/lookahead.ts';
import {
  AUTOMATIC_SETUPS,
  EXCLUDED_ROLES,
  PLUS_SETUPS,
  setupById,
  setupMatching,
  setupsFor,
} from '../lib/game/storyteller/setups.ts';
import {
  AUTOMATIC_MAX_SEATS,
  AUTOMATIC_MIN_SEATS,
  CURSES,
  TEAM_COUNTS,
  role,
  scriptRoles,
} from '../lib/game/types.ts';
import { rehearse } from './rehearsal.ts';

const sorted = (ids: readonly string[]) => [...ids].sort();
const contentOf = (roles: readonly string[], curses: readonly string[]) =>
  `${sorted(roles).join()}/${sorted(curses).join()}`;
const team = (id: string) => role(id)?.team ?? '';
const standard = scriptRoles('horrors').map((r) => r.id);
const plusOnly = scriptRoles('horrorsPlus')
  .map((r) => r.id)
  .filter((id) => !standard.includes(id));

void test('every size from five to ten has one complete, Balanced Standard set per family', () => {
  const families = ['Lanterns', 'Locked doors', 'Fear and fire'];
  for (let n = AUTOMATIC_MIN_SEATS; n <= AUTOMATIC_MAX_SEATS; n++) {
    const mine = setupsFor(n);
    assert.deepEqual(
      mine.map((s) => s.name),
      families,
      `${n} seats`,
    );
    const [villagers, cursed, travelers, haunts, horrors] = TEAM_COUNTS[n];
    for (const s of mine) {
      const label = s.id;
      assert.equal(
        s.id,
        `horrors-${n}-${s.name.toLowerCase().replace(/\s+/g, '-')}`,
      );
      assert.equal(s.roles.length, n, label);
      assert.equal(new Set(s.roles).size, n, label);
      assert.ok(
        s.roles.every((id) => standard.includes(id)),
        label,
      );
      assert.ok(
        s.roles.every((id) => !plusOnly.includes(id)),
        label,
      );
      const of = (t: string) => s.roles.filter((id) => team(id) === t).length;
      assert.deepEqual(
        [of('townsfolk'), of('traveler'), of('minion'), of('demon')],
        [villagers, travelers, haunts, horrors],
        label,
      );
      assert.equal(s.curses.length, cursed, label);
      assert.equal(new Set(s.curses).size, s.curses.length, label);
      assert.ok(
        s.curses.every((c) => CURSES.some((k) => k.id === c)),
        label,
      );
      if (n < 7) assert.deepEqual(s.curses, [], label);
      const strength = teamStrength({
        roles: [...s.roles],
        curses: [...s.curses],
        script: 'horrors',
        players: n,
      })!;
      assert.deepEqual(strength.unrated, [], label);
      assert.ok(Math.abs(strength.lean!) <= BALANCE_MARGIN, label);
      assert.equal(strength.verdict, 'Balanced', label);
    }
  }
  // Eight to ten seats are the Storyteller's own presets, as they stand.
  const presets = ROLE_PRESETS.filter((p) => p.version === 'horrors');
  assert.equal(presets.length, 9);
  for (const p of presets) {
    const s = setupById(p.id)!;
    assert.equal(s.preset, p.id);
    assert.deepEqual(
      [s.name, s.players, sorted(s.roles), sorted(s.curses)],
      [p.name, p.players, sorted(p.roles), sorted(p.curses)],
    );
  }
  assert.ok(
    AUTOMATIC_SETUPS.filter((s) => s.players < 8).every((s) => !s.preset),
  );
});

void test('every ready-made set of both versions is Balanced, no two are the same, and Plus’s sets deal every Plus role', () => {
  const seen = new Map<string, string>();
  for (const [script, sets] of [
    ['horrors', AUTOMATIC_SETUPS],
    ['horrorsPlus', PLUS_SETUPS],
  ] as const)
    for (const s of sets) {
      const { roles, curses, players } = s;
      const { verdict } = teamStrength({
        roles: [...roles],
        curses: [...curses],
        script,
        players,
      })!;
      assert.equal(verdict, 'Balanced', s.id);
      const content = contentOf(roles, curses);
      assert.equal(seen.get(content), undefined, `${s.id} is like`);
      seen.set(content, s.id);
    }
  // The presets a Storyteller picks from are all among them.
  for (const p of ROLE_PRESETS)
    assert.ok(seen.has(contentOf(p.roles, p.curses)), p.id);
  const dealt = new Set(PLUS_SETUPS.flatMap((s) => s.roles));
  assert.deepEqual(
    plusOnly.filter((id) => !dealt.has(id)),
    [],
  );
});

void test('every active Standard role and every curse is dealt by some setup; nothing Plus-only is', () => {
  const dealt = new Set(AUTOMATIC_SETUPS.flatMap((s) => s.roles));
  assert.deepEqual(
    sorted([...dealt, ...EXCLUDED_ROLES]),
    sorted(standardRoleIds()),
  );
  assert.deepEqual(EXCLUDED_ROLES, []);
  assert.deepEqual(
    sorted([...new Set(AUTOMATIC_SETUPS.flatMap((s) => s.curses))]),
    sorted(CURSES.map((c) => c.id)),
  );
  assert.ok(plusOnly.length > 0);
  assert.ok(plusOnly.every((id) => !dealt.has(id)));
});

void test('a size outside five to ten has no setup, and a role set is matched by its contents alone', () => {
  assert.deepEqual(setupsFor(4), []);
  assert.deepEqual(setupsFor(11), []);
  assert.deepEqual(setupsFor(0), []);
  for (const s of AUTOMATIC_SETUPS) {
    const turned = [...s.roles.slice(2), ...s.roles.slice(0, 2)];
    assert.equal(setupMatching(turned, [...s.curses].reverse())?.id, s.id);
    // One role less, a role twice, or another curse matches nothing.
    assert.equal(setupMatching(s.roles.slice(1), s.curses), undefined);
    assert.equal(setupMatching([...s.roles, s.roles[0]], s.curses), undefined);
    assert.equal(setupMatching(s.roles, [...s.curses, 'drunk']), undefined);
  }
  assert.equal(setupById('horrors-8-nothing'), undefined);
});

void test('the committed coverage, opportunity and lookahead reports are what rehearsing every setup gives now [slow]', async () => {
  const read = (name: string) =>
    readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8');
  const { rehearsals, rite, report, opportunities, lookahead } =
    await rehearse();
  assert.equal(read('storyteller-standard-coverage.md'), report);
  assert.equal(read('storyteller-opportunities.md'), opportunities);
  assert.equal(read('storyteller-lookahead.md'), lookahead);
  // The lookahead replays the clues the server really gave: its live rule
  // picks each one again, and every game with the Rite completed it.
  for (const r of [...rehearsals, ...rite]) {
    const steps = r.steps;
    for (const c of casesFrom({ name: r.secret, source: 'rite', steps })) {
      const step = steps.find((s) => s.before === c.g)!.step;
      const picked = compare(c, PERSONALITIES[0]).greedy!.id;
      const clue = clueOptions(c.g, c.task).candidates.find(
        (x) => x.id === picked,
      )!;
      for (const [key, value] of Object.entries(clue.fields))
        assert.equal(
          step.kind === 'night-task' && step.fields[key],
          value,
          c.name,
        );
    }
  }
  for (const r of rite) {
    assert.equal(r.game.phase, 'ended', `${r.setup.id} ${r.secret}`);
    assert.equal(r.game.rite?.status, 'complete', `${r.setup.id} ${r.secret}`);
  }
  // Every rehearsed game ended with a winner.
  assert.ok(rehearsals.length >= AUTOMATIC_SETUPS.length * 2);
  for (const r of rehearsals) {
    assert.equal(r.game.phase, 'ended', `${r.setup.id} ${r.secret}`);
    // A choice with nothing to tie to records the choice and nothing more.
    for (const o of r.director?.opportunities ?? [])
      if (!o.available) {
        assert.equal(o.eligible, false);
        assert.equal(o.delivered, false);
        assert.equal(o.thread, undefined);
      }
  }
});
