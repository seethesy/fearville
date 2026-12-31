// Every field the table views send, as paths with the type of their value
// (`players[].alive: boolean`), for the snapshot in tests/view-fields.txt.
// A page opened before a deploy keeps reading the fields it was built with,
// so a field may only go, or change its type, one release after the code
// stops using it (docs/deploy.md).
//
// Fields that depend on the state only show where a table reaches it, so
// `viewFields` builds many: the staging fixtures (every phase of every
// script), whole nights played without the Sandbox, and tables with what
// people leave behind (choices, notes, votes, houses) written straight into
// the typed state. The snapshot holds names and types only, never a value.
import { enableAutomatic } from '../lib/game/storyteller/director.ts';
import {
  organizedLanterns,
  standardLobby,
} from '../lib/game/storyteller/fixture.ts';
import {
  eligibleVoters,
  execute,
  nightChoiceTask,
  tasks,
} from '../lib/game/engine.ts';
import { enqueueDeath } from '../lib/game/rules/night.ts';
import { LIVE_FEED_LIMIT } from '../lib/game/feed.ts';
import { returnToLobby } from '../lib/game/lobby.ts';
import {
  HMS_LEFT_ROLES,
  newGame,
  newOnline,
  newPlayer,
  role,
  type Actor,
  type Command,
  type Game,
  type HouseRequest,
  type HouseVisit,
  type NightChoice,
  type Notebook,
  type StoryNote,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import {
  buildFixture,
  FIXTURES,
  fixtureScripts,
  type FixtureId,
  type FixtureScript,
} from '../lib/staging/fixtures.ts';
import { approveQuestions } from './end-day.ts';
import { startFormer } from './former-roster.ts';
import { dealRoles, storytellerPicks } from './setup-picks.ts';

/** Path to types (`null | string`), for each kind of viewer. */
export type ViewFields = Record<Viewer, Map<string, string>>;
type Viewer = 'player' | 'storyteller';

export const SNAPSHOT = 'tests/view-fields.txt';
export const UPDATE =
  'node --experimental-strip-types scripts/generate-view-fields.mjs';

const NOW = 1_800_000_000_000;
const HOST: Actor = { id: 'host', host: true };

// ---- Paths ---------------------------------------------------------------

// Objects keyed by a player, a role or a puzzle's own ids: `votes{}`.
const RECORDS = new Set([
  'ballots',
  'messageReads',
  'mvpCounts',
  'placements',
  'players',
  'rituals',
  'roles',
  'shields',
  'snapshots',
  'submissions',
  'truths',
  'votes',
]);
// How a riddle was put together. It nests differently in every puzzle.
const OPAQUE = new Set(['logic']);

/**
 * What was seen at one path: the types there, and what is below it by field
 * name, or by `[]` for a list's items and `{}` for a record's.
 */
type Seen = { name: string; types: Set<string>; below: Map<string, Seen> };
const nothing = (name = ''): Seen => ({
  name,
  types: new Set(),
  below: new Map(),
});
const ITEMS = new Set(['[]', '{}']);
function below(seen: Seen, step: string): Seen {
  let next = seen.below.get(step);
  if (!next) {
    next = nothing(ITEMS.has(step) ? '' : step);
    seen.below.set(step, next);
  }
  return next;
}

/** Adds the types of `value`, and of everything in it, to `seen`. */
function addTypes(value: unknown, seen: Seen, seats: Set<string>) {
  if (value === null || typeof value !== 'object') {
    seen.types.add(value === null ? 'null' : typeof value);
    return;
  }
  seen.types.add(Array.isArray(value) ? 'array' : 'object');
  if (OPAQUE.has(seen.name)) return;
  // JSON leaves out what is undefined, so it is never sent.
  const keys = Object.keys(value).filter(
    (key) => (value as Record<string, unknown>)[key] !== undefined,
  );
  const items = Array.isArray(value)
    ? '[]'
    : RECORDS.has(seen.name)
      ? '{}'
      : null;
  if (!items && keys.some((key) => !seen.below.has(key)))
    refuseIds(seen.name, keys, seats);
  for (const key of keys)
    addTypes(
      (value as Record<string, unknown>)[key],
      below(seen, items ?? key),
      seats,
    );
}

/** Throws when an object's keys are seats, or are all roles. */
function refuseIds(name: string, keys: string[], seats: Set<string>) {
  if (
    keys.some((key) => seats.has(key) || !/^[a-z]\w*$/i.test(key)) ||
    keys.every((key) => role(key))
  )
    throw new Error(
      `"${name}" is keyed by ids, which the snapshot may not hold. List it in RECORDS (tests/view-fields.ts).`,
    );
}

/** Every path below `seen` with its types. */
function paths(seen: Seen, at = ''): [path: string, types: string][] {
  return [...seen.below].flatMap(([step, next]) => {
    const path = at && !ITEMS.has(step) ? `${at}.${step}` : at + step;
    return [[path, [...next.types].sort().join(' | ')], ...paths(next, path)];
  });
}

// ---- Tables --------------------------------------------------------------

/** Deterministic `crypto.randomUUID`, so every run builds the same tables. */
function sameIds<T>(build: () => T): T {
  const original = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
  let n = 0;
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true,
    value: () =>
      `00000000-0000-4000-8000-${(n++).toString(16).padStart(12, '0')}`,
  });
  try {
    return build();
  } finally {
    if (original) Object.defineProperty(crypto, 'randomUUID', original);
    else delete (crypto as { randomUUID?: unknown }).randomUUID;
  }
}

