// Remote switches: catalog parsing and how switches act on games.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newOnline, newPlayer, type Game } from '../lib/game/types.ts';
import { beginNight } from '../lib/game/engine.ts';
import {
  DEFAULT_CONFIG,
  PATTERNS,
  type Pattern,
  type RiteConfig,
  type RitualState,
} from '../lib/rite/types.ts';
import {
  configureRite,
  resolveRite,
  riteAction,
  riteSetupIssues,
} from '../lib/rite/engine.ts';
import {
  automaticEnabled,
  readingEnabled,
  scoringEnabled,
  DEFAULT_FLAGS,
  fromRows,
  offeredPatterns,
  parseValue,
  publicEnabled,
  ratedNeedsAi,
  publicFlags,
  puzzleGameOn,
  puzzleGamesOn,
  state,
  switchDef,
  SWITCHES,
  type Flags,
} from '../lib/flags/catalog.ts';
import {
  applyStartFlags,
  enforceKills,
  NEW_GAMES_OFF,
  ONLINE_CLOSED,
  RITE_CLOSED,
  riteConfigAllowed,
} from '../lib/flags/game.ts';

const flags = (switches: Flags['switches'], extra: Partial<Flags> = {}) => ({
  ...DEFAULT_FLAGS,
  switches,
  ...extra,
});
const ritualOn = (switches: Flags['switches'] = {}) =>
  flags({ 'rite.ritual': 'on', ...switches });
const GAMES = Object.keys(PATTERNS) as Pattern[];
function lobby(
  patterns: Pattern[] = ['grid', 'ritual'],
  n = 6,
  config: Partial<RiteConfig> = {},
): Game {
  const g = newGame('FLAG', 'Host');
  g.players = Array.from({ length: n }, (_, i) => ({
    ...newPlayer(`Player ${i}`, i + 1),
    id: `p${i}`,
    role: i === n - 1 ? 'monster' : 'vigilante',
    shown: i === n - 1 ? 'monster' : 'vigilante',
  }));
  configureRite(g, {
    action: 'configureRite',
    config: { ...DEFAULT_CONFIG, enabled: true, patterns, ...config },
    redeal: true, // Shuffle
  });
  return g;
}
function running(
  patterns: Pattern[] = ['grid', 'ritual'],
  config: Partial<RiteConfig> = {},
) {
  const g = lobby(patterns, 6, config);
  g.gameStartedAt = 1;
  beginNight(g, 100);
  beginNight(g, 200); // night 2: the Rite opens
  assert.equal(g.rite!.status, 'open');
  return g;
}

void test('switch values validate; unknown or broken rows never take features down', () => {
  assert.equal(parseValue('rite.grid', 'kill'), 'kill');
  assert.equal(parseValue('signups', false), 'off');
  assert.throws(() => parseValue('signups', 'kill'), /no kill/);
  assert.throws(() => parseValue('script.horrors', 'maybe'), /on, off or kill/);
  assert.deepEqual(
    parseValue('maintenance', {
      text: ' Back soon ',
      severity: 'warning',
      newGamesDisabled: true,
    }),
    { text: 'Back soon', severity: 'warning', newGamesDisabled: true },
  );
  assert.throws(() =>
    parseValue('maintenance', { text: '', severity: 'info' }),
  );
  assert.deepEqual(
    parseValue('builds', { ios: { minimum: 12, recommended: 10 } }),
    { ios: { minimum: 12, recommended: 12, updateUrl: '' } },
  );
  assert.throws(() =>
    parseValue('builds', { ios: { minimum: 1, updateUrl: 'http://x' } }),
  );
  const f = fromRows([
    { key: 'rite.lab', value: '"off"' },
    { key: 'nonsense', value: '"off"' },
    { key: 'guests', value: 'not json' },
  ]);
  assert.deepEqual(f.switches, { 'rite.lab': 'off' });
  const p = publicFlags(flags({ rite: 'kill', guests: 'on' }));
  assert.deepEqual(p.off, [
    'rite',
    'rite.ritual',
    'puzzle.souls',
    'puzzle.seal',
    'puzzle.spell',
    'online.voice',
    'ai',
    'ai.rated',
    'ai.text',
    'ai.text.influence',
    'push',
  ]);
  assert.equal(publicEnabled(p, 'rite.grid'), false);
  assert.equal(publicEnabled(p, 'guests'), true);
  assert.equal(publicEnabled(null, 'rite'), true);
});

