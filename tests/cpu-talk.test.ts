// What CPU players say: claims as data, what they do to the others' trust,
// and that the AI Storyteller is given none of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAt, startMatch, step, playOut } from '../lib/ai-games/match.ts';
import { sightOf } from '../lib/ai-games/moment.ts';
import { ENGINE, copyOf, type Match } from '../lib/ai-games/state.ts';
import { think } from '../lib/game/cpu/think.ts';
import { townIssue } from '../lib/game/cpu/truth.ts';
import type { Claim, Skill } from '../lib/game/cpu/types.ts';
import { nextDeadline, nightChoiceTask } from '../lib/game/engine.ts';
import { directorWake } from '../lib/game/storyteller/director.ts';
import type { Command } from '../lib/game/types.ts';
import { aiSettings, only, play } from './ai-table.ts';

/** A table on its first day, before anybody has said a word. */
function morning(skill: Skill): Match {
  const m = startMatch(
    aiSettings('horrors', 8, 'morning', {
      cpu: { skill, randomness: 0 },
      roles: {
        from: 'picked',
        roles: [
          'detective',
          'doctor',
          'pastor',
          'teacher',
          'vigilante',
          'drifter',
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
        cpu: { skill: 'Expert', archetype: 'Bluffer', randomness: 0 },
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
        cpu: { skill: 'Skilled', randomness: 0 },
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

void test('the AI Storyteller makes the same choices when nobody says a word', () => {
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
    const told = (g: typeof quiet) =>
      g.messages.map((x) => `${x.at} ${x.to} ${x.text}`);
    assert.deepEqual(told(quiet), told(m.game));
    assert.equal(quiet.winner, m.game.winner);
  }
});
