import test from 'node:test';
import assert from 'node:assert/strict';
import type { Game } from '../lib/game/types.ts';
import { newPrompts, PROMPT_TEXT } from '../lib/push/prompts.ts';
import { nextTurn } from '../lib/rite/engine/night.ts';
import { buildFixture, type FixtureId } from '../lib/staging/fixtures.ts';

const NOW = Date.UTC(2026, 0, 1);
function table(id: FixtureId) {
  const game = buildFixture(id, NOW, { code: 'TESTAA' });
  // Fixtures are sandbox tables. This is a real one.
  delete game.sandbox;
  return game;
}
/** The same table a moment later, after `change`. */
function after(before: Game, change: (game: Game) => void) {
  const next = structuredClone(before);
  change(next);
  return next;
}
const called = (before: Game, next: Game) =>
  Object.fromEntries(newPrompts(before, next));
const everyone = (g: Game, reason: string) =>
  Object.fromEntries(
    g.players.filter((p) => !p.departed).map((p) => [p.id, reason]),
  );

void test('nightfall calls everyone at the table alike, whoever acts tonight', () => {
  const day = table('day-review');
  day.players[1].alive = false;
  day.players[2].departed = true;
  const night = after(day, (g) => {
    g.phase = 'night';
    g.night++;
  });
  assert.deepEqual(called(day, night), everyone(night, 'night'));
  assert.equal(newPrompts(day, night).has(day.players[1].id), true);
  assert.equal(newPrompts(day, night).has(day.players[2].id), false);

  const lobby = after(night, (g) => {
    g.phase = 'lobby';
    g.night = 0;
  });
  assert.deepEqual(called(lobby, night), everyone(night, 'night'));
});

void test('a choice made in the night, and an undo back into it, call nobody', () => {
  const night = table('night-2-no-rite');
  const later = after(night, (g) => {
    g.players[0].poisoned = true;
    g.messages = [];
  });
  assert.deepEqual(called(night, later), {});
  const dawn = after(night, (g) => {
    g.phase = 'discovery';
  });
  assert.deepEqual(called(night, dawn), {});
  assert.deepEqual(called(dawn, night), {});
});

void test('an open vote calls once whoever may answer it', () => {
  const voting = table('voting-no-rite');
  const target = voting.active!.target;
  const ghost = voting.players.find((p) => p.id !== target)!;
  ghost.alive = false;
  ghost.ghost = false;
  const defense = after(voting, (g) => {
    g.phase = 'defense';
  });
  const calls = called(defense, voting);
  assert.deepEqual(
    Object.keys(calls).sort(),
    voting.players
      .filter((p) => (p.alive || p.ghost) && p.id !== target && !p.departed)
      .map((p) => p.id)
      .sort(),
  );
  assert.deepEqual([...new Set(Object.values(calls))], ['vote']);

  // A vote given, and a vote cleared, leave the same vote open.
  const voted = after(voting, (g) => {
    g.active!.votes = { [g.players[3].id]: true };
  });
  assert.deepEqual(called(voting, voted), {});
  assert.deepEqual(called(voted, voting), {});
  // The next nomination's vote is another one.
  const next = after(voting, (g) => {
    g.active = { ...g.active!, id: 'another' };
  });
  assert.equal(newPrompts(voting, next).size, Object.keys(calls).length);
});

void test('a nomination calls the nominee to answer it', () => {
  const defense = table('defense');
  const nominations = after(defense, (g) => {
    g.phase = 'nomination';
    g.active = null;
  });
  assert.deepEqual(called(nominations, defense), {
    [defense.active!.target]: 'turn',
  });
  assert.deepEqual(
    called(
      defense,
      after(defense, () => {}),
    ),
    {},
  );
});

void test('a puzzle turn without a clock calls each member once a night', () => {
  const night = table('rite-board');
  night.phase = 'night';
  const squad = night.rite!.squads.find((s) => s.state.type === 'board')!;
  const turnOf = (g: Game) => {
    const { state } = g.rite!.squads.find((s) => s.id === squad.id)!;
    return state.type === 'board' ? state.turn! : assert.fail();
  };
  const turn = turnOf(night);
  turn.cursor = 0;
  turn.deadline = 0;
  turn.snapshots = {};
  const pass = (g: Game) =>
    after(g, (next) => {
      const s = next.rite!.squads.find((x) => x.id === squad.id)!;
      nextTurn(next, s, NOW, 'pass');
    });
  let game = night;
  for (const player of turn.order.slice(1)) {
    const next = pass(game);
    assert.deepEqual(called(game, next), { [player]: 'turn' });
    game = next;
  }
  // The order starts again: whoever had a turn tonight is not called again.
  assert.deepEqual(called(game, pass(game)), {});

  // Five seconds are over before a phone is out of a pocket.
  const clocked = after(night, (g) => {
    turnOf(g).deadline = NOW + 5000;
  });
  assert.deepEqual(called(clocked, pass(clocked)), {});
  // At nightfall the first member hears what everyone hears.
  const dusk = after(night, (g) => {
    g.phase = 'discussion';
    g.night--;
  });
  assert.deepEqual(called(dusk, night), everyone(night, 'night'));
});

void test('a Sandbox, a lobby and an ended game call nobody', () => {
  const voting = table('voting-no-rite');
  const defense = after(voting, (g) => {
    g.phase = 'defense';
  });
  for (const change of [
    (g: Game) => {
      g.sandbox = true;
    },
    (g: Game) => {
      g.phase = 'ended';
    },
    (g: Game) => {
      g.phase = 'lobby';
    },
  ])
    assert.deepEqual(called(defense, after(voting, change)), {});
});

void test('what a phone shows is fixed, and the same for everyone who gets it', () => {
  // No name, role, team or choice can get in: the words take no values.
  assert.deepEqual(PROMPT_TEXT, {
    night: {
      title: 'Night has fallen',
      body: 'Your table is waiting for you.',
    },
    vote: { title: 'A vote is open', body: 'Cast your vote at the table.' },
    turn: { title: 'It is your turn', body: 'Your table is waiting for you.' },
    invite: {
      title: 'You have an invitation',
      body: 'A friend invited you to a table.',
    },
  });
});