void test('a switch that starts off is off until a row turns it on', () => {
  const none = flags({});
  assert.equal(state(none, 'ai'), 'off');
  assert.equal(automaticEnabled(none), false);
  assert.ok(publicFlags(none).off.includes('ai'));
  // A client that has not loaded its switches offers nothing that starts off.
  assert.equal(publicEnabled(null, 'ai'), false);
  assert.equal(publicEnabled(publicFlags(none), 'ai'), false);
  const on = flags({
    ai: 'on',
    'rite.ritual': 'on',
    'puzzle.souls': 'on',
    'puzzle.seal': 'on',
    'puzzle.spell': 'on',
    'online.voice': 'on',
    'ai.rated': 'on',
    'ai.text': 'on',
    'ai.text.influence': 'on',
    push: 'on',
  });
  assert.equal(automaticEnabled(on), true);
  assert.deepEqual(publicFlags(on).off, []);
  assert.equal(publicEnabled(publicFlags(on), 'ai'), true);
  // Turned off again by a row, it is listed once.
  assert.deepEqual(publicFlags(flags({ ai: 'off' })).off, [
    'ai',
    'rite.ritual',
    'puzzle.souls',
    'puzzle.seal',
    'puzzle.spell',
    'online.voice',
    'ai.rated',
    'ai.text',
    'ai.text.influence',
    'push',
  ]);
  // It has no kill: a running game is never ended by it.
  assert.throws(() => parseValue('ai', 'kill'), /no kill/);
  // Every other switch still starts on.
  assert.equal(state(none, 'online'), 'on');
  assert.equal(state(none, 'guests'), 'on');
});

void test('each puzzle game has one switch, grouped apart from the Night Rite; the Ritual starts off', () => {
  const games = SWITCHES.filter((s) => s.group === 'Puzzle games');
  assert.deepEqual(
    games.map((s) => s.key),
    ['rite.board', 'rite.grid', 'rite.ritual', 'rite.lab'],
  );
  assert.deepEqual(
    SWITCHES.filter((s) => s.group === 'Night Rite').map((s) => s.key),
    ['rite'],
  );
  for (const f of [flags({}), publicFlags(flags({})), null, undefined])
    assert.deepEqual(puzzleGamesOn(f), ['board', 'grid', 'lab']);
  // A stored row wins over how a switch starts, both ways.
  for (const f of [
    ritualOn({ 'rite.lab': 'off' }),
    publicFlags(ritualOn({ 'rite.lab': 'off' })),
  ])
    assert.deepEqual(puzzleGamesOn(f), ['board', 'grid', 'ritual']);
  // A killed game is off too.
  assert.equal(puzzleGameOn(flags({ 'rite.grid': 'kill' }), 'grid'), false);
});

void test('turning off the Night Rite leaves every puzzle game on for the Puzzle Room', () => {
  for (const value of ['off', 'kill'] as const) {
    const f = ritualOn({ rite: value });
    assert.deepEqual(puzzleGamesOn(f), GAMES);
    assert.deepEqual(puzzleGamesOn(publicFlags(f)), GAMES);
    // The Night Rite itself has none.
    assert.equal(publicEnabled(publicFlags(f), 'rite.board'), false);
  }
});

void test('a Night Rite setup offers the puzzles it names that are on, or all that are on', () => {
  const none = flags({});
  assert.deepEqual(offeredPatterns(none, DEFAULT_CONFIG.patterns), [
    'board',
    'grid',
    'lab',
  ]);
  assert.deepEqual(offeredPatterns(none, ['ritual', 'lab']), ['lab']);
  assert.deepEqual(offeredPatterns(none, ['ritual']), ['board', 'grid', 'lab']);
  assert.deepEqual(offeredPatterns(ritualOn(), DEFAULT_CONFIG.patterns), GAMES);
  // Boxes the Storyteller cleared stay cleared.
  assert.deepEqual(offeredPatterns(none, []), []);
  const allOff = flags(
    Object.fromEntries(GAMES.map((p) => ['rite.' + p, 'off' as const])),
  );
  assert.deepEqual(offeredPatterns(allOff, GAMES), []);
});

