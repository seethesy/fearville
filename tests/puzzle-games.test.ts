import test from 'node:test';
import assert from 'node:assert/strict';
import {
  puzzleGameOn,
  puzzleGamesOn,
  publicFlags,
  roomGamesOn,
  tableGamesOn,
  type AnyFlags,
  type SwitchState,
} from '../lib/flags/catalog.ts';
import { startAttempt, type Owner } from '../lib/puzzles/attempts.ts';
import { campaignPuzzle } from '../lib/puzzles/campaign.ts';
import { sendChallenges } from '../lib/puzzles/challenges.ts';
import { requirePlayable } from '../lib/puzzles/gate.ts';
import {
  GAME_NAMES,
  ROOM_ONLY,
  gameLevels,
  type RoomOnlyGame,
} from '../lib/puzzles/games.ts';
import { sourceFrom } from '../lib/puzzles/request.ts';
import { CAMPAIGN_GAMES, type PuzzleSource } from '../lib/puzzles/types.ts';
import { DEFAULT_GENERATION } from '../lib/rite/generation-settings.ts';
import { LEVELS } from '../lib/rite/levels.ts';
import {
  DEFAULT_CONFIG,
  PATTERNS,
  vigilSlots,
  type Pattern,
} from '../lib/rite/types.ts';
import { migratedD1 } from './sqlite-d1.ts';

const NEW = Object.keys(ROOM_ONLY) as RoomOnlyGame[];
const OLD = Object.keys(PATTERNS) as Pattern[];
const flags = (switches: Record<string, SwitchState> = {}) => ({
  switches,
  maintenance: null,
  builds: {},
});
/** Those of them that lack some levels. */
const FOUR = NEW.filter((game) => game !== 'spell');
const BOTH = flags({
  'puzzle.souls': 'on',
  'puzzle.seal': 'on',
  'puzzle.spell': 'on',
});
const ann: Owner = { account: 'ann', guest: null };
const bob: Owner = { account: 'bob', guest: null };

function room() {
  const { db, sqlite } = migratedD1();
  for (const id of ['ann', 'bob'])
    sqlite
      .prepare("INSERT INTO accounts(id,name,email,created) VALUES (?,?,'',0)")
      .run(id, id);
  return {
    db,
    sqlite,
    attempts: () =>
      sqlite.prepare('SELECT pattern,level,ref FROM puzzle_attempts').all(),
    start: (wanted: PuzzleSource, on: AnyFlags = BOTH, owner = ann) =>
      startAttempt(db, owner, wanted, {
        holder: 'page',
        flags: on,
        generation: async () => ({ revision: 0, settings: DEFAULT_GENERATION }),
        now: 1,
      }),
  };
}

void test('the games keep their names, and two of them have four levels', () => {
  assert.deepEqual(GAME_NAMES, {
    board: 'Escape Fearville',
    grid: 'Crack the Case',
    ritual: 'Ritual of Divination',
    lab: 'Alchemist’s Laboratory',
    souls: 'Lost Souls',
    seal: 'Seal of Warding',
    spell: 'Spellcaster',
  });
  for (const game of [...OLD, 'spell'] as const)
    assert.deepEqual(gameLevels(game), LEVELS);
  for (const game of FOUR) assert.deepEqual(gameLevels(game), [1, 2, 3, 4]);
});

void test('the Puzzle Room’s own games start off, and no Night Rite ever has them', () => {
  for (const f of [flags(), publicFlags(flags()), null, undefined]) {
    assert.deepEqual(roomGamesOn(f), ['board', 'grid', 'lab']);
    assert.deepEqual(tableGamesOn(f), ['board', 'lab', 'grid']);
    for (const game of NEW) assert.equal(puzzleGameOn(f, game), false);
  }
  for (const f of [BOTH, publicFlags(BOTH)]) {
    assert.deepEqual(roomGamesOn(f), ['board', 'grid', 'lab', ...NEW]);
    assert.deepEqual(tableGamesOn(f), ['board', 'lab', 'grid', 'spell']);
    // What a Night Rite is set up from, and what it deals.
    assert.deepEqual(puzzleGamesOn(f), ['board', 'grid', 'lab']);
  }
  assert.deepEqual(OLD, ['board', 'grid', 'ritual', 'lab']);
  assert.deepEqual([...DEFAULT_CONFIG.patterns].sort(), [...OLD].sort());
  const teams = vigilSlots([], 20, DEFAULT_CONFIG.patterns);
  assert.ok(teams.every(({ kind }) => OLD.includes(kind)));
  assert.deepEqual([...CAMPAIGN_GAMES], ['board', 'lab', 'grid', ...NEW]);
});