/** Records the views of a table, or of its Storyteller alone. */
type Show = (g: Game, now?: number, viewers?: 'all' | 'storyteller') => void;

const fixture = (id: FixtureId, script: FixtureScript = 'horrorsPlus') =>
  // Nine seat every script, and make vigils of three.
  buildFixture(id, NOW, { script, seats: 9 });

/** The staging fixtures: every phase of every script, in the Sandbox. */
function fixtures(show: Show) {
  for (const { id } of FIXTURES)
    for (const script of fixtureScripts(id))
      // Making a riddle takes longer than all the other fixtures together.
      if (id !== 'rite-grid' || script === 'horrorsPlus')
        show(fixture(id, script));
}

const CHOICE: NightChoice = {
  id: 'choice',
  target: 'a',
  target2: 'b',
  target3: 'c',
  text: 'text',
  guesses: [{ player: 'a', role: 'b' }],
  pass: false,
  flag: true,
  pick: 'pick',
};

/**
 * Two nights and days with timers. Every task of the night is seen before
 * and after its choice, and at the Storyteller's step for it. `offset`
 * picks which of the script's roles are dealt; `former` deals the roles a
 * table from before the script's last roster may still hold.
 */
function nights(
  show: Show,
  script: FixtureScript,
  offset: number,
  former: string[] = [],
) {
  let now = NOW;
  const run = (command: Command) => execute(g, HOST, command, now);
  const g = newGame('FIELDS', 'Host', { backdrop: 'lake' });
  g.script = script;
  g.players = Array.from({ length: 12 }, (_, i) => ({
    ...newPlayer(`Player ${i + 1}`, i + 1),
    backdrop: 'lake',
  }));
  dealRoles(g, now, offset);
  former.forEach((id, i) => {
    g.players[i].role = g.players[i].shown = id;
  });
  show(g, now, 'storyteller');
  startFormer(g, () =>
    run({
      ...storytellerPicks(g),
      action: 'start',
      ...(former.length && { override: true }),
    }),
  );
  for (let night = 1; night <= 2; night++) {
    show(g, now);
    for (const p of g.players) {
      const task = nightChoiceTask(g, p.id);
      if (task) (g.nightChoices ??= {})[task.key] = { ...CHOICE };
    }
    show(g, now);
    now = Math.max(now, g.nightChoiceDeadline ?? 0) + 1000;
    run({ action: 'nightDefer' });
    for (;;) {
      const task = tasks(g).find((t) => !t.done);
      if (!task) break;
      show(g, now, 'storyteller');
      run({ action: 'nightSkip', task: task.key, night: g.night });
    }
    show(dying(g), now, 'storyteller');
    run({ action: 'dawn' });
    show(g, now);
    run({ action: 'overridePhase', phase: 'dayReview' });
    show(g, now, 'storyteller');
    approveQuestions(g, now);
    run({ action: 'finishDay' });
  }
  run({ action: 'end', winner: 'evil' });
  show(g, now);
}

/**
 * The end of a night with every way a death can end: it happens, it asks
 * for an answer, something stops it, someone takes the player's place, or
 * the player is back at dawn.
 */
function dying(night: Game) {
  const g = structuredClone(night);
  const [a, b, c, d, e] = g.players;
  for (const p of g.players) p.alive = p.publicAlive = true;
  Object.assign(d, { role: 'guardian', charge: a.id });
  Object.assign(e, { role: 'guardianangel', charge: c.id });
  b.protected = true;
  for (const p of [a, b, c]) enqueueDeath(g, p.id, 'cause', { by: 'monster' });
  return g;
}