void test('a saved Night Rite cannot name a puzzle that is off', () => {
  // Settings that name no puzzles get the defaults that are on.
  assert.deepEqual(riteConfigAllowed({ enabled: true }, flags({})).patterns, [
    'board',
    'grid',
    'lab',
  ]);
  assert.deepEqual(
    riteConfigAllowed({ enabled: true }, ritualOn()).patterns,
    GAMES,
  );
  assert.throws(
    () =>
      riteConfigAllowed(
        { enabled: true, patterns: ['board', 'ritual'] },
        flags({}),
      ),
    /unavailable/,
  );
  assert.throws(
    () =>
      riteConfigAllowed(
        { enabled: true, patterns: ['board'] },
        flags({ rite: 'off' }),
      ),
    /unavailable/,
  );
  // Turning the Rite off is always allowed.
  const off = { enabled: false, patterns: ['ritual' as const] };
  assert.deepEqual(riteConfigAllowed(off, flags({ rite: 'off' })), off);
});

void test('a table whose saved setup has the Ritual plays the games that are on', () => {
  const mixed = lobby(GAMES, 12);
  assert.ok(mixed.rite!.plans.some((p) => p.kind === 'ritual'));
  const teams = mixed.rite!.plans.map((p) => p.members);
  applyStartFlags(mixed, flags({}), 1);
  assert.deepEqual(mixed.rite!.config.patterns, ['board', 'grid', 'lab']);
  assert.ok(mixed.rite!.plans.every((p) => p.kind !== 'ritual'));
  assert.deepEqual(
    mixed.rite!.plans.map((p) => p.members),
    teams,
  );
  // A setup of the Ritual alone falls back to every game that is on.
  const alone = lobby(['ritual']);
  applyStartFlags(alone, flags({ 'rite.grid': 'off' }), 1);
  assert.equal(alone.rite!.config.enabled, true);
  assert.deepEqual(alone.rite!.config.patterns, ['board', 'lab']);
  assert.ok(alone.rite!.plans.every((p) => ['board', 'lab'].includes(p.kind)));
  assert.deepEqual(riteSetupIssues(alone), []);
  // With every game off there is no Night Rite.
  const none = lobby(['ritual']);
  applyStartFlags(
    none,
    flags({ 'rite.board': 'off', 'rite.grid': 'off', 'rite.lab': 'off' }),
    1,
  );
  assert.equal(none.rite!.config.enabled, false);
  // A table the AI Storyteller runs plays its own puzzles or none.
  const automatic = lobby(['board', 'lab']);
  automatic.automatic = { organizer: 'p0', account: 'a0' };
  applyStartFlags(
    automatic,
    flags({ 'rite.board': 'off', 'rite.lab': 'off' }),
    1,
  );
  assert.equal(automatic.rite!.config.enabled, false);
  // Turned on again, the Ritual is dealt as it was set up.
  const back = lobby(['ritual']);
  applyStartFlags(back, ritualOn(), 1);
  assert.deepEqual(back.rite!.config.patterns, ['ritual']);
});

void test('a Night Rite already playing the Ritual finishes with its switch off by default', () => {
  const g = running(['ritual'], { ritualFirstNight: 2 });
  const before = JSON.stringify(g);
  assert.equal(enforceKills(g, flags({}), 300), false);
  assert.equal(JSON.stringify(g), before);
  for (const { state } of g.rite!.squads)
    for (const [id, ritual] of Object.entries((state as RitualState).rituals))
      riteAction(
        g,
        { id, host: false },
        {
          action: 'riteRitualPerform',
          epoch: g.rite!.epoch,
          night: g.night,
          altar: ritual.target,
        },
        350,
      );
  resolveRite(g, 400, true);
  assert.equal(g.rite!.status, 'complete');
  // One still waiting for its first night keeps its vigils too.
  const dormant = lobby(['ritual']);
  dormant.gameStartedAt = 1;
  beginNight(dormant, 100);
  assert.equal(enforceKills(dormant, flags({}), 150), false);
  beginNight(dormant, 200);
  assert.ok(dormant.rite!.squads.every((s) => s.kind === 'ritual'));
});

void test('settings saved without a puzzle move its vigils and keep the teams', () => {
  const g = lobby(GAMES, 12);
  const teams = g.rite!.plans.map((p) => p.members);
  configureRite(g, {
    action: 'configureRite',
    config: { enabled: true, patterns: ['board', 'grid', 'lab'] },
  });
  assert.ok(g.rite!.plans.every((p) => p.kind !== 'ritual'));
  assert.deepEqual(
    g.rite!.plans.map((p) => p.members),
    teams,
  );
  assert.deepEqual(riteSetupIssues(g), []);
});

