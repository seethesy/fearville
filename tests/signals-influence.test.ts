// What public evidence may change once it is allowed to: which clue of a few
// near ties is given, and nothing else.
import assert from 'node:assert/strict';
import test from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { ENGINE } from '../lib/ai-games/state.ts';
import {
  INFLUENCE_RELEASED,
  influenceOf,
  mayInfluence,
} from '../lib/game/signals/gate.ts';
import type { Projection } from '../lib/game/signals/graph.ts';
import { SOCIAL_CAP } from '../lib/game/signals/lean.ts';
import { influenceEnabled } from '../lib/flags/catalog.ts';
import {
  INFLUENCE_TERMS,
  LISTENING_TERMS,
} from '../lib/game/online/listening.ts';
import {
  commitProposal,
  propose,
  staleness,
  withdrawConsent,
  withoutScoring,
  type DirectorState,
  type Proposal,
  type Turn,
} from '../lib/game/storyteller/director.ts';
import { CLOSE_CALL, FIRST_POLICY } from '../lib/game/storyteller/score.ts';
import { newOnline, type Game } from '../lib/game/types.ts';
import { readConfig } from '../scripts/wrangler-config.mjs';
import { DIVIDED, librarian, WINDOW } from './signals-scene.ts';
import { play } from './signals-trial.ts';

const stepAt = (g: Game, d: DirectorState, evidence?: Projection | null) =>
  propose(g, d, 1, WINDOW, undefined, evidence) as Proposal;

/** The example with a secret under which `DIVIDED` changes the clue. */
function changed() {
  for (let i = 0; i < 50; i++) {
    const { g, d } = librarian('secret ' + i);
    const p = stepAt(g, d, DIVIDED);
    if (p.leaning!.why === 'changed') return { g, d, p, plain: stepAt(g, d) };
  }
  throw new Error('No secret gave a near tie to change.');
}

void test('a replay shows the mechanical pick, the difference and why, and keeps none of it', () => {
  const { g, d, p, plain } = changed();
  const { baseline, selected, pool } = p.leaning!;
  const at = (id: string | null) => pool.find((l) => l.id === id)!;
  assert.equal(p.evidence, DIVIDED.watermark);
  assert.notEqual(selected, baseline);
  assert.notDeepEqual(p.step, plain.step);
  assert.match(at(selected).reason, /^controversy:s\d$/);
  assert.ok(at(selected).difference > at(baseline).difference);
  assert.ok(at(selected).difference <= SOCIAL_CAP);
  assert.ok(at(baseline).base - at(selected).base <= CLOSE_CALL);
  // Another true clue for the same player at the same moment.
  assert.equal(p.fact!.sound, true);
  for (const key of ['key', 'choice', 'phase', 'night', 'day', 'cost'] as const)
    assert.equal(p[key], plain[key]);
  const done = commitProposal(g, d, p, 1, WINDOW, DIVIDED) as Turn;
  assert.doesNotMatch(
    JSON.stringify(done),
    /controversy|watermark|leaning|"(evidence|heat|baseline|difference)"/,
  );
  assert.equal(done.director.facts.length, d.facts.length + 1);
  // What was not moved by evidence carries nothing of it.
  assert.equal(plain.evidence, undefined);
  assert.equal(plain.leaning, undefined);
});

void test('what moved the clue must still stand when it is given', () => {
  const { g, d, p, plain } = changed();
  const why = (x: Proposal, state = d, now?: Projection | null) =>
    staleness(g, state, x, 1, WINDOW, now);
  assert.equal(why(p, d, DIVIDED), null);
  assert.equal(why(p, d, null), 'stale-evidence');
  assert.equal(why(p), 'stale-evidence');
  assert.equal(why(p, d, { ...DIVIDED, watermark: 'x' }), 'stale-evidence');
  assert.equal(why(p, withdrawConsent(d), DIVIDED), 'stale-consent');
  assert.deepEqual(commitProposal(g, d, p, 1, WINDOW, null), {
    refused: 'stale-evidence',
  });
  // The mechanical proposal asks nothing of it.
  assert.equal(why(plain, d, DIVIDED), null);
  // Given once, it is not given again.
  const done = commitProposal(g, d, p, 1, WINDOW, DIVIDED) as Turn;
  assert.equal(
    staleness(
      done.game,
      done.director,
      { ...p, revision: 2 },
      2,
      WINDOW,
      DIVIDED,
    ),
    'duplicate',
  );
});

