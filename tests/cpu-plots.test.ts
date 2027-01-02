// What Evil CPU players settle in private after the first night, and the
// different stories they tell different people.
import test from 'node:test';
import assert from 'node:assert/strict';
import { entriesOf } from '../lib/ai-games/entries.ts';
import { pageOf } from '../lib/ai-games/moment.ts';
import { outOfPlot } from '../lib/ai-games/checks.ts';
import type { Match } from '../lib/ai-games/state.ts';
import { chooseBluff } from '../lib/game/cpu/bluff.ts';
import { nightDecision } from '../lib/game/cpu/night.ts';
import { voteDecision } from '../lib/game/cpu/day.ts';
import { canPlot, news, plot } from '../lib/game/cpu/plot.ts';
import { story } from '../lib/game/cpu/share.ts';
import { talkDecision } from '../lib/game/cpu/talk.ts';
import { think } from '../lib/game/cpu/think.ts';
import type { Claim, Plot, Skill } from '../lib/game/cpu/types.ts';
import { aiSettings, only, play } from './ai-table.ts';
import {
  dealt,
  forget,
  says,
  sightOf,
  until,
  votingOn,
  whispers,
} from './cpu-seat.ts';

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
const half = () => 0.5;
const role = (id: string): Claim => ({ kind: 'role', role: id });
const copy = (m: Match): Match => JSON.parse(JSON.stringify(m)) as Match;
/** Nobody has said, learned or planned a thing, and nobody stands aside. */
function blank(m: Match): Match {
  forget(m);
  m.open.rooms = [];
  m.open.together = [];
  for (const mind of m.minds) {
    mind.leans = {};
    delete mind.plot;
    delete mind.tales;
  }
  return m;
}
const day = (seed: string, skill: Skill = 'Skilled') =>
  blank(
    until(
      dealt('horrors', EIGHT, seed, { skill, archetype: 'Sleuth' }),
      (x) => x.game.phase === 'discovery',
    ),
  );
/** Seats 7 and 8, who are Evil, meet and settle the day. */
function meet(m: Match): Plot {
  const sights = () => ['s7', 's8'].map((id) => sightOf(m, id));
  for (const { by, claim } of news(sights()))
    whispers(m, by, by === 's7' ? ['s8'] : ['s7'], claim);
  return plot(sights(), sights().map(think), half);
}

void test('Evil players who know each other meet in private after the first night, and only they know what they settle', () => {
  let reached = 0;
  let met = 0;
  for (const script of ['horrors', 'horrorsPlus'] as const)
    for (let i = 0; i < 8; i++) {
      const { match, events } = play(aiSettings(script, 8, `meet-${i}`));
      const told = match.minds.filter((x) => x.mates.length);
      const dead = new Set(
        events
          .slice(
            0,
            events.findIndex((e) => e.phase === 'discovery' && e.cycle === 2),
          )
          .flatMap((e) =>
            e.type === 'death' && e.died
              ? [e.seat]
              : e.type === 'execution' && e.seat
                ? [e.seat]
                : [],
          ),
      );
      const plans = only(events, 'plot');
      if (told.filter((x) => !dead.has(x.seat)).length > 1) {
        reached++;
        if (plans.length) met++;
      }
      assert.deepEqual(match.checks.failed, []);
      const evil = told.map((x) => x.seat);
      for (const { plan } of plans) {
        assert.ok(plan.seats.every((id) => evil.includes(id)));
        assert.ok(!evil.includes(plan.push) && !evil.includes(plan.kill));
      }
      // Neither the table's record nor anybody's page has a word of it.
      for (const mind of match.minds) {
        if (!evil.includes(mind.seat)) assert.equal(mind.plot, undefined);
        const page = JSON.stringify([match.open, pageOf(match, mind.seat)]);
        for (const word of ['"push":', '"kill":', '"tales":'])
          assert.ok(!page.includes(word), word);
      }
    }
  assert.ok(met > reached / 2, `${met} of ${reached}`);
});

void test('where Evil is not told of each other nobody plans', () => {
  for (const players of [5, 6])
    for (let i = 0; i < 6; i++) {
      const { match, events } = play(
        aiSettings('horrors', players, `alone-${i}`),
      );
      assert.equal(only(events, 'plot').length, 0);
      const evil = match.minds.filter((x) => x.side === 'evil');
      assert.ok(!canPlot(evil.map((x) => sightOf(match, x.seat))));
    }
});