void test('a request for a locked level is refused as it is read', () => {
  for (const pattern of FOUR) {
    for (const level of [1, 2, 3, 4])
      assert.deepEqual(sourceFrom({ source: 'free', pattern, level }), {
        source: 'free',
        pattern,
        level,
      });
    for (const level of [5, 6, 7, 8, 9, 10])
      assert.throws(
        () => sourceFrom({ source: 'free', pattern, level, seed: 'moor' }),
        {
          status: 400,
          message: `${GAME_NAMES[pattern]} has no level ${level} yet. Choose a level from 1 to 4.`,
        },
      );
    // The old name of level 6.
    assert.throws(
      () => sourceFrom({ source: 'free', pattern, difficulty: 'hard' }),
      /no level 6 yet/,
    );
    for (const level of [0, 11, 2.5, '4', null])
      assert.throws(
        () => sourceFrom({ source: 'free', pattern, level }),
        /level from 1 to 10/,
      );
  }
  // The other games keep the levels they have.
  for (const pattern of [...OLD, 'spell'] as const)
    for (const level of LEVELS)
      assert.equal(
        (sourceFrom({ source: 'free', pattern, level }) as { level: number })
          .level,
        level,
      );
});

void test('stage 10 of a campaign is asked for as it is, at its own difficulty', async () => {
  for (const pattern of ['board', ...NEW] as const)
    assert.deepEqual(sourceFrom({ source: 'campaign', pattern, stage: 10 }), {
      source: 'campaign',
      pattern,
      stage: 10,
    });
  for (const pattern of ['board', ...NEW] as const) {
    const last = campaignPuzzle(pattern, 10);
    assert.deepEqual(
      [last.campaignStage, last.level],
      [10, pattern === 'spell' ? 3 : 1],
    );
    requirePlayable(BOTH, pattern, last.level);
    // The stage is no level: a game with four levels does not call it locked.
    await assert.rejects(
      room().start({ source: 'campaign', pattern, stage: 10 }),
      /Solve the level before this one/,
    );
  }
});

void test('no way in opens a game that is off, a locked level or another board in its place', async () => {
  const r = room();
  for (const pattern of NEW) {
    const free = { source: 'free', pattern, level: 2, seed: 'moor' } as const;
    await assert.rejects(r.start(free, flags()), /not available right now/);
    await assert.rejects(r.start(free, null), /not available right now/);
    // A level that got past the reading of a request.
    if (pattern !== 'spell')
      await assert.rejects(r.start({ ...free, level: 5 }), /no level 5 yet/);
    // A revision no dealer has, and a stage there is not.
    await assert.rejects(
      r.start({ ...free, revision: 99 }),
      /newer version of Fearville/,
    );
    await assert.rejects(
      r.start({
        ...free,
        level: 1,
        revision: 0,
        practice: true,
        seed: `campaign-${pattern}-11`,
      }),
      /no such level/,
    );
  }
  assert.deepEqual(r.attempts(), []);
});

void test('a saved puzzle and a challenge bring their own level, which is checked too', async () => {
  const r = room();
  const own = await r.start({
    source: 'free',
    pattern: 'board',
    level: 1,
    seed: 'one',
  });
  // Rows a request could never have made.
  const forged = JSON.stringify({ pattern: 'seal', level: 5, seed: 'x' });
  r.sqlite
    .prepare(
      "INSERT INTO puzzle_saves(id,account,pattern,level,seed,revision,board_key,puzzle,created) VALUES ('kept','ann','seal',5,'x',0,'k',?,0)",
    )
    .run(forged);
  const saved = { source: 'saved', save: 'kept' } as const;
  await assert.rejects(r.start(saved, flags()), /not available right now/);
  await assert.rejects(r.start(saved), /Seal of Warding has no level 5 yet/);

  r.sqlite
    .prepare(
      "INSERT INTO friendships(requester,addressee,status,created,updated) VALUES ('ann','bob','accepted',0,0)",
    )
    .run();
  r.sqlite
    .prepare('UPDATE puzzle_attempts SET solved=1,total=1 WHERE id=?')
    .run(own.id);
  await sendChallenges(r.db, 'ann', own.id, ['bob'], 1);
  r.sqlite
    .prepare("UPDATE puzzle_attempts SET pattern='seal',puzzle=? WHERE id=?")
    .run(forged, own.id);
  const { id } = r.sqlite.prepare('SELECT id FROM puzzle_challenges').get() as {
    id: string;
  };
  await assert.rejects(
    r.start({ source: 'challenge', challenge: id }, BOTH, bob),
    /Seal of Warding has no level 5 yet/,
  );
  assert.equal(r.attempts().length, 1);
});