void test('without usable evidence the pick is the mechanical one, ties and all', () => {
  const broken = { ...DIVIDED, controversies: null } as unknown as Projection;
  for (let i = 0; i < 20; i++) {
    const { g, d } = librarian('secret ' + i);
    const plain = stepAt(g, d);
    for (const evidence of [
      undefined,
      null,
      { ...DIVIDED, controversies: [] },
      broken,
    ]) {
      const { leaning: _leaning, unranked, ...p } = stepAt(g, d, evidence);
      assert.deepEqual(p, plain);
      // Evidence that cannot be weighed is told to the log, not the table.
      assert.equal(!!unranked, evidence === broken);
    }
    // Neutral picks rank nothing, so there is nothing to move.
    const neutral = withoutScoring(g, d)!;
    const drawn = stepAt(neutral.game, neutral.director);
    const { leaning: _leaning, ...same } = stepAt(
      neutral.game,
      neutral.director,
      DIVIDED,
    );
    assert.deepEqual(same, drawn);
    // A spent story budget leaves the neutral pick.
    const spent = { ...d, story: { left: 0, threads: {} } };
    const { leaning: _none, ...poor } = stepAt(g, spent, DIVIDED);
    assert.deepEqual(poor, stepAt(g, spent));
  }
});

void test('evidence moves nothing but a working Librarian’s or Teacher’s clue', () => {
  const kinds = new Map<string, number>();
  let moved = 0;
  // Every turn of a game, worked out with and without it.
  const turn: typeof ENGINE.turn = (g, d, revision, now, evidence, talk) => {
    const at = (heard?: typeof evidence) =>
      d && propose(g, d, revision, now, undefined, heard, talk);
    const [alone, with_] = [at(), at(evidence)];
    if (alone && 'step' in alone && with_ && 'step' in with_) {
      const kind =
        alone.step.kind === 'night-task'
          ? alone.step.task.split(':')[0]
          : alone.step.kind;
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
      const { leaning, evidence: mark, ...rest } = with_;
      if (leaning?.why !== 'changed') assert.deepEqual(rest, alone);
      else {
        moved++;
        assert.ok(mark);
        assert.match(kind, /^(hoflibrarian|teacher)$/);
        assert.equal(alone.opportunity?.impaired, undefined);
        assert.equal(with_.fact!.recipient, alone.fact!.recipient);
        assert.equal(with_.fact!.sound, true);
      }
    } else assert.deepEqual(with_, alone);
    return ENGINE.turn(g, d, revision, now, evidence, talk);
  };
  // Two games or more, up to one with a near tie.
  for (let i = 1; i <= 30 && (i <= 2 || !moved); i++) {
    const t = play({
      seed: `trial-${i}`,
      seats: 10,
      refresh: true,
      influence: true,
      turn,
    });
    assert.equal(t.faults, 0);
    assert.ok(t.clues.every((c) => c.sound || !c.moved));
  }
  assert.ok(moved, 'no game had a near tie to move');
  assert.ok(kinds.size > 5);
});