const NOTEBOOK: Notebook = {
  roles: { role: 1 },
  players: {
    a: {
      role: 'role',
      confidence: 'suspected',
      note: 'note',
      marks: { cursed: [1], feared: [1] },
    },
  },
  text: 'text',
};
const STORY_NOTES: StoryNote[] = [
  {
    kind: 'red-herring',
    night: 1,
    seats: ['a'],
    detective: 'a',
    asked: ['a'],
    seat: 'a',
    role: 'role',
    via: 'curse',
  },
  {
    kind: 'contradiction',
    night: 1,
    seats: ['a'],
    wrong: { recipient: 'a', night: 1 },
    right: { recipient: 'a', night: 1 },
    seat: 'a',
    role: 'role',
  },
  {
    kind: 'revelation',
    night: 1,
    seats: ['a'],
    recipient: 'a',
    earlier: ['a'],
    seat: 'a',
    role: 'role',
  },
];

/** What a game people care about leaves at a table, in any phase. */
function lived(g: Game) {
  const [a, b, c, d] = g.players;
  delete g.sandbox;
  g.deadline = NOW + 60_000;
  g.ranked = true;
  g.progression = {
    ranked: true,
    hostAccount: 'account',
    seats: g.players.map((p) => ({
      player: p.id,
      account: 'account',
      team: 'good',
      rating: 1000,
      rankedGames: 1,
      opponentRating: 1000,
      teamRating: 1000,
      win: 10,
      loss: -10,
    })),
  };
  g.notebooks = Object.fromEntries(g.players.map((p) => [p.id, NOTEBOOK]));
  g.messageReads = Object.fromEntries(
    g.players.map((p) => [p.id, { host: NOW, player: NOW }]),
  );
  g.mvpVotes = { host: [a.id], [a.id]: [b.id] };
  g.storyNotes = STORY_NOTES;
  g.decisions = [
    ...(g.decisions ?? []),
    { id: 'd', at: NOW, actor: 'host', text: 'text', playerIds: [a.id] },
  ];
  // More than one page of each feed.
  for (let i = 0; i <= LIVE_FEED_LIMIT; i++) {
    const entry = { id: `entry-${i}`, text: 'text', at: NOW };
    g.log.push({ ...entry, public: true });
    g.history.push({ ...entry, before: '' });
    g.messages.push({
      ...entry,
      from: 'host',
      to: 'all',
      kind: 'info',
      answers: 'task',
      participants: [a.id, b.id],
    });
  }
  g.nightIntroductions = { [a.id]: { id: 'introduction', text: 'text' } };
  g.startTold = { [a.id]: [{ task: 'demoninfo', text: 'text' }] };
  Object.assign(b, { alive: false, publicAlive: false });
  Object.assign(d, { curse: 'fractured', fractured: a.role });
  if (!g.hms) return g;
  g.hms.stRole = b.role;
  g.hms.declared = { [a.id]: { day: g.day, what: 'kill', target: b.id } };
  if (g.phase === 'night') {
    g.hms.channel = { id: 'channel', a: a.id, b: b.id, night: g.night };
    g.hms.deathQueue = [
      {
        id: 'death',
        player: a.id,
        cause: 'cause',
        ready: true,
        night: true,
        bodyguard: { player: c.id },
      },
    ];
  } else {
    g.dawnAnnouncement = {
      id: 'dawn',
      night: g.night,
      names: [b.name],
      playerIds: [b.id],
      comets: [{ player: c.id, name: c.name, alignment: 'evil' }],
      skipped: true,
    };
    g.hms.declaredKill = {
      id: 'kill',
      player: a.id,
      target: b.id,
      named: g.phase === 'discovery',
      day: g.day,
      died: true,
    };
  }
  return g;
}

/** Played tables, with timers, ratings and what their people wrote. */
function played(show: Show) {
  show(lived(fixture('night-1')));
  // A Nightstalker while the night's timer stands still: the glimpse has no end.
  const still = fixture('night-1');
  still.players[0].role = still.players[0].shown = 'sphinx';
  show(still);
  show(lived(fixture('discovery')));
  const voting = lived(fixture('voting'));
  const [abstains] = eligibleVoters(voting);
  voting.active!.votes[abstains.id] = null;
  show(voting);
  const review = lived(fixture('day-review'));
  Object.assign(review.ballots[0], { invalid: [review.players[0].id] });
  review.ballots[0].votes[review.players[0].id] = null;
  const [claimant, claimed] = review.players;
  review.hms!.claims = [
    {
      id: 'claim',
      player: claimant.id,
      role: 'vigilante',
      target: claimed.id,
    },
  ];
  show(review);
  const ended = lived(fixture('ended-no-rite'));
  ended.online = newOnline();
  show(ended);
  returnToLobby(ended, NOW);
  show(ended);
  // Too few people for any role counts.
  const waiting = newGame('FIELDS', 'Host');
  waiting.players = [newPlayer('Player 1', 0)];
  waiting.rite = { ...fixture('lobby').rite!, plans: [] };
  show(waiting);
}

