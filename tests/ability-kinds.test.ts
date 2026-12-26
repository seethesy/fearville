// Every ability that opens a night choice card has one of the eight kinds,
// and the marks the kinds share follow the motion rules: at most 1.3s,
// transform and opacity only, the same for every role of a kind, never a
// team colour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ABILITY_KINDS,
  MARK_LENGTH,
  ROLE_KINDS,
  cardKind,
  markLength,
  revealKind,
} from '../lib/game/ability-kinds.ts';
import { ALL_ROLES, role } from '../lib/game/types.ts';
import { MOTION } from '../lib/motion.ts';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { beginNight } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8');

/** The role cases of a choice spec switch: each opens a night choice card. */
function cardRoles(path: string, fn: string) {
  const source = read(path);
  const start = source.indexOf(`function ${fn}(`);
  assert.ok(start >= 0, `${fn} in ${path}`);
  const body = source.slice(start, source.indexOf('\n}\n', start));
  return [...body.matchAll(/case '([a-z]+)':/g)].map((m) => m[1]);
}

const CARD_ROLES = [
  ...cardRoles('../lib/game/hof/night.ts', 'roleChoiceSpec'),
  ...cardRoles('../lib/game/hms/choices.ts', 'choiceSpec'),
];

void test('every ability that opens a night choice card, in both scripts, has a kind', () => {
  assert.ok(CARD_ROLES.length > 30);
  const missing = CARD_ROLES.filter((id) => !cardKind(id));
  assert.deepEqual(missing, []);
  // The Nightmare's later redirect is a second card ability of its own kind.
  assert.ok(cardKind('nightmare', true));
  assert.notEqual(cardKind('nightmare', true), cardKind('nightmare'));
});

void test('every role has a kind, and only real roles and the eight kinds are listed', () => {
  for (const r of ALL_ROLES) {
    const kinds = ROLE_KINDS[r.id];
    assert.ok(kinds?.card || kinds?.other, r.id);
  }
  for (const [id, kinds] of Object.entries(ROLE_KINDS)) {
    assert.ok(role(id), id);
    for (const kind of Object.values(kinds))
      assert.ok(ABILITY_KINDS.includes(kind), `${id}: ${kind}`);
  }
  // A role listed with a card ability opens one.
  for (const [id, kinds] of Object.entries(ROLE_KINDS))
    if (kinds.card) assert.ok(CARD_ROLES.includes(id), id);
});

void test('a role with no card shows its mark on the reveal; a role with a card does not', () => {
  assert.equal(revealKind('vigilante'), 'declaration');
  assert.equal(revealKind('pastor'), 'passive');
  assert.equal(revealKind('detective'), null);
  assert.equal(revealKind(''), null);
});

void test('each of the eight kinds is used and its mark plays in at most 1.3 seconds', () => {
  const used = new Set(
    Object.values(ROLE_KINDS).flatMap((k) => Object.values(k)),
  );
  assert.deepEqual([...used].sort(), [...ABILITY_KINDS].sort());
  assert.equal(MOTION.abilityMark, 1300);
  for (const kind of ABILITY_KINDS) {
    assert.ok(MARK_LENGTH[kind] > 0 && markLength(kind) <= 1300, kind);
  }
  assert.equal(markLength(null), 0);
});

void test('Good and Evil roles of one kind share one mark', () => {
  const team = (id: string) => role(id)!.team;
  const evil = (id: string) => ['minion', 'demon'].includes(team(id));
  for (const kind of ['protect', 'curse-or-control', 'learn'] as const) {
    const roles = CARD_ROLES.filter((id) => cardKind(id) === kind);
    assert.ok(roles.some(evil) && roles.some((id) => !evil(id)), kind);
  }
  // The mark is drawn from its kind alone: no team, role or outcome input.
  const mark = read('../components/ability-mark.tsx');
  const props = mark.slice(mark.indexOf('export function AbilityMark'));
  assert.match(
    props,
    /kind: AbilityKind;\s+index\?: number;\s+count\?: number;\s+\}/,
  );
  const code = mark
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  assert.doesNotMatch(code, /team|alignment|evil|good/i);
});

void test('the marks and the sent card animate only transform and opacity, in no team colour', () => {
  const css = read('../app/styles/motion.css');
  const section = css.slice(css.indexOf('/* Role ability cards'));
  for (const [, name, body] of section.matchAll(
    /@keyframes ([\w-]+) \{([\s\S]*?)\n\}/g,
  )) {
    const props = [...body.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
    for (const prop of props)
      assert.ok(['opacity', 'transform'].includes(prop), `${name}: ${prop}`);
  }
  const drawn = read('../app/globals.css');
  const marks = drawn.slice(
    drawn.indexOf('/* The eight ability marks'),
    drawn.indexOf("/* The puzzle of a player's vigil"),
  );
  assert.doesNotMatch(
    marks + section,
    /--team|#86c17f|#e0675a|#dcae4f|#ad93dc|filter/,
  );
});

void test('the view gives a card the kind of the role the player believes they hold, and none when masked', () => {
  const g = newGame('KINDS', 'Host');
  g.players = ['basilisk', 'drunk', 'doctor', 'watchman', 'monster'].map(
    (r, i) => ({ ...newPlayer('Player ' + (i + 1), i + 1), role: r, shown: r }),
  );
  // The Drunk believes they are the Detective.
  g.players[1].shown = 'detective';
  beginNight(g, 1);
  const seen = (i: number) =>
    view(g, { id: g.players[i].id, host: false }, 1, 2).nightChoice;
  assert.equal(seen(0)?.kind, 'curse-or-control');
  assert.equal(seen(1)?.kind, 'learn');
  g.players[1].curse = 'amnesiac';
  assert.equal(seen(1)?.kind, null);
  assert.equal(seen(1)?.task, 'choice');
});
