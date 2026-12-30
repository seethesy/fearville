// What CPU players say: claims as data, what they do to the others' trust,
// and that the AI Storyteller is given none of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAt, startMatch, step, playOut } from '../lib/ai-games/match.ts';
import { sightOf } from '../lib/ai-games/moment.ts';
import { ENGINE, copyOf, type Match } from '../lib/ai-games/state.ts';
import type { MatchEvent } from '../lib/ai-games/events.ts';
import { chooseBluff } from '../lib/game/cpu/bluff.ts';
import { isVillager, rolesInScript } from '../lib/game/cpu/lore.ts';
import { nominateDecision } from '../lib/game/cpu/day.ts';
import { think } from '../lib/game/cpu/think.ts';
import { townIssue } from '../lib/game/cpu/truth.ts';
import type { Claim, Skill } from '../lib/game/cpu/types.ts';
import { nextDeadline, nightChoiceTask } from '../lib/game/engine.ts';
import { directorWake } from '../lib/game/storyteller/director.ts';
import type { Command } from '../lib/game/types.ts';
import { aiSettings, only, play } from './ai-table.ts';
import { dealt, forget, says, sightOf as seen, until } from './cpu-seat.ts';

/** A table on its first day, before anybody has said a word. */
function morning(skill: Skill): Match {
  const m = startMatch(
    aiSettings('horrors', 8, 'morning', {
      cpu: { skill, hunches: 0 },
      roles: {
        from: 'picked',
        roles: [
          'detective',
          'doctor',
          'pastor',
          'teacher',
          'vigilante',
          'jester',
          'basilisk',
          'monster',
        ],
        curses: ['sinful'],
      },
      seats: { 1: { role: 'vigilante' } },
    }),
  );
  while (m.game.phase !== 'discovery') step(m);
  return m;
}
const say = (m: Match, by: string, claim: Claim) =>
  m.open.spoken.push({ n: m.open.spoken.length + 1, day: 1, by, claim });

void test('two claims that cannot both be true cost at least one speaker trust', () => {
  for (const skill of ['Casual', 'Skilled', 'Expert'] as const)
    for (const [name, first, second] of [
      [
        'the same role',
        { by: 's2', claim: { kind: 'role', role: 'judge' } },
        { by: 's3', claim: { kind: 'role', role: 'judge' } },
      ],
      [
        'a role and a result that says otherwise',
        { by: 's2', claim: { kind: 'role', role: 'pastor' } },
        {
          by: 's2',
          claim: {
            kind: 'result',
            night: 1,
            result: { ability: 'judge', seats: ['s4', 's5'], same: true },
          },
        },
      ],
    ] as [
      string,
      { by: string; claim: Claim },
      { by: string; claim: Claim },
    ][]) {
      const m = morning(skill);
      const evil = () => think(sightOf(m, 's1')).evil;
      say(m, first.by, first.claim);
      const before = evil();
      say(m, second.by, second.claim);
      const after = evil();
      assert.ok(
        [first.by, second.by].some((id) => after[id] > before[id]),
        `${skill}: ${name}`,
      );
    }
});

void test('an Expert Bluffer never says what the town knows to be untrue', () => {
  let lies = 0;
  for (let i = 0; i < 12; i++) {
    const m = startMatch(
      aiSettings(i % 2 ? 'horrorsPlus' : 'horrors', 9, `bluff-${i}`, {
        cpu: { skill: 'Expert', archetype: 'Bluffer', hunches: 0 },
      }),
    );
    while (!m.ending) {
      const open = structuredClone(m.open);
      const night = m.game.phase === 'night' ? m.game.night - 1 : m.game.night;
      for (const e of only(step(m), 'say')) {
        if (!e.claim) continue;
        if (e.honest === false) lies++;
        assert.equal(townIssue(e.claim, e.seat, night, open), '', e.text);
      }
    }
  }
  assert.ok(lies > 30, `only ${lies} lies were told`);
});

