// What a Good CPU player shares, with whom and when, and what a statement is
// worth once somebody else passes it on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { entriesOf } from '../lib/ai-games/entries.ts';
import { step } from '../lib/ai-games/match.ts';
import { ENGINE, type Match } from '../lib/ai-games/state.ts';
import type { MatchEvent } from '../lib/ai-games/events.ts';
import { placeDecision } from '../lib/game/cpu/company.ts';
import { trusted } from '../lib/game/cpu/share.ts';
import { talkDecision } from '../lib/game/cpu/talk.ts';
import { sentence } from '../lib/game/cpu/talk-text.ts';
import { think } from '../lib/game/cpu/think.ts';
import type {
  Claim,
  Fact,
  Result,
  Sight,
  Skill,
} from '../lib/game/cpu/types.ts';
import { aiSettings, only, play } from './ai-table.ts';
import { dealt, forget, says, sightOf, until, whispers } from './cpu-seat.ts';

const SKILLS: Skill[] = ['New', 'Casual', 'Skilled', 'Expert'];
const EIGHT = [
  'detective',
  'doctor',
  'pastor',
  'teacher',
  'vigilante',
  'jester',
  'basilisk',
  'monster',
];
/** A Discovery in which nobody has said or learned a thing. */
function table(skill: Skill, seed = 'share'): Match {
  const m = forget(
    until(
      dealt('horrors', EIGHT, seed, { skill, archetype: 'Sleuth' }),
      (x) => x.game.phase === 'discovery',
    ),
  );
  m.open.rooms = [];
  m.open.together = [];
  return m;
}
const half = () => 0.5;
const no: Result = { ability: 'detective', seats: ['s2', 's3'], yes: false };
const yes: Result = { ability: 'detective', seats: ['s7', 's8'], yes: true };

/**
 * An Expert Detective in seat 1 who has reason to trust seat 2 and nobody
 * else: their answer clears seats 2 and 3, and seat 3 claims their role.
 */
function detective(): Match {
  const m = table('Expert');
  const mind = m.minds[0];
  mind.leans = {};
  mind.results = [
    { night: 1, result: no },
    { night: 2, result: yes },
  ];
  says(m, 's3', { kind: 'role', role: 'detective' });
  return m;
}
/** What seat 1 says in `turns` turns to speak, in private with `others`. */
function speaks(m: Match, others: string[], turns: number, living = 8) {
  if (others.length) m.open.rooms = [{ id: 1, seats: ['s1', ...others] }];
  const said: Claim[] = [];
  for (let i = 0; i < turns; i++) {
    const sight = withLiving(sightOf(m, 's1'), living);
    const claim = talkDecision(sight, think(sight), half, 'day').value;
    if (!claim) break;
    said.push(claim);
    if (others.length) whispers(m, 's1', others, claim);
    else says(m, 's1', claim);
  }
  return said;
}
const withLiving = (sight: Sight, living: number): Sight => ({
  ...sight,
  view: {
    ...sight.view,
    players: sight.view.players.map((p, i) => ({
      ...p,
      publicAlive: i < living,
    })),
  },
});
const facts = (said: Claim[]) =>
  said.filter((c) => c.kind === 'role' || c.kind === 'result');

void test('an Expert Detective tells the one player they trust what they learned, and not the table', () => {
  const m = detective();
  const sight = sightOf(m, 's1');
  const thought = think(sight);
  assert.deepEqual(trusted(sight, thought), ['s2']);
  const place = placeDecision(sight, thought, half);
  assert.deepEqual(place.value, { to: 'aside', seat: 's2' }, place.label);
  assert.match(place.why, /I trust .+ something they should know/);

  const aloud = speaks(detective(), [], 4);
  assert.deepEqual(facts(aloud), []);
  // Nor does a reason give it away.
  for (const c of aloud)
    if (c.kind === 'accuse') assert.notEqual(c.ground?.kind, 'result');
  const aside = speaks(detective(), ['s2'], 4);
  assert.ok(
    aside.some((c) => c.kind === 'result'),
    JSON.stringify(aside),
  );
  // Somebody they do not trust hears none of it.
  assert.deepEqual(facts(speaks(detective(), ['s3'], 4)), []);
});

void test('once the next vote can end the game, the same Detective tells everybody', () => {
  const m = detective();
  const sight = withLiving(sightOf(m, 's1'), 4);
  const place = placeDecision(sight, think(sight), half);
  assert.equal(place.label, 'the open table');
  assert.match(place.why, /next vote can end the game/);
  const said = speaks(detective(), [], 3, 4);
  assert.ok(
    said.some((c) => c.kind === 'result'),
    JSON.stringify(said),
  );
});