void test('rated games are left to the AI Storyteller by a switch of its own that starts off', () => {
  const group = SWITCHES.filter((s) => s.group === 'AI Storyteller');
  assert.deepEqual(
    group.slice(0, 2).map((s) => [s.key, s.label, s.initial]),
    [
      ['ai', 'AI Storyteller tables', 'off'],
      ['ai.rated', 'Rated games need the AI Storyteller', 'off'],
    ],
  );
  assert.equal(ratedNeedsAi(flags({})), false);
  assert.equal(publicEnabled(null, 'ai.rated'), false);
  // It stands on its own: it says nothing about which tables are open.
  assert.equal(ratedNeedsAi(flags({ 'ai.rated': 'on' })), true);
  assert.equal(ratedNeedsAi(flags({ ai: 'on' })), false);
  assert.equal(automaticEnabled(flags({ 'ai.rated': 'on' })), false);
  assert.throws(() => parseValue('ai.rated', 'kill'), /no kill/);
});

void test('scored choices have a switch of their own and never outlive the pilot’s', () => {
  // Starts on, so opening the pilot opens scoring with it.
  assert.equal(state(flags({}), 'ai.scoring'), 'on');
  assert.equal(scoringEnabled(flags({ ai: 'on' })), true);
  // Off alone: tables and starts stay open, scoring stops.
  const neutral = flags({ ai: 'on', 'ai.scoring': 'off' });
  assert.equal(automaticEnabled(neutral), true);
  assert.equal(scoringEnabled(neutral), false);
  // The pilot closed: no scoring either, whatever its own switch says.
  assert.equal(scoringEnabled(flags({})), false);
  assert.equal(scoringEnabled(flags({ ai: 'off', 'ai.scoring': 'on' })), false);
  // Neither has a kill: a running game is never ended by a switch.
  assert.throws(() => parseValue('ai.scoring', 'kill'), /no kill/);
  assert.deepEqual(publicFlags(neutral).off, [
    'ai.scoring',
    'rite.ritual',
    'puzzle.souls',
    'puzzle.seal',
    'puzzle.spell',
    'online.voice',
    'ai.rated',
    'ai.text',
    'ai.text.influence',
    'push',
  ]);
});

void test('reading public claims starts off and never outlives the pilot', () => {
  assert.equal(readingEnabled(flags({ ai: 'on' })), false);
  assert.equal(readingEnabled(flags({ 'ai.text': 'on' })), false);
  const on = flags({ ai: 'on', 'ai.text': 'on' });
  assert.equal(readingEnabled(on), true);
  // Turning it off is enough: running tables are told, and it has no kill.
  assert.equal(switchDef('ai.text')!.tells, true);
  assert.throws(() => parseValue('ai.text', 'kill'), /no kill/);
  // It changes nothing about scored choices.
  assert.equal(scoringEnabled(on), true);
  assert.equal(scoringEnabled(flags({ ai: 'on', 'ai.text': 'off' })), true);
});

void test('starting a game captures switches: off patterns leave the Rite, off scripts and paused games refuse', () => {
  const g = lobby(['grid', 'ritual', 'board']);
  const teams = g.rite!.plans.map((p) => p.members);
  applyStartFlags(g, ritualOn({ 'rite.board': 'off' }), 1);
  assert.deepEqual(g.rite!.config.patterns, ['grid', 'ritual']);
  assert.ok(g.rite!.plans.every((p) => p.kind !== 'board'));
  // The Storyteller's teams stay as placed; only patterns move.
  assert.deepEqual(
    g.rite!.plans.map((p) => p.members),
    teams,
  );
  assert.ok(g.rite!.config.enabled);

  const off = lobby();
  applyStartFlags(off, flags({ rite: 'off' }), 1);
  assert.equal(off.rite!.config.enabled, false);

  // Only Divination left with a count it can't split: the Rite turns off.
  const odd = lobby(['grid', 'ritual'], 7);
  applyStartFlags(odd, ritualOn({ 'rite.grid': 'off' }), 1);
  assert.equal(odd.rite!.config.enabled, false);

  assert.throws(
    () => applyStartFlags(lobby(), flags({ 'script.horrors': 'off' }), 1),
    /Choose another script/,
  );
  assert.throws(
    () =>
      applyStartFlags(
        lobby(),
        flags(
          {},
          {
            maintenance: {
              text: 'Upgrading',
              severity: 'info',
              newGamesDisabled: true,
            },
          },
        ),
        1,
      ),
    new RegExp(NEW_GAMES_OFF.slice(0, 20)),
  );
});