void test('Evil wears its Horror masks and Neutral players work for their own win', () => {
  let masked = 0;
  for (let i = 0; i < 6; i++) {
    const { match, events } = play(
      aiSettings('horrors', 9, `mask-${i}`, {
        cpu: { skill: 'Skilled', hunches: 0 },
      }),
    );
    for (const e of only(events, 'say'))
      if (
        e.claim?.kind === 'role' &&
        match.minds.find((x) => x.seat === e.seat)?.horror &&
        match.minds.find((x) => x.seat === e.seat)?.masks.includes(e.claim.role)
      )
        masked++;
  }
  assert.ok(masked > 0, 'no Horror ever wore a mask');
});

void test('every player’s suspects are recorded at every dusk', () => {
  const { match, events } = play(aiSettings('horrors', 9, 'dusk'));
  const dusks = only(events, 'beliefs');
  assert.deepEqual(
    dusks.map((e) => e.cycle),
    [...new Set(only(events, 'execution').map((e) => e.cycle))],
  );
  for (const e of dusks) {
    assert.deepEqual(
      e.seats.map((s) => s.seat),
      match.game.players.map((p) => p.id),
    );
    for (const s of e.seats) {
      assert.ok(s.top.length >= 1 && s.top.length <= 2);
      for (const t of s.top) assert.ok(t.chance >= 0 && t.chance <= 1);
    }
  }
});

/**
 * Plays a game again from what its players sent, with nobody thinking and
 * nobody speaking: the clock, the AI Storyteller and the same commands.
 */
function silently(
  settings: ReturnType<typeof aiSettings>,
  sent: { at: number; seat: string; c: Command }[],
) {
  const m = startMatch(settings);
  const queue = [...sent];
  let { game, director, revision, now } = m;
  const turns = () => {
    for (;;) {
      const turn = ENGINE.turn(game, director, revision, now);
      if (!turn) return;
      game = turn.game;
      director = game.director ? turn.director : undefined;
      revision++;
    }
  };
  while (game.phase !== 'ended') {
    const times = [
      nextDeadline(game, now),
      directorWake(game, director, now),
      queue[0]?.at ?? null,
    ].filter((t): t is number => t !== null);
    now = Math.max(now, Math.min(...times));
    if (game.deadline !== null && game.deadline <= now) {
      const next = copyOf(game);
      if (ENGINE.tick(next, now)) {
        game = next;
        revision++;
      }
    }
    turns();
    while (queue[0] && queue[0].at <= now) {
      const { seat, c } = queue.shift()!;
      // Names given to a ballot and a round differ from one game to the next.
      const command = {
        ...c,
        ...(c.ballot !== undefined && { ballot: game.active?.id }),
        ...(c.round !== undefined && {
          round: nightChoiceTask(game, seat)?.round,
        }),
      };
      ENGINE.execute(game, { id: seat, host: false }, command, now);
      revision++;
      turns();
    }
  }
  return game;
}

void test('what players say moves nothing but what a failed ability is told', () => {
  for (const seed of ['mute-1', 'mute-2']) {
    const settings = aiSettings('horrors', 8, seed);
    const sent: { at: number; seat: string; c: Command }[] = [];
    const m = startMatch(settings);
    const events = playOut(m, {
      ...ENGINE,
      execute: (g, actor, c, now) => {
        const text = ENGINE.execute(g, actor, c, now);
        sent.push({ at: now, seat: actor.id, c });
        return text;
      },
    });
    assert.ok(only(events, 'say').some((e) => e.claim));
    assert.equal(nextAt(m), null);
    const quiet = silently(settings, sent);
    // An ability that does not work is told what suits the story, and what
    // has been said is part of that.
    const failed = new Set(
      only(events, 'tell').flatMap((e) =>
        e.impaired ? e.sent.map((s) => `${s.seat} ${s.text}`) : [],
      ),
    );
    const free = m.game.messages.map((x) => failed.has(`${x.to} ${x.text}`));
    const told = (g: typeof quiet) =>
      g.messages.map(
        (x, i) => `${x.at} ${x.to} ${free[i] ? 'anything' : x.text}`,
      );
    assert.deepEqual(told(quiet), told(m.game));
    assert.equal(quiet.winner, m.game.winner);
  }
});