void test('a statement that is passed on moves its listener less, and names who made it', () => {
  const mine: Fact = { kind: 'role', role: 'detective' };
  const found: Fact = { kind: 'result', night: 1, result: yes };
  for (const skill of SKILLS)
    for (const [fact, about, me] of [
      [mine, 's3', 's1'],
      [found, 's7', 's5'],
    ] as const) {
      const moved = (by: string, claim: Claim) => {
        const m = table(skill);
        const now = () => think(sightOf(m, me)).evil[about];
        const before = now();
        whispers(m, by, [me], claim);
        return now() - before;
      };
      const own = moved('s3', fact);
      const passed = moved('s2', { kind: 'told', by: 's3', fact });
      assert.ok(passed > 0, `${skill}: ${fact.kind} moved ${passed}`);
      assert.ok(passed < own, `${skill}: ${fact.kind} ${passed} and ${own}`);
    }
  assert.equal(
    sentence({ kind: 'told', by: 's3', fact: mine }, 's2', () => 'Oskar'),
    'Oskar told me: “I am the Detective.”',
  );
});

void test('what is passed on counts once, and not at all beside the person’s own words', () => {
  const m = table('Skilled');
  const evil = () => think(sightOf(m, 's2')).evil.s7;
  const fact: Fact = { kind: 'result', night: 1, result: yes };
  const told: Claim = { kind: 'told', by: 's3', fact };
  const start = evil();
  whispers(m, 's6', ['s2'], told);
  const once = evil();
  assert.ok(once > start);
  whispers(m, 's4', ['s2'], told);
  assert.ok(Math.abs(evil() - once) < 1e-9);
  says(m, 's3', fact);
  const own = evil();
  assert.ok(own > once);
  whispers(m, 's5', ['s2'], told);
  assert.ok(Math.abs(evil() - own) < 1e-9);
});

void test('a new player trusts whoever confides in them, and an Expert hardly does', () => {
  const warmed = (skill: Skill) => {
    const m = table(skill);
    const evil = () => think(sightOf(m, 's1')).evil.s8;
    const before = evil();
    whispers(m, 's8', ['s1'], { kind: 'role', role: 'hunter' });
    return before - evil();
  };
  assert.ok(warmed('New') > 0.05);
  assert.ok(warmed('Expert') < 0.02);
});

void test('what Good players say among themselves changes no choice of Evil that night', () => {
  let changed = 0;
  for (let i = 0; i < 8; i++) {
    const m = until(
      dealt('horrors', EIGHT, `apart-${i}`),
      (x) =>
        x.ending !== undefined ||
        (x.game.phase === 'night' && x.game.night === 2),
    );
    if (m.ending) continue;
    const evil = new Set(
      m.minds.filter((x) => x.side === 'evil').map((x) => x.seat),
    );
    const other = JSON.parse(JSON.stringify(m)) as Match;
    for (const mind of other.minds)
      for (const line of mind.heard)
        if (!line.with.some((id) => evil.has(id))) {
          line.claim = { kind: 'role', role: 'hunter' };
          changed++;
        }
    const night = (x: Match) => {
      const events: MatchEvent[] = [];
      while (x.game.phase === 'night' && !x.ending) events.push(...step(x));
      return only(events, 'visit')
        .filter((e) => evil.has(e.seat))
        .map(({ seat, targets, choice }) => ({ seat, targets, choice }));
    };
    assert.deepEqual(night(other), night(m));
  }
  assert.ok(changed > 10, `only ${changed} lines were changed`);
  assert.ok(ENGINE);
});

void test('the log says why somebody shared a role or a result in private, and why one was kept', () => {
  let shared = 0;
  let kept = 0;
  for (let i = 0; i < 4; i++) {
    const { match, events } = play(aiSettings('horrors', 8, `log-${i}`));
    const seats = match.game.players.map((p) => ({ id: p.id, name: p.name }));
    const good = new Set(
      match.minds.filter((x) => x.side === 'good').map((x) => x.seat),
    );
    const entries = new Map(
      entriesOf(seats as never, events).map((e) => [e.n, e]),
    );
    const days = new Set<string>();
    for (const e of only(events, 'say')) {
      if (e.keeps) {
        kept++;
        assert.ok(good.has(e.seat));
        assert.match(e.keeps, /^I am the .+ I (trust nobody yet|trust .+)\.$/);
        assert.ok(entries.get(e.n)!.said.includes(e.keeps));
        // Once a day is enough.
        const day = `${e.seat} ${e.cycle}`;
        assert.ok(!days.has(day), day);
        days.add(day);
      }
      if (!e.to || !good.has(e.seat)) continue;
      if (e.claim?.kind !== 'role' && e.claim?.kind !== 'result') continue;
      shared++;
      assert.ok(e.choice.why.length > 10);
      assert.ok(e.trusts, 'whom they trust');
    }
  }
  assert.ok(shared > 5 && kept > 5, `${shared} shared and ${kept} kept`);
});