void test('a plan reaches nobody who was not there, and the check says so when it does', () => {
  const m = day('plan-check');
  const plan = meet(m);
  assert.deepEqual(outOfPlot(m, ['s7', 's8'], plan), []);
  m.minds[0].plot = plan;
  assert.match(outOfPlot(m, ['s7', 's8'], plan).join(), /knows a plan/);
});

void test('what one of them heard in private changes whom the Horror kills', () => {
  const night = blank(
    until(
      dealt('horrors', EIGHT, 'plan-kill', { skill: 'Skilled' }),
      (x) =>
        x.game.phase === 'night' &&
        x.game.night === 2 &&
        !!sightOf(x, 's8').view.nightChoice,
    ),
  );
  const kills = (m: Match) => {
    const sight = sightOf(m, 's8');
    return nightDecision(sight, think(sight), half)!.value.targets[0];
  };
  const detective = ['s1', 's2', 's3', 's4'].find(
    (id) =>
      !night.open.deaths.some((d) => d.seat === id) &&
      kills(copy(night)) !== id,
  )!;
  // Seat 7 was told something that seat 8 has not heard.
  whispers(night, detective, ['s7'], role('detective'));
  const alone = copy(night);
  assert.notEqual(kills(alone), detective);
  const plan = meet(night);
  assert.equal(plan.kill, detective);
  assert.equal(kills(night), detective);
});

void test('a plan moves their votes to whom they agreed to push for', () => {
  const m = day('plan-vote');
  // The table doubts seat 3 a little.
  says(m, 's2', { kind: 'accuse', target: 's3', of: 'horror' });
  const alone = copy(m);
  const plan = meet(m);
  assert.equal(plan.push, 's3');
  const yes = (x: Match, seat: string) => {
    const sight = votingOn(x, seat, plan.push);
    return voteDecision(sight, think(sight), half)!;
  };
  for (const seat of ['s7', 's8']) {
    assert.ok(yes(m, seat).score! > yes(alone, seat).score!);
    assert.match(yes(m, seat).why, /We agreed to push for/);
  }
});

void test('somebody whose role was claimed first takes another, and the others know', () => {
  const m = day('plan-claim');
  const first = m.minds[6].pact!.s7[0];
  says(m, 's2', role(first));
  const plan = meet(m);
  assert.notEqual(plan.claims.s7, first);
  for (const at of [6, 7])
    assert.equal(m.minds[at].pact!.s7[0], plan.claims.s7);
});

void test('two Evil players behind one role part ways while one of them can still change', () => {
  // Both forgot the plan and told somebody in private that they are the same.
  const both = (seed: string) => {
    const m = day(seed);
    for (const [seat, to] of [
      ['s7', 's1'],
      ['s8', 's2'],
    ]) {
      m.minds.find((x) => x.seat === seat)!.bluff = 'hunter';
      whispers(m, seat, [to], role('hunter'));
    }
    return m;
  };
  const roleOf = (m: Match, seat: string, to: string[] | null = null) => {
    const sight = sightOf(m, seat);
    chooseBluff(sight, half);
    return story(sight, to).role;
  };
  // One of them says so to the whole table, which the other hears.
  const loud = both('plan-twice');
  assert.equal(roleOf(loud, 's8'), 'hunter');
  says(loud, 's7', role('hunter'));
  assert.equal(roleOf(loud, 's7'), 'hunter');
  assert.notEqual(roleOf(loud, 's8'), 'hunter');
  assert.equal(roleOf(loud, 's8', ['s2']), 'hunter');

  // Or they find out when they meet.
  const met = both('plan-twice');
  const { claims } = meet(met);
  assert.notEqual(claims.s7, claims.s8);
  for (const seat of ['s7', 's8'])
    assert.equal(roleOf(met, seat), claims[seat]);
});