/** Loki with somebody dead and a Wukong who holds something, day and night. */
function travelers(show: Show) {
  for (const id of ['discovery', 'night-2-no-rite'] as const) {
    const g = fixture(id, 'celestialsPlus');
    const [loki, wukong, dead, other] = g.players;
    loki.role = loki.shown = 'loki';
    wukong.role = wukong.shown = 'wukong';
    dead.alive = dead.publicAlive = false;
    g.hms!.wukong = {
      [wukong.id]: {
        held: [
          { role: 'dreameater', night: 1 },
          { role: 'comet', night: 1 },
        ],
        list: {
          roles: [{ player: other.id, role: other.role }],
          right: false,
        },
      },
    };
    g.nightChoiceTasks?.push({
      key: `wukong:${wukong.id}`,
      role: 'wukong',
      player: wukong.id,
      name: 'Wukong',
      done: false,
    });
    show(g);
  }
}

/** Online Play: a Discovery with a visit, a request and a held place. */
function online(show: Show) {
  const g = lived(fixture('discovery'));
  const [owner, guest, invited, knocking, lost, closed] = g.players.map(
    (p) => p.id,
  );
  const visit = (id: string): HouseVisit => ({
    id,
    house: 'house',
    session: 'session',
    since: NOW,
  });
  const request = (kind: HouseRequest['kind'], player: string) => ({
    id: kind,
    kind,
    house: 'house',
    player,
    owner,
    at: NOW,
    expires: NOW + 1000,
  });
  g.online = {
    transcript: 'transcript',
    houses: [
      {
        id: 'house',
        owner,
        locked: true,
        created: NOW,
        handed: { from: guest, at: NOW },
      },
    ],
    visits: { [owner]: visit('a'), [guest]: visit('b') },
    reserved: {
      [lost]: { house: 'house', session: 'session', at: NOW, until: NOW + 1 },
    },
    requests: [request('invite', invited), request('knock', knocking)],
    restricted: [guest],
    recalled: true,
    closed: { [closed]: owner },
  };
  show(g);
}

/** Tables the server runs: the lobby, a game, and a game that stopped. */
function automatic(show: Show) {
  show(standardLobby(4));
  show(standardLobby(8));
  const g = organizedLanterns(NOW);
  enableAutomatic(g, 'seed');
  show(g, NOW);
  g.director!.pause = {
    id: 'pause',
    reason: 'integrity',
    code: 'code',
    at: NOW,
    lapsed: true,
  };
  show(g, NOW);
  delete g.director;
  g.phase = 'ended';
  show(lived(g));
}

/** Night Rite vigils part-way, each with a vote, an answer or an attempt. */
function vigils(show: Show) {
  const triple = { character: 0, location: 0, activity: 0 };
  for (const id of [
    'rite-board',
    'rite-lab',
    'rite-ritual',
    'rite-grid',
  ] as const) {
    const g = fixture(id);
    const rite = g.rite!;
    rite.lockUntil = NOW - 1000;
    rite.windowEnd = NOW + 60_000;
    show(g);
    for (const { state, members } of rite.squads) {
      const [a, b] = members;
      if (state.type === 'grid') {
        state.placements = { [a]: [triple] };
        state.submissions = { [a]: [triple] };
      } else if (state.type === 'ritual') {
        const attempts = [{ night: g.night, ok: true }];
        Object.assign(state.rituals[a], { attempts, doneNight: g.night });
      } else {
        const turn = state.turn!;
        turn.log = [{ player: a, at: NOW, kind: 'move', detail: 'detail' }];
        turn.ruined = b;
        turn.vote = {
          id: 'vote',
          kind: 'undo',
          caller: a,
          deadline: NOW,
          ballots: { [b]: true },
        };
        turn.voteResult = { id: 'vote', passed: true };
        turn.snapshots = { [a]: state.original };
        // Null until the server has worked the shortest solution out.
        state.distance = null;
        if (state.type === 'lab') {
          const before = state.original;
          state.history = [{ night: g.night, before, from: 'a', to: 'b' }];
        }
      }
    }
    rite.squads[0].completeNight = g.night;
    show(g);
    rite.pendingRedeal = [rite.squads[0].id];
    show(g);
  }
}