// ------------------------------------------------- what Evil agreed on

const roleClaims = (events: MatchEvent[]) =>
  only(events, 'say').flatMap((e) =>
    e.claim?.kind === 'role' ? [{ seat: e.seat, role: e.claim.role, e }] : [],
  );

/** Roles that two Evil players claimed. */
function clashesOf(match: Match, events: MatchEvent[]) {
  const holder = new Map<string, string>();
  return roleClaims(events).flatMap(({ seat, role }) => {
    if (match.minds.find((m) => m.seat === seat)!.side !== 'evil') return [];
    const first = holder.get(role) ?? seat;
    holder.set(role, first);
    return first === seat ? [] : [role];
  });
}

void test('no two Evil players ever claim one role by accident, and a Horror claims a mask or says why not', () => {
  let horrors = 0;
  for (let i = 0; i < 12; i++)
    for (const [script, players] of [
      ['horrors', 7],
      ['horrorsPlus', 11],
    ] as const) {
      const { match, events } = play(
        aiSettings(script, players, `pact-${i}`, { cpu: { skill: 'Skilled' } }),
      );
      assert.deepEqual(clashesOf(match, events), [], `${script} ${i}`);
      for (const { seat, role, e } of roleClaims(events)) {
        const mind = match.minds.find((m) => m.seat === seat)!;
        if (!mind.horror) continue;
        horrors++;
        if (!mind.masks.includes(role))
          assert.match(e.choice.why, /so I left our plan|forgot/);
      }
    }
  assert.ok(horrors > 6, `${horrors} claims by a Horror`);
});

void test('at 5 and 6 players nobody is told of anybody, so nothing is agreed', () => {
  for (const players of [5, 6])
    for (let i = 0; i < 10; i++) {
      const { match, events } = play(
        aiSettings('horrors', players, `small-${i}`),
      );
      assert.equal(only(events, 'pact').length, 0);
      assert.ok(match.minds.every((m) => !m.pact));
      for (const { e } of roleClaims(events))
        assert.doesNotMatch(e.choice.why, /agreed|our plan/);
    }
});

void test('an Evil player whose claim somebody takes first picks another that is free', () => {
  const m = dealt('horrors', EIGHT, 'taken');
  until(m, (x) => x.game.phase === 'discovery');
  forget(m);
  const mind = m.minds.find((x) => x.seat === 's7')!;
  const [planned] = mind.pact!.s7;
  const claim = () => {
    mind.bluff = '';
    chooseBluff(seen(m, 's7'), () => 0.5);
    return mind.bluff;
  };
  assert.equal(claim(), planned);
  says(m, 's1', { kind: 'role', role: planned });
  const other = claim();
  assert.notEqual(other, planned);
  assert.ok(!mind.pact!.s8.includes(other), 'not one of the other’s either');
  assert.match(
    mind.strayed!,
    /Somebody else has claimed the .+, so I left our plan/,
  );
});

void test('with every role claimed, an Evil player takes a Good player’s and never a teammate’s', () => {
  const m = dealt('horrors', EIGHT, 'taken');
  until(m, (x) => x.game.phase === 'discovery');
  forget(m);
  const mind = m.minds.find((x) => x.seat === 's7')!;
  const roles = rolesInScript(m.open)
    .map((r) => r.id)
    .filter(isVillager);
  const mates = mind.pact!.s8[1];
  says(m, 's8', { kind: 'role', role: mates });
  // Nobody has shown any of it to be true, so each can still be told.
  for (const role of roles)
    if (role !== mates) says(m, 's1', { kind: 'role', role });
  m.open.spoken.forEach((s, i) => {
    if (s.by === 's1') s.by = `g${i}`;
  });
  mind.bluff = mates;
  chooseBluff(seen(m, 's7'), () => 0.5);
  assert.ok(mind.bluff && mind.bluff !== mates, mind.bluff);
});