void test('two players who were told two stories suspect the teller once they compare them, and not before', () => {
  for (const skill of ['Casual', 'Skilled', 'Expert'] as const) {
    const m = day('compare', skill);
    const evil = (seat: string) => think(sightOf(m, seat)).evil.s7;
    const only1 = day('compare', skill);
    whispers(m, 's7', ['s1'], role('hunter'));
    whispers(only1, 's7', ['s1'], role('hunter'));
    whispers(m, 's7', ['s2'], role('mayor'));
    // Seat 1 has no way to know what seat 2 heard.
    assert.equal(evil('s1'), think(sightOf(only1, 's1')).evil.s7);
    const before = [evil('s1'), evil('s2')];
    const tells = (by: string, to: string, what: string) =>
      whispers(m, by, [to], {
        kind: 'told',
        by: 's7',
        fact: { kind: 'role', role: what },
      });
    tells('s1', 's2', 'hunter');
    tells('s2', 's1', 'mayor');
    assert.ok(evil('s1') > before[0] + 0.05, `${skill}: ${evil('s1')}`);
    assert.ok(evil('s2') > before[1] + 0.05, `${skill}: ${evil('s2')}`);
  }
});

void test('a new player tells two people two stories more readily than an Expert, who keeps to what each was told', () => {
  const second = (skill: Skill) => {
    let other = 0;
    for (let i = 0; i < 40; i++) {
      const m = day(`tale-${i % 4}`, skill);
      const mind = m.minds[6];
      const draw = (l: string) => ((i * 7 + l.length * 13) % 40) / 40;
      mind.bluff = mind.pact!.s7[0];
      whispers(m, 's7', ['s1'], role(mind.bluff));
      whispers(m, 's2', ['s7'], { kind: 'ask', target: 's7', about: 'role' });
      m.open.rooms = [{ id: 1, seats: ['s2', 's7'] }];
      const sight = sightOf(m, 's7');
      const { value } = talkDecision(sight, think(sight), draw, 'day');
      if (value?.kind === 'role' && value.role !== mind.bluff) other++;
    }
    return other;
  };
  const [fresh, expert] = [second('New'), second('Expert')];
  assert.ok(fresh > expert + 10, `${fresh} and ${expert}`);

  // Whoever was told another role goes on hearing of that one.
  const m = day('tale-kept', 'Expert');
  const mind = m.minds[6];
  mind.bluff = mind.pact!.s7[0];
  mind.tales = { doctor: [] };
  whispers(m, 's7', ['s2'], role('doctor'));
  whispers(m, 's2', ['s7'], { kind: 'ask', target: 's7', about: 'result' });
  m.open.rooms = [{ id: 1, seats: ['s2', 's7'] }];
  const sight = sightOf(m, 's7');
  const { value } = talkDecision(sight, think(sight), half, 'day');
  assert.ok(!(value?.kind === 'role' && value.role !== 'doctor'));
  if (value?.kind === 'result') assert.equal(value.result.ability, 'doctor');
});

void test('the log shows each plan, what was settled, and a story that differs from one told before', () => {
  let plans = 0;
  let stories = 0;
  for (let i = 0; i < 12 && !(plans && stories); i++) {
    const { match, events } = play(
      aiSettings('horrors', 8, `tales-${i}`, {
        cpu: { archetype: 'Bluffer', skill: 'New' },
      }),
    );
    const name = (id: string) =>
      match.game.players.find((p) => p.id === id)!.name;
    const seats = match.game.players.map((p) => ({ id: p.id, name: p.name }));
    const entries = new Map(
      entriesOf(seats as never, events).map((e) => [e.n, e]),
    );
    const evil = match.minds
      .filter((x) => x.side === 'evil')
      .map((x) => x.seat);
    for (const e of only(events, 'plot')) {
      plans++;
      const { said, who } = entries.get(e.n)!;
      for (const id of e.plan.seats) assert.ok(who.includes(name(id)));
      assert.ok(said.includes(`push for ${name(e.plan.push)}`));
      assert.ok(said.includes(`kills ${name(e.plan.kill)} next`));
      assert.ok(said.includes('They claim: '));
      assert.ok(said.includes('Known to them only.'));
    }
    for (const e of only(events, 'say')) {
      if (!e.differs) continue;
      stories++;
      assert.ok(evil.includes(e.seat));
      assert.ok(e.differs.to.every((id) => !evil.includes(id)));
      assert.ok(entries.get(e.n)!.said.includes('(Another story than '));
      assert.ok(entries.get(e.n)!.said.includes(e.differs.text));
    }
  }
  assert.ok(plans && stories, `${plans} plans and ${stories} stories`);
});