void test('off (not kill) never touches a running game', () => {
  const g = running();
  const before = JSON.stringify(g);
  assert.equal(
    enforceKills(g, flags({ rite: 'off', 'rite.grid': 'off' }), 300),
    false,
  );
  assert.equal(JSON.stringify(g), before);
});

void test('killing the Rite closes it with no reward and tells the table', () => {
  const g = running();
  assert.equal(enforceKills(g, flags({ rite: 'kill' }), 300), true);
  assert.equal(g.rite!.config.enabled, false);
  assert.equal(g.rite!.squads.length, 0);
  assert.ok(g.messages.some((m) => m.text === RITE_CLOSED && m.to === 'all'));
  resolveRite(g, 400, true);
  assert.notEqual(g.rite!.status, 'complete');
  assert.ok(!g.rite!.rewardApplied);
  // Idempotent: a second pass changes nothing.
  assert.equal(enforceKills(g, flags({ rite: 'kill' }), 500), false);
});

void test('killing one pattern withdraws its vigils; the threshold counts the rest', () => {
  const g = running(['grid', 'ritual']);
  const grid = g.rite!.squads.find((s) => s.kind === 'grid')!;
  const ritual = g.rite!.squads.find((s) => s.kind === 'ritual')!;
  assert.equal(enforceKills(g, flags({ 'rite.grid': 'kill' }), 300), true);
  assert.deepEqual(
    g.rite!.squads.map((s) => s.id),
    [ritual.id],
  );
  assert.deepEqual(g.rite!.config.patterns, ['ritual']);
  for (const id of grid.members)
    assert.ok(g.messages.some((m) => m.to === id && /withdrawn/.test(m.text)));
  assert.equal(enforceKills(g, flags({ 'rite.grid': 'kill' }), 301), false);
  // The remaining vigil alone decides: complete it and the Rite completes.
  g.rite!.squads[0].completeNight = g.night;
  resolveRite(g, 400, true);
  assert.equal(g.rite!.status, 'complete');
});

void test('killing every open pattern closes the Rite; dormant Rites re-plan', () => {
  const all = running(['grid', 'ritual']);
  enforceKills(all, flags({ 'rite.grid': 'kill', 'rite.ritual': 'kill' }), 300);
  assert.equal(all.rite!.config.enabled, false);

  const dormant = lobby(['grid', 'ritual', 'board']);
  dormant.gameStartedAt = 1;
  beginNight(dormant, 100); // night 1: still dormant
  assert.equal(dormant.rite!.status, 'dormant');
  assert.equal(
    enforceKills(dormant, flags({ 'rite.board': 'kill' }), 150),
    true,
  );
  assert.ok(dormant.rite!.plans.every((p) => p.kind !== 'board'));
  assert.ok(dormant.rite!.config.enabled);
});

void test('Online Play: off leaves running tables alone; kill turns it off in any phase and tells the table', () => {
  assert.equal(parseValue('online', 'kill'), 'kill');
  assert.equal(
    publicEnabled(publicFlags(flags({ online: 'off' })), 'online'),
    false,
  );
  for (const phase of ['lobby', 'discovery', 'night', 'ended'] as const) {
    const g = newGame('FLAG', 'Host');
    g.online = newOnline();
    g.phase = phase;
    assert.equal(enforceKills(g, flags({ online: 'off' }), 1), false);
    assert.ok(g.online);
    assert.equal(enforceKills(g, flags({ online: 'kill' }), 2), true);
    assert.equal(g.online, undefined);
    assert.equal(g.log.at(-1)?.text, ONLINE_CLOSED);
    assert.equal(g.log.at(-1)?.public, true);
    assert.deepEqual(
      g.messages.map((m) => [m.to, m.text]),
      [['all', ONLINE_CLOSED]],
    );
    // Once: a table in person is never touched.
    assert.equal(enforceKills(g, flags({ online: 'kill' }), 3), false);
    assert.equal(g.messages.length, 1);
  }
});
