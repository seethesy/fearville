// What an accusation rests on: what it is worth to those who hear it, what
// Evil gives for a reason, and that the log has it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { entriesOf } from '../lib/ai-games/entries.ts';
import { logOf } from '../lib/ai-games/log.ts';
import { markdownOf } from '../lib/ai-games/markdown.ts';
import type { Match } from '../lib/ai-games/state.ts';
import { invented, ownGround, pretext } from '../lib/game/cpu/reasons.ts';
import { sentence } from '../lib/game/cpu/talk-text.ts';
import { think } from '../lib/game/cpu/think.ts';
import type { Claim, Ground, Skill } from '../lib/game/cpu/types.ts';
import { aiSettings, only, play } from './ai-table.ts';
import { dealt, forget, says, sightOf, until, whispers } from './cpu-seat.ts';

const played = {
  id: 7,
  place: 1,
  of: 1,
  speeds: [8 as const],
  realMs: 60_000,
  app: 'build-1',
  policy: 'policy-1',
  bots: 3,
};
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
/** A first day on which nobody has said or noticed a thing. */
function table(skill: Skill, seed = 'reasons'): Match {
  const m = forget(
    until(
      dealt('horrors', EIGHT, seed, { skill }),
      (x) => x.game.phase === 'discovery',
    ),
  );
  m.open.rooms = [];
  m.open.together = [];
  return m;
}
const accuse = (target: string, ground?: Ground): Claim => ({
  kind: 'accuse',
  target,
  of: 'horror',
  ...(ground && { ground }),
});
/** How far what is said moves seat 2 about `about`. */
function moves(
  skill: Skill,
  about: string,
  ...said: ((m: Match) => void)[]
): number[] {
  const m = table(skill);
  const now = () => think(sightOf(m, 's2')).evil[about];
  const start = now();
  return said.map((f) => {
    f(m);
    return now() - start;
  });
}
const by =
  (seat: string, claim: Claim) =>
  (m: Match): void =>
    says(m, seat, claim);
/** Seat 4 was voted on, and `seat` voted to execute them. */
const voted = (m: Match, seat: string) =>
  m.open.ballots.push({
    day: 1,
    by: 's5',
    target: 's4',
    votes: { [seat]: true },
    count: 1,
    threshold: 5,
  });