void test('a table where few or none type is played by its mechanics', () => {
  // A game with a near tie: what is said there changes what happens.
  const found = Array.from({ length: 30 }, (_, i) => `trial-${i + 1}`)
    .values()
    .map((seed) => {
      const o = { seed, seats: 10, refresh: true } as const;
      return { o, alone: play({ ...o, listen: false }) };
    })
    .find(
      ({ o, alone }) =>
        !isDeepStrictEqual(
          play({ ...o, influence: true }).events,
          alone.events,
        ),
    );
  assert.ok(found, 'no game had a near tie to move');
  const { o, alone } = found;
  // Everything is said elsewhere: there is no evidence at all.
  const silent = play({ ...o, influence: true, typing: () => false });
  assert.equal(silent.observations.length, 0);
  assert.deepEqual(silent.events, alone.events);
  // Players who say nothing are no less and no more than the subject of
  // what the others say.
  const some = play({ ...o, influence: true, typing: (n) => n <= 5 });
  assert.ok(some.observations.length);
  assert.ok(some.observations.every((x) => Number(x.speaker.slice(1)) <= 5));
  assert.equal(some.faults, 0);
  // One player who types alone divides nobody, however much they accuse.
  const one = play({ ...o, influence: true, typing: (n) => n === 1 });
  assert.ok(one.observations.length);
  assert.deepEqual(one.events, alone.events);
});

void test('only an unrated game under an agreement that says so may use it', () => {
  assert.equal(INFLUENCE_RELEASED, false);
  assert.notEqual(INFLUENCE_TERMS, LISTENING_TERMS);
  const allowed = () => {
    const { g, d } = librarian();
    const seats = g.players.map((p) => p.id);
    g.online = {
      ...newOnline(),
      listening: { agreed: seats, seats, terms: INFLUENCE_TERMS },
    };
    return { g, d };
  };
  const base = allowed();
  assert.equal(mayInfluence(base.g, base.d), true);
  const edits: ((x: { g: Game; d: DirectorState }) => void)[] = [
    ({ g }) => (g.online!.listening!.terms = LISTENING_TERMS),
    ({ g }) => delete g.online!.listening!.terms,
    ({ g }) => (g.online!.listening!.closed = true),
    ({ g }) => delete g.online!.listening,
    ({ g }) => delete g.online,
    ({ g }) => delete g.automatic,
    ({ g }) => delete g.director,
    ({ g }) => (g.ranked = true),
    ({ g }) => (g.sandbox = true),
    ({ d }) => (d.policy = FIRST_POLICY),
    ({ g }) => (g.director!.policy = 'clue-utility-9'),
  ];
  for (const edit of edits) {
    const x = allowed();
    edit(x);
    assert.equal(mayInfluence(x.g, x.d), false, String(edit));
  }
});

void test('a trial opens on staging, by its own setting, and nowhere else', () => {
  type Vars = Record<string, unknown>;
  const { vars, env } = readConfig('wrangler.jsonc') as unknown as {
    vars: Vars;
    env: Record<string, { vars: Vars }>;
  };
  assert.equal(influenceOf(env.staging.vars), 'trial');
  assert.equal(influenceOf(env.production.vars), 'closed');
  assert.equal(influenceOf(vars), 'closed');
  // The setting opens nothing for players even where it was copied to.
  const on = { PUBLIC_INFLUENCE_TRIAL: 'on' };
  for (const ENVIRONMENT of ['production', 'local', 'preview', '', undefined])
    assert.equal(influenceOf({ ...on, ENVIRONMENT }), 'closed');
  // Staging alone does not open it either.
  for (const PUBLIC_INFLUENCE_TRIAL of ['off', '', true, undefined])
    assert.equal(
      influenceOf({ ENVIRONMENT: 'staging', PUBLIC_INFLUENCE_TRIAL }),
      'closed',
    );
});

void test('its switch starts off and needs scoring and reading on as well', () => {
  const flags = (switches: Record<string, 'on' | 'off'>) => ({
    switches,
    maintenance: null,
    builds: {},
  });
  const all = { ai: 'on', 'ai.text': 'on', 'ai.text.influence': 'on' } as const;
  assert.equal(influenceEnabled(flags(all)), true);
  assert.equal(influenceEnabled(flags({ ai: 'on', 'ai.text': 'on' })), false);
  for (const key of [...Object.keys(all), 'ai.scoring'])
    assert.equal(influenceEnabled(flags({ ...all, [key]: 'off' })), false, key);
});