// ---------------------------------------------------------------- tells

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
/** How often each skill shows a tell when it lies and when it does not. */
const counted = new Map<Skill, ReturnType<typeof tellsOf>>();
const tells = (skill: Skill) =>
  counted.get(skill) ?? counted.set(skill, tellsOf(skill)).get(skill)!;
function tellsOf(skill: Skill) {
  const seen = { lies: 0, lieTells: 0, honest: 0, honestTells: 0 };
  for (let i = 0; i < 14; i++) {
    const { events } = play(
      aiSettings('horrors', 10, `tell-${i}`, { cpu: { skill } }),
    );
    for (const e of only(events, 'say'))
      if (e.honest === false) {
        seen.lies++;
        if (e.tell) seen.lieTells++;
      } else if (e.honest) {
        seen.honest++;
        if (e.tell) seen.honestTells++;
      }
  }
  assert.ok(seen.lies > 40 && seen.honest > 40, JSON.stringify(seen));
  return {
    lie: seen.lieTells / seen.lies,
    honest: seen.honestTells / seen.honest,
    lies: seen.lieTells / (seen.lieTells + seen.honestTells),
  };
}

void test('lies come with a tell more often than the truth, and an Expert shows fewest', () => {
  const [fresh, able] = [tells('New'), tells('Expert')];
  for (const t of [fresh, able]) {
    assert.ok(t.lie > t.honest, JSON.stringify(t));
    assert.ok(t.honest > 0, 'an honest player can be nervous, too');
  }
  assert.ok(fresh.lie > able.lie + 0.1, `${fresh.lie} and ${able.lie}`);
});

void test('one tell alone makes no Skilled player nominate or execute anybody', () => {
  for (const kind of ['slow', 'changed', 'detail', 'eyes'] as const) {
    const m = dealt('horrors', EIGHT, 'alone');
    until(m, (x) => x.game.phase === 'nomination');
    forget(m);
    says(m, 's4', { kind: 'role', role: 'teacher' }, kind);
    for (const seat of ['s1', 's2', 's3', 's5']) {
      const sight = seen(m, seat);
      const thought = think(sight);
      const named = nominateDecision(sight, thought, () => 0.5);
      assert.notEqual(named?.value, 's4', named?.why);
    }
  }
});

void test('an Expert makes of a tell about what it is worth, a new player too much or nothing', () => {
  const rate = (skill: Skill) => {
    const chances = Array.from({ length: 12 }, (_, i) => {
      const m = morning(skill);
      for (const mind of m.minds) mind.results = [];
      const seat = `s${(i % 6) + 2}`;
      const before = think(sightOf(m, 's1')).evil[seat];
      m.open.spoken.push({
        n: i + 1,
        day: 1,
        by: seat,
        claim: { kind: 'ask', target: 's1', about: 'role' },
        tell: 'eyes',
      });
      return [before, think(sightOf(m, 's1')).evil[seat]];
    });
    return chances;
  };
  // How much likelier a lie is among those who show a tell: what the odds of
  // Evil should be multiplied by, over the skills a table holds.
  const all = (['New', 'Expert'] as const).map(tells);
  const mean = (key: 'lie' | 'honest') =>
    all.reduce((n, t) => n + t[key], 0) / all.length;
  const worth = Math.log(mean('lie') / mean('honest'));
  const logit = (p: number) => Math.log(p / (1 - p));
  const off = (skill: Skill) => {
    const list = rate(skill).map(([a, b]) =>
      Math.abs(logit(b) - logit(a) - worth),
    );
    return list.reduce((a, b) => a + b, 0) / list.length;
  };
  assert.ok(off('Expert') < off('New'), `${off('Expert')} and ${off('New')}`);
});

void test('over 200 games at seven or more no two Evil claims clash by accident [slow]', () => {
  for (let i = 0; i < 200; i++) {
    const players = 7 + (i % 6);
    const { match, events } = play(
      aiSettings('horrorsPlus', Math.max(8, players), `claims-${i}`, {
        cpu: { skill: 'Skilled' },
      }),
    );
    assert.deepEqual(clashesOf(match, events), [], `${i}`);
  }
});