const hunch: Ground = { kind: 'hunch' };
const result: Ground = { kind: 'result', by: 's1', night: 1 };
const same = (a: number, b: number, what: string) =>
  assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} and ${b}`);

void test('an accusation that is said again, or that others join, counts no more than the first', () => {
  for (const skill of SKILLS) {
    const [first, ...more] = moves(
      skill,
      's7',
      by('s1', accuse('s7', hunch)),
      by('s1', accuse('s7', hunch)),
      by('s3', accuse('s7', { kind: 'voice', of: 's1' })),
      by('s4', accuse('s7', hunch)),
      by('s5', accuse('s7', { kind: 'voice', of: 's4' })),
    );
    assert.ok(first > 0, skill);
    for (const now of more) same(now, first, skill);
  }
});

void test('two accusations for one result count once, and so do the result and an accusation for it', () => {
  for (const skill of SKILLS) {
    const [one, two] = moves(
      skill,
      's7',
      by('s1', accuse('s7', result)),
      by('s3', accuse('s7', result)),
    );
    assert.ok(one > 0, skill);
    same(two, one, skill);
    const [told, joined] = moves(
      skill,
      's7',
      by('s1', {
        kind: 'result',
        night: 1,
        result: { ability: 'detective', seats: ['s7', 's8'], yes: true },
      }),
      by('s3', accuse('s7', result)),
    );
    assert.ok(told > 0, skill);
    same(joined, told, skill);
  }
});

void test('at every skill a result of somebody they trust moves a player further than a hunch', () => {
  for (const skill of SKILLS) {
    const [felt] = moves(skill, 's7', by('s1', accuse('s7', hunch)));
    const [learned] = moves(skill, 's7', by('s1', accuse('s7', result)));
    assert.ok(learned > 2 * felt, `${skill}: ${learned} and ${felt}`);
  }
});

void test('the same holds for what is said in private', () => {
  const inside = (seat: string, claim: Claim) => (m: Match) =>
    whispers(m, seat, ['s2'], claim);
  for (const skill of SKILLS) {
    const [first, again] = moves(
      skill,
      's7',
      inside('s1', accuse('s7', result)),
      by('s3', accuse('s7', result)),
    );
    const [aloud] = moves(skill, 's7', by('s1', accuse('s7', result)));
    same(first, aloud, skill);
    same(again, aloud, skill);
  }
});

void test('a reason that somebody knows to be false makes them doubt whoever gave it', () => {
  const vote: Ground = { kind: 'vote', on: 's4' };
  const mine: Ground = { kind: 'result', by: 's2', night: 1 };
  for (const skill of SKILLS)
    for (const ground of [vote, mine]) {
      const claim = accuse('s7', ground);
      const [giver] = moves(skill, 's3', by('s3', claim));
      const [target] = moves(skill, 's7', by('s3', claim));
      assert.ok(giver > 0.01, `${skill}: ${ground.kind} moves ${giver}`);
      assert.ok(target <= 0, `${skill}: ${ground.kind} moves ${target}`);
    }
  // Seat 4 was voted on, and seat 7 did vote. Nobody can hold that against
  // whoever says it.
  const [true_] = moves('Skilled', 's3', (m) => {
    voted(m, 's7');
    says(m, 's3', accuse('s7', vote));
  });
  assert.ok(Math.abs(true_) < 0.01, String(true_));
});

void test('what somebody has against a player is what they say they have', () => {
  const m = table('Skilled');
  const given = () => ownGround(think(sightOf(m, 's2')), 's7');
  assert.ok(['hunch', 'silent'].includes(given().kind));
  says(m, 's7', { kind: 'role', role: 'doctor' });
  assert.deepEqual(given(), { kind: 'clash', with: 's2' });
  const name = (id: string) => ({ s1: 'Mara', s3: 'Oskar', s7: 'Bram' })[id]!;
  const said = (who: string, ground: Ground) =>
    sentence(accuse('s7', ground), who, name);
  assert.equal(
    said('s3', result),
    'I think Bram is the Horror, because of what Mara learned on night 1.',
  );
  assert.equal(
    said('s1', result),
    'I think Bram is the Horror, because of what I learned on night 1.',
  );
  assert.equal(
    said('s1', { kind: 'voice', of: 's3' }),
    'I think Bram is the Horror, as Oskar does.',
  );
});

void test('careless Evil players give reasons that can be checked, and an Expert never does', () => {
  const rash = (skill: Skill) => {
    let false_ = 0;
    for (let i = 0; i < 200; i++) {
      const m = table(skill);
      says(m, 's1', { kind: 'role', role: 'detective' });
      voted(m, 's2');
      const sight = sightOf(m, 's7');
      const draws = [i / 200, (i * 7.3) % 1];
      let n = 0;
      const g = pretext(sight, think(sight), () => draws[n++ % 2], 's3');
      if (invented(sight, 's3', g)) false_++;
    }
    return false_ / 200;
  };
  const [fresh, casual, skilled, expert] = SKILLS.map(rash);
  assert.ok(fresh > casual && casual > skilled && skilled > expert);
  assert.equal(expert, 0);
});

void test('every accusation in a log has its reason, a made-up one is marked, and a log from before still opens', () => {
  let made = 0;
  const kinds = new Set<string>();
  for (let i = 0; i < 6; i++) {
    const settings = aiSettings('horrors', 8, `why-${i}`, {
      cpu: { skill: 'New' },
    });
    const { match, events } = play(settings);
    const log = logOf(match, events, played);
    const entries = new Map(
      entriesOf(log.seats, log.events).map((e) => [e.n, e]),
    );
    const accusations = only(log.events, 'say').filter(
      (e) => e.claim?.kind === 'accuse',
    );
    assert.ok(accusations.length > 5);
    for (const e of accusations) {
      if (e.claim?.kind !== 'accuse') continue;
      const { target, of, ground } = e.claim;
      assert.ok(ground, e.text);
      kinds.add(ground.kind);
      const name = (id: string) => log.seats.find((s) => s.id === id)!.name;
      const bare = sentence({ kind: 'accuse', target, of }, e.seat, name);
      assert.ok(e.text.length > bare.length, e.text);
      const marked = entries.get(e.n)!.said.includes('The reason is made up');
      assert.equal(marked, e.honest === false);
      if (marked) {
        made++;
        // Who made it up is no Villager, and the log has what moved them.
        assert.notEqual(log.seats.find((s) => s.id === e.seat)!.side, 'good');
        assert.ok(e.choice.why);
      }
      delete e.claim.ground;
      delete e.honest;
      e.text = bare;
    }
    const before = markdownOf(log);
    assert.doesNotMatch(before, /reason is made up/);
    for (const e of accusations) assert.ok(before.includes(e.text));
  }
  assert.ok(made > 0, 'nobody made up a reason');
  for (const kind of ['result', 'hunch', 'voice', 'tell'])
    assert.ok(kinds.has(kind), [...kinds].join());
});