/** Calls `show` with every table the snapshot is taken from. */
function tables(show: Show) {
  fixtures(show);
  // Together these deal every role of both scripts: Plus has all of Standard.
  for (const script of ['horrorsPlus', 'celestialsPlus'] as const)
    for (const offset of [0, 11, 22, 33, 44]) nights(show, script, offset);
  nights(
    show,
    'celestialsPlus',
    0,
    HMS_LEFT_ROLES.map((r) => r.id),
  );
  played(show);
  travelers(show);
  online(show);
  automatic(show);
  vigils(show);
}

/** The fields of the views of every seat and the Storyteller. */
export function viewFields(): ViewFields {
  const seen = { player: nothing(), storyteller: nothing() };
  sameIds(() =>
    tables((g, now = NOW, viewers = 'all') => {
      const seats = g.players.map((p) => p.id);
      const actors = [
        HOST,
        ...(viewers === 'all' ? seats : []).map((id) => ({ id, host: false })),
      ];
      for (const actor of actors)
        // A table's socket leaves out a finished game's details, which the
        // page then loads.
        for (const compact of g.recaps?.length ? [false, true] : [false])
          addTypes(
            view(g, actor, 1, now, false, compact),
            seen[actor.host ? 'storyteller' : 'player'],
            new Set(seats),
          );
    }),
  );
  return {
    player: new Map(paths(seen.player)),
    storyteller: new Map(paths(seen.storyteller)),
  };
}

// ---- Snapshot ------------------------------------------------------------

const VIEWERS: Viewer[] = ['player', 'storyteller'];
const HEADER = `# Every field a table view sends, with its type, as
# tests/view-fields.test.ts finds it. An open page may rely on each line until
# the release after the one that stops using it (docs/deploy.md).
# Add new fields with:
# ${UPDATE}
# That never takes a line out. Delete or change one by hand, in the release
# that drops the field.
`;

/** The snapshot file's text for these fields. */
export function writeSnapshot(fields: ViewFields): string {
  return VIEWERS.reduce((text, viewer) => {
    const lines = [...fields[viewer].keys()]
      .sort()
      .map((path) => `${path}: ${fields[viewer].get(path)}\n`);
    return `${text}\n[${viewer}]\n${lines.join('')}`;
  }, HEADER);
}

/** The fields a snapshot file's text lists. */
export function readSnapshot(text: string): ViewFields {
  const fields: ViewFields = { player: new Map(), storyteller: new Map() };
  let viewer: Viewer = 'player';
  for (const line of text.split(/\r?\n/)) {
    const section = VIEWERS.find((name) => line === `[${name}]`);
    if (section) viewer = section;
    else if (line && !line.startsWith('#')) {
      const [path, types] = line.split(': ');
      fields[viewer].set(path, types);
    }
  }
  return fields;
}

/** The snapshot with the fields it lacks. What it lists stays as it is. */
export function withNewFields(saved: ViewFields, now: ViewFields): ViewFields {
  return {
    player: new Map([...now.player, ...saved.player]),
    storyteller: new Map([...now.storyteller, ...saved.storyteller]),
  };
}

const KEEP = `An open page may still read it: keep it for one release (docs/deploy.md). If the release before this one stopped using it,`;

/** What the views no longer match in the snapshot, one line per field. */
export function fieldProblems(saved: ViewFields, now: ViewFields): string[] {
  return VIEWERS.flatMap((viewer) => {
    const problems: string[] = [];
    for (const [path, types] of saved[viewer]) {
      const found = now[viewer].get(path);
      if (found === undefined)
        problems.push(
          `${path} is gone from the ${viewer} view. ${KEEP} delete its line under [${viewer}] in ${SNAPSHOT}.`,
        );
      else if (found !== types)
        problems.push(
          `${path} in the ${viewer} view was ${types} and is now ${found}. ${KEEP} change its line under [${viewer}] in ${SNAPSHOT}.`,
        );
    }
    for (const path of now[viewer].keys())
      if (!saved[viewer].has(path))
        problems.push(
          `${path} is new in the ${viewer} view. Add it to ${SNAPSHOT}: ${UPDATE}`,
        );
    return problems;
  });
}
