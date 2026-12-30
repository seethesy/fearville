// Hidden information must never reach a viewer who should not have it.
// `view()` is put together from groups of fields (lib/game/view/), each with
// its own guards, so a new field leaks by default if its group forgets one.
// This test builds both scripts in every phase, plants unique sentinel values
// in each player's secrets, and checks every seat, the Storyteller and an admin
// observer two ways:
//   1. Sentinels: no serialized view holds another player's notebook, night
//      choice, private message, introduction, Storyteller note or log, or any
//      credential hash.
//   2. Perturbation: changing one other player's role (to the opposite
//      alignment) or night-choice target leaves the view unchanged.
// Anything a viewer may legitimately see is listed once, in ALLOWED_REVEALS
// (leak-checks.ts, which holds both checks).
// `tableView` (HTTP and socket replies) only adds blocked chat filtering on top
// of `view()`, so testing `view()` covers both.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIXTURES,
  buildFixture,
  fixtureScripts,
  type FixtureScript,
} from '../lib/staging/fixtures.ts';
import { view } from '../lib/game/view.ts';
import { withoutHiddenChat } from '../lib/game/blocked-chat.ts';
import { roleRating, teamStrength } from '../lib/game/hof/strength.ts';
import { choiceAnswerKey, execute, tasks } from '../lib/game/engine.ts';
import { recapOf } from '../lib/game/lobby.ts';
import { placeCommands } from '../lib/staging/role-set.ts';
import { setupDecisions } from '../app/table/page/setup-decisions.ts';
import { povViewer } from '../lib/game/pov.ts';
import {
  OBSERVER_ID,
  maxPlayers,
  role,
  scriptRoles,
  type Actor,
  type Game,
} from '../lib/game/types.ts';
import { fixedIds } from './fixed-ids.ts';
import {
  diff,
  NOW,
  perturbationLeaks,
  render,
  report,
  sentinelLeaks,
  strings,
  token,
  TOKEN,
  type Viewer,
} from './leak-checks.ts';

// ---- Scenarios -----------------------------------------------------------

const HOST: Actor = { id: 'host', host: true };

type Scenario = { name: string; script: FixtureScript; g: Game };

// Several seeds vary the role assignment so role-specific paths are reached.
const SEEDS = [1, 2, 3];
const STANDARD_SEATS = 9;
assert.ok(STANDARD_SEATS <= maxPlayers('horrors'));

function scenarios(): Scenario[] {
  const list: Scenario[] = [];
  for (const seed of SEEDS)
    fixedIds(seed, () => {
      for (const f of FIXTURES)
        for (const script of fixtureScripts(f.id))
          list.push({
            name: `${f.id}/${script}/seed${seed}`,
            script,
            // Standard scripts seat at most 10; 9 also
            // keeps the Night Rite fixtures' seat count divisible by three.
            // The Plus scripts keep the fixtures' default seat count.
            g: buildFixture(f.id, NOW, {
              script,
              ...(script === 'horrors' || script === 'holyMoonStars'
                ? { seats: STANDARD_SEATS }
                : {}),
            }),
          });
      // The fixtures end only Horrors games; end a Divine Celestials one too.
      const g = buildFixture('discovery', NOW, {
        script: 'holyMoonStars',
        seats: STANDARD_SEATS,
      });
      execute(g, HOST, { action: 'end', winner: 'evil' }, NOW);
      list.push({
        name: `ended/holyMoonStars/seed${seed}`,
        script: 'holyMoonStars',
        g,
      });
    });
  return list;
}

// ---- Sentinels -----------------------------------------------------------

/** A copy of the game with a unique sentinel in every secret. */
function planted(source: Game): Game {
  const g = structuredClone(source);
  g.notebooks ??= {};
  g.nightIntroductions ??= {};
  g.startTold = {};
  for (const p of g.players) {
    p.notes = token('storytellerNote', 'host');
    g.notebooks[p.id] = {
      roles: {},
      // A note about every seat, so a leak of any one entry is caught.
      players: Object.fromEntries(
        g.players.map((q) => [
          q.id,
          { role: '', confidence: '', note: token('notebook', p.id) },
        ]),
      ),
      text: token('notebook', p.id),
    };
    g.nightIntroductions[p.id] = {
      id: `intro-${p.id}`,
      text: token('introduction', p.id),
    };
    g.startTold[p.id] = [
      { task: 'demoninfo', text: token('introduction', p.id) },
    ];
    g.messages.push(
      {
        id: `to-st-${p.id}`,
        from: p.id,
        to: 'host',
        text: token('message', p.id),
        at: NOW,
        kind: 'chat',
      },
      {
        id: `from-st-${p.id}`,
        from: 'host',
        to: p.id,
        text: token('message', p.id),
        at: NOW,
        kind: 'info',
      },
    );
  }
  for (const t of g.nightChoiceTasks ?? []) {
    g.nightChoices ??= {};
    const prev = g.nightChoices[t.key];
    const text = token('nightChoice', t.player);
    g.nightChoices[t.key] = prev
      ? { ...prev, text }
      : {
          id: `choice-${t.key}`,
          target: g.players.find((p) => p.id !== t.player)?.id ?? '',
          target2: '',
          text,
        };
  }
  for (const t of g.phase === 'night' ? tasks(g) : [])
    (g.nightResults ??= {})[t.key] = {
      to: g.players.map((p) => p.id),
      answer: token('storytellerLog', 'host'),
      untrue: true,
    };
  // What the night's tasks have come to waits for the last of them. Nobody
  // reads it before that, not even the player it is for.
  if (g.phase === 'night')
    g.nightHold = {
      messages: g.players.map((p) => ({
        id: `held-${p.id}`,
        from: 'host',
        to: p.id,
        text: token('message', `held-${p.id}`),
        at: NOW,
        kind: 'info',
      })),
      faces: {},
      told: g.startTold,
    };
  g.log.push({
    id: 'private-log',
    text: token('storytellerLog', 'host'),
    at: NOW,
    public: false,
  });
  g.history.push({
    id: 'history',
    text: token('storytellerLog', 'host'),
    before: token('storytellerLog', 'host'),
    at: NOW,
  });
  g.decisions = [
    ...(g.decisions ?? []),
    {
      id: 'decision',
      at: NOW,
      actor: 'host',
      text: token('storytellerLog', 'host'),
    },
  ];
  // A Medium's night channel (Divine Celestials) between the first two seats.
  if (g.hms && g.script === 'holyMoonStars' && g.phase === 'night') {
    const [a, b] = g.players;
    g.hms.channel ??= { id: 'channel-1', a: a.id, b: b.id, night: g.night };
    const ch = g.hms.channel;
    g.messages.push({
      id: 'channel-message',
      from: ch.a,
      to: 'channel:' + ch.id,
      text: token('message', `${ch.a}+${ch.b}`),
      at: NOW,
      kind: 'chat',
    });
  }
  return g;
}

// ---- Viewers -------------------------------------------------------------

function viewers(g: Game): Viewer[] {
  const observer: Actor = {
    id: OBSERVER_ID,
    host: false,
    observer: true,
    credentialHash: token('credential', 'observer'),
  };
  return [
    {
      label: 'Storyteller',
      actor: { ...HOST, credentialHash: token('credential', 'host') },
    },
    {
      label: 'observer as Storyteller',
      actor: povViewer(g, observer, undefined),
    },
    ...g.players.flatMap((p) => [
      {
        label: `seat ${p.seat} (${p.role || 'no role'})`,
        actor: {
          id: p.id,
          host: false,
          credentialHash: token('credential', p.id),
        },
      },
      {
        label: `observer as seat ${p.seat} (${p.role || 'no role'})`,
        actor: povViewer(g, observer, p.id),
      },
    ]),
  ];
}

// ---- Tests ---------------------------------------------------------------

const ALL = scenarios();

void test('leak scenarios cover both scripts in every phase, with the Night Rite open', () => {
  const wanted = [
    'lobby',
    'night 1',
    'later night',
    'discovery',
    'discussion',
    'nomination',
    'defense',
    'voting',
    'dayReview',
    'ended',
  ];
  // Standard and Plus count together as Horrors of Fearville: the ended
  // fixtures seat a Guardian, a Plus-only Traveler.
  const family = (script: FixtureScript) =>
    script === 'holyMoonStars' ? script : 'horrors';
  for (const script of ['horrors', 'holyMoonStars'] as const) {
    const seen = new Set<string>(
      ALL.filter((s) => family(s.script) === script).map(({ g }) =>
        g.phase === 'night'
          ? g.night === 1
            ? 'night 1'
            : 'later night'
          : g.phase,
      ),
    );
    assert.deepEqual(
      wanted.filter((p) => !seen.has(p)),
      [],
      `${script} phases missing`,
    );
  }
  assert.ok(ALL.some(({ g }) => g.rite?.status === 'open'));
});

void test('no view holds another player’s planted secrets or any credential hash [slow]', () => {
  const leaks: string[] = [];
  for (const s of ALL) {
    const g = planted(s.g);
    for (const v of viewers(g)) leaks.push(...sentinelLeaks(s.name, g, v));
  }
  assert.equal(leaks.length, 0, report(leaks));
});

void test('changing another player’s role or night choice changes no view outside ALLOWED_REVEALS [slow]', () => {
  const leaks: string[] = [];
  for (const s of ALL) {
    const g = planted(s.g);
    // An observer watching a seat gets that seat's view; one stands for all.
    const vs = viewers(g).filter(
      (v) =>
        !v.actor.observer || v.actor.host || v.actor.id === g.players[0]?.id,
    );
    leaks.push(...perturbationLeaks(s.name, g, vs));
  }
  assert.equal(leaks.length, 0, report(leaks));
});

void test('the sentinel check sees planted secrets where they are allowed', () => {
  // Guards against a check that silently finds nothing.
  const s = ALL.find((x) => x.name.startsWith('ended-traveler/'))!;
  const g = planted(s.g);
  const p = g.players[0];
  const own = JSON.stringify(render(g, { id: p.id, host: false }));
  assert.ok(own.includes(token('notebook', p.id)));
  const host = JSON.stringify(render(g, HOST));
  assert.ok(host.includes(token('message', p.id)));
  assert.ok(host.includes(token('storytellerLog', 'host')));
  const night = ALL.find((x) => x.name.startsWith('rite-board/holyMoonStars'))!;
  const h = planted(night.g);
  const ch = h.hms!.channel!;
  const member = JSON.stringify(render(h, { id: ch.a, host: false }));
  assert.ok(member.includes(token('message', `${ch.a}+${ch.b}`)));
});

// Role strength, categories, subcategory ratings and totals, and the balance
// verdict are Storyteller-only. The Storyteller's client computes them from
// static ratings (lib/game/hof/strength.ts), so no view carries them, and a
// player's view must never start to. `defense` and `utility` are left out:
// `defense` is also a phase and timer key, and both only ever appear inside
// `ratings` or `subtotals`, which are checked.
const SUBCATEGORY_KEYS = [
  'knowledge',
  'investigation',
  'killing',
  'disruption',
  'deception',
];
const STRENGTH_KEYS = new Set([
  'strength',
  'category',
  'strengthCategory',
  'teamStrength',
  'typical',
  'verdict',
  'lean',
  'ratings',
  'subcategory',
  'subcategories',
  'subcategoryRatings',
  'subtotals',
  ...SUBCATEGORY_KEYS,
]);
// A verdict, or a subcategory key as a value (a total's or a rating's `key`).
const STRENGTH_VALUES = new Set([
  'Balanced',
  'Favours Good',
  'Favours Evil',
  ...SUBCATEGORY_KEYS,
]);

/** Paths in a view that carry a strength key, a subcategory or a verdict. */
function strengthLeaks(value: unknown): string[] {
  const found: string[] = [];
  for (const [path, text] of strings(value)) {
    const key = path[path.length - 1];
    if (text === key ? STRENGTH_KEYS.has(key) : STRENGTH_VALUES.has(text))
      found.push(path.join('.'));
  }
  return found;
}

void test('no player view carries role strength, ratings, totals or the verdict', () => {
  const leaks: string[] = [];
  const checked = new Set<string>();
  for (const s of ALL)
    for (const v of viewers(s.g)) {
      if (v.actor.host) continue;
      checked.add(`${s.script} ${s.g.phase}`);
      for (const path of strengthLeaks(render(s.g, v.actor)))
        leaks.push(`${s.name}: ${v.label} sees ${path}`);
    }
  assert.equal(leaks.length, 0, report(leaks));
  // Every script has ratings, so every version's lobby (where the
  // Storyteller sees them) and a game in play are checked.
  for (const script of [
    'horrors',
    'horrorsPlus',
    'holyMoonStars',
    'celestialsPlus',
  ])
    for (const phase of ['lobby', 'night', 'voting'])
      assert.ok(checked.has(`${script} ${phase}`), `${script} ${phase}`);
});

void test('the strength check flags a subcategory rating or total in a view', () => {
  // Guards against a check that silently finds nothing.
  const r = teamStrength({
    roles: ['detective', 'wraith'],
    curses: ['drunk'],
    script: 'horrors',
    players: 9,
  })!;
  const wraith = roleRating('wraith')!;
  assert.deepEqual(strengthLeaks({ players: [{ ratings: wraith.ratings }] }), [
    'players.0.ratings',
    'players.0.ratings.killing',
    'players.0.ratings.disruption',
    'players.0.ratings.deception',
  ]);
  // Totals spread under another name still carry their subcategory keys.
  const spread = strengthLeaks({ balance: r.subtotals });
  assert.ok(spread.includes('balance.good.0.key'), spread.join(' '));
  assert.ok(spread.includes('balance.evil.0.key'), spread.join(' '));
  assert.ok(
    strengthLeaks({ x: { subtotals: r.subtotals } }).includes('x.subtotals'),
  );
  assert.deepEqual(
    strengthLeaks({ seat: { killing: 3 } }),
    ['seat.killing'],
    'a bare Evil rating key',
  );
  assert.deepEqual(strengthLeaks({ seat: { knowledge: 2 } }), [
    'seat.knowledge',
  ]);
  assert.deepEqual(strengthLeaks({ subcategoryRatings: [] }), [
    'subcategoryRatings',
  ]);
  // A Divine Celestials role's ratings and totals are caught the same way.
  const reaper = strengthLeaks({ seat: roleRating('grimreaper')!.ratings });
  assert.ok(reaper.includes('seat.killing'), reaper.join(' '));
  const dc = teamStrength({
    roles: ['halo', 'grimreaper'],
    curses: [],
    script: 'celestialsPlus',
    players: 9,
  })!;
  assert.ok(strengthLeaks({ dc }).includes('dc.subtotals'));
});

// The Storyteller's role set (a preset's roles and curses, not yet
// on seats) is hidden. Choosing or editing it changes no other viewer's view.
void test('the role set reaches only the Storyteller', () => {
  for (const script of ['horrors', 'horrorsPlus'] as const) {
    const g = buildFixture('lobby', NOW, { script, seats: 9 });
    const chosen = structuredClone(g);
    execute(
      chosen,
      HOST,
      {
        action: 'choosePreset',
        preset: `${script}-9-${script === 'horrors' ? 'fear-and-fire' : 'haunted'}`,
      },
      NOW,
    );
    assert.ok(chosen.roleSet);
    // The log and undo history are the Storyteller's; strip them so only the
    // role set differs.
    const same = structuredClone(g);
    chosen.log = same.log;
    chosen.history = same.history;
    chosen.decisions = same.decisions;
    for (const v of viewers(chosen)) {
      const before = JSON.stringify(view(same, v.actor, 1, NOW));
      const after = JSON.stringify(view(chosen, v.actor, 1, NOW));
      if (v.actor.host) assert.notEqual(before, after, v.label);
      else assert.equal(after, before, `${script}: ${v.label}`);
    }
  }
});

// Placing the role set's roles and curses on seats in the lobby is the
// Storyteller's alone: until the first night starts no player's view (their
// own seat's included) changes when a role or curse lands on a seat.
void test('roles and curses placed in the lobby reach no player before the first night', () => {
  for (const script of ['horrors', 'horrorsPlus'] as const) {
    const g = buildFixture('lobby', NOW, { script, seats: 9 });
    execute(
      g,
      HOST,
      {
        action: 'choosePreset',
        preset: `${script}-9-${script === 'horrors' ? 'fear-and-fire' : 'haunted'}`,
      },
      NOW,
    );
    const placed = structuredClone(g);
    for (const c of placeCommands(placed.players, placed.roleSet!.roles))
      execute(placed, HOST, c, NOW);
    const villager = placed.players.find(
      (p) => role(p.role)?.team === 'townsfolk',
    )!;
    execute(
      placed,
      HOST,
      {
        action: 'saveSetup',
        ['curse_' + placed.roleSet!.curses[0]]: villager.id,
        fracturedRole: '',
      },
      NOW,
    );
    assert.ok(placed.players.every((p) => p.role));
    assert.ok(villager.curse);
    placed.log = g.log;
    placed.history = g.history;
    placed.decisions = g.decisions;
    for (const v of viewers(placed)) {
      const before = JSON.stringify(view(g, v.actor, 1, NOW));
      const after = JSON.stringify(view(placed, v.actor, 1, NOW));
      if (v.actor.host) assert.notEqual(before, after, v.label);
      else assert.equal(after, before, `${script}: ${v.label}`);
    }
  }
});

// The Setup step's decisions (Horror masks, targets, wards, the Sinful
// Villager and a second role) are the Storyteller's: saving them in the lobby
// changes no player's view, the target or ward's holder included.
void test('setup decisions saved in the lobby reach no player', () => {
  const g = buildFixture('deal-roles', NOW);
  const picked = structuredClone(g);
  const list = setupDecisions(view(picked, HOST, 1, NOW));
  assert.ok(list.some((d) => d.kind === 'masks'));
  assert.ok(list.some((d) => d.kind === 'charge'));
  for (const d of list) {
    const open = d.options.filter((o) => !o.disabled).map((o) => o.value);
    execute(
      picked,
      HOST,
      d.kind === 'masks'
        ? {
            action: 'saveSetup',
            bluff1: open[0],
            bluff2: open[1],
            bluff3: open[2],
          }
        : { action: 'saveSetup', [d.key]: open[0] },
      NOW,
    );
  }
  assert.equal(picked.bluffs.length, 3);
  assert.ok(picked.players.some((p) => p.charge));
  picked.log = g.log;
  picked.history = g.history;
  picked.decisions = g.decisions;
  for (const v of viewers(picked)) {
    const before = JSON.stringify(view(g, v.actor, 1, NOW));
    const after = JSON.stringify(view(picked, v.actor, 1, NOW));
    if (v.actor.host) assert.notEqual(before, after, v.label);
    else assert.equal(after, before, v.label);
  }
});

// Votes are public, so a live vote shows every player the same votes the
// Storyteller sees and nothing more: no invalid votes and no trace of the
// Succubus's swap, which only the tally applies. The votes to execute follow
// from the alive count every player already sees, so they reveal no death.
void test('a live vote shows each player only the public votes and a threshold the public alive count gives', () => {
  const voting = ALL.filter(({ g }) => g.phase === 'voting' && g.active);
  assert.ok(voting.length);
  for (const s of voting) {
    const host = view(s.g, HOST, 1, NOW).active!;
    for (const v of viewers(s.g)) {
      if (v.actor.host) continue;
      const seen = view(s.g, v.actor, 1, NOW);
      const active = seen.active!;
      const where = `${s.name}: ${v.label}`;
      assert.deepEqual(active.votes, host.votes, where);
      assert.deepEqual(active.eligible, host.eligible, where);
      assert.equal(active.threshold, host.threshold, where);
      assert.equal(
        active.threshold,
        Math.ceil(seen.players.filter((p) => p.alive).length / 2),
        where,
      );
      assert.equal(Object.hasOwn(active, 'invalid'), false, where);
    }
  }
  // The Succubus's visit today changes no player's view of the vote.
  const hof = voting.filter(({ g }) => g.hms);
  assert.ok(hof.length);
  for (const s of hof) {
    // A voter who has voted takes the vote of one who has not.
    const votes = s.g.active!.votes;
    const voted = s.g.players.find((p) => Object.hasOwn(votes, p.id));
    const waiting = s.g.players.find(
      (p) =>
        p.alive && p.id !== s.g.active!.target && !Object.hasOwn(votes, p.id),
    );
    assert.ok(voted && waiting, s.name);
    const swapped = structuredClone(s.g);
    swapped.hms!.succubus = {
      player: waiting.id,
      target: voted.id,
      day: swapped.day,
    };
    for (const v of viewers(s.g)) {
      if (v.actor.host) continue;
      assert.equal(
        JSON.stringify(view(swapped, v.actor, 1, NOW)),
        JSON.stringify(view(s.g, v.actor, 1, NOW)),
        `${s.name}: ${v.label}`,
      );
    }
  }
});

// An automatic game's mark pins a policy and a round and, while the server
// has stopped, a pause. None of it belongs to a seat, and the server's own
// state is not part of the game at all, so no view can hold it.
void test('no view holds the automatic mark, its pause or anything the server decided', () => {
  const running = ALL.filter(({ g }) => g.phase === 'night' && g.hms);
  assert.ok(running.length);
  for (const s of running) {
    for (const reason of ['integrity', 'choice'] as const) {
      const marked = structuredClone(s.g);
      marked.director = {
        policy: 'policy-sentinel',
        round: 'round-sentinel',
        pause: {
          id: 'pause-sentinel',
          reason,
          code: 'code-sentinel',
          at: NOW,
          ...(reason === 'choice' && {
            windows: {
              'task-sentinel': {
                id: 'window-sentinel',
                deadline: 987654321987,
              },
            },
            lapsed: true,
          }),
        },
      };
      for (const v of viewers(s.g)) {
        const text = JSON.stringify(view(marked, v.actor, 1, NOW));
        for (const word of [
          'policy-sentinel',
          'round-sentinel',
          'pause-sentinel',
          'code-sentinel',
          'task-sentinel',
          'window-sentinel',
          '987654321987',
        ])
          assert.ok(!text.includes(word), `${s.name}: ${v.label}: ${word}`);
      }
    }
  }
});

// ---- A table the server runs ------------------------------------------------
//
// Its organizer plays in it. Organizing shows them nothing: their view is
// the one their seat would have under any other organizer, with only the
// organizer's own flags and controls on top. The account their rights
// belong to is in no view, and a Storyteller's credential sees no more
// than somebody with no seat.

const ORGANIZER_CONTROLS = [
  'automaticRite',
  'startAutomatic',
  'directorRetry',
  'cancelRound',
  'returnLobby',
];
/** A view with the organizer's own flags and controls taken off. */
function withoutOrganizing(g: Game, a: Actor) {
  const v = render(g, a) as {
    controls: { action: string }[];
    automatic: { exit?: boolean; retry?: boolean } | null;
    storyteller: { organizer?: boolean; organizerName?: string } | null;
  };
  v.controls = v.controls.filter((c) => !ORGANIZER_CONTROLS.includes(c.action));
  if (v.automatic) {
    delete v.automatic.exit;
    delete v.automatic.retry;
  }
  if (v.storyteller) {
    delete v.storyteller.organizer;
    delete v.storyteller.organizerName;
  }
  return v;
}
/** The scenario at a table the server runs, organized by `organizer`. */
function organizedBy(source: Game, organizer: string, pause?: 'choice') {
  const g = structuredClone(source);
  // The fixtures are Sandbox tables. A table the server runs never is.
  delete g.sandbox;
  g.automatic = { organizer, account: 'account-sentinel' };
  if (g.phase !== 'lobby' && g.phase !== 'ended')
    g.director = {
      policy: 'policy-sentinel',
      round: 'round-sentinel',
      ...(pause && {
        pause: {
          id: 'pause-sentinel',
          reason: pause,
          code: 'choice-missing',
          at: NOW,
          lapsed: true,
        },
      }),
    };
  return g;
}

void test('the organizer of a table the server runs sees their own seat’s view and nothing more, in every phase', () => {
  const tables = ALL.filter(({ g }) => g.script !== 'holyMoonStars');
  assert.deepEqual([...new Set(tables.map(({ g }) => g.phase))].sort(), [
    'dayReview',
    'defense',
    'discovery',
    'discussion',
    'ended',
    'lobby',
    'night',
    'nomination',
    'voting',
  ]);
  for (const s of tables) {
    const [first, second, third] = planted(s.g).players;
    for (const pause of [undefined, 'choice'] as const) {
      // The same seat under itself and under another organizer.
      const theirs = organizedBy(planted(s.g), first.id, pause);
      const others = organizedBy(planted(s.g), second.id, pause);
      const seat: Actor = { id: first.id, host: false };
      assert.deepEqual(
        withoutOrganizing(theirs, seat),
        withoutOrganizing(others, seat),
        `${s.name}: organizing changed the organizer’s view`,
      );
      // Who organizes changes no other seat's view either, beyond the name.
      const bystander: Actor = { id: third.id, host: false };
      assert.deepEqual(
        withoutOrganizing(theirs, bystander),
        withoutOrganizing(others, bystander),
        `${s.name}: who organizes changed another seat’s view`,
      );
      for (const g of [theirs, others])
        for (const v of viewers(g)) {
          const text = JSON.stringify(view(g, v.actor, 1, NOW));
          assert.ok(
            !text.includes('account-sentinel'),
            `${s.name}: ${v.label} sees the organizer’s account`,
          );
        }
      // Only the organizer holds an organizer's control or flag.
      for (const p of theirs.players) {
        const v = view(theirs, { id: p.id, host: false }, 1, NOW);
        const organizing = p.id === first.id && !first.departed;
        assert.equal(v.storyteller?.organizer, organizing, s.name);
        if (!organizing) {
          assert.ok(
            !v.controls.some((c) => ORGANIZER_CONTROLS.includes(c.action)),
            `${s.name}: seat ${p.seat} holds an organizer’s control`,
          );
          assert.ok(!v.automatic?.exit && !v.automatic?.retry, s.name);
        }
        // The stop's id reaches the organizer alone, and only inside the
        // control that cancels the round.
        const rest = {
          ...v,
          controls: v.controls.filter((c) => c.action !== 'cancelRound'),
        };
        assert.ok(
          !JSON.stringify(organizing ? rest : v).includes('pause-sentinel'),
          `${s.name}: seat ${p.seat} reads the stop’s id`,
        );
      }
    }
  }
});

void test('a Storyteller’s credential at a table the server runs sees what somebody with no seat would', () => {
  const tables = ALL.filter(({ g }) => g.script !== 'holyMoonStars');
  for (const s of tables) {
    const g = organizedBy(planted(s.g), s.g.players[0].id);
    const host = render(g, HOST) as Record<string, unknown>;
    const nobody = render(g, { id: '', host: false }) as Record<
      string,
      unknown
    >;
    assert.deepEqual(host, nobody, s.name);
    assert.equal(host.host, false, s.name);
    // Before the recap, that is no role, choice, note or private message.
    if (g.phase !== 'ended') {
      const text = JSON.stringify(host);
      assert.ok(![...text.matchAll(TOKEN)].length, `${s.name}: a secret`);
      const seats = host.players as { role?: string }[];
      assert.ok(
        seats.every((p) => !p.role),
        `${s.name}: a role`,
      );
    }
  }
});

// ---- Self-secret curses ----------------------------------------------------
//
// Some players must not learn their own secrets: a Drunk or Sinful Villager
// never learns the curse, an Amnesiac never learns their role, a Fractured
// player never learns which of their two roles is dealt, and a Lost Soul
// (retired) never learns whose ability they use. Their own view must not
// change when that secret does, nor when the Horror's masks, the Detective's
// Sinful Villager or a Body Double's cover changes.

type SelfSecret = 'amnesiac' | 'fractured' | 'drunk' | 'sinful' | 'lostsoul';
const SELF_SECRETS: SelfSecret[] = [
  'amnesiac',
  'fractured',
  'drunk',
  'sinful',
  'lostsoul',
];

/** Villager roles of the script that nobody holds or is shown. */
function spareVillagers(g: Game) {
  const used = new Set(
    g.players.flatMap((p) => [p.role, p.shown, p.fractured, p.acts]),
  );
  return scriptRoles(g.script)
    .filter((r) => r.team === 'townsfolk' && !used.has(r.id))
    .map((r) => r.id);
}

/** The game with one living Villager carrying the self-secret. */
function withSelfSecret(source: Game, kind: SelfSecret) {
  const g = structuredClone(source);
  const p = g.players.find(
    (q) => q.alive && !q.departed && role(q.role)?.team === 'townsfolk',
  );
  const [a, b] = spareVillagers(g);
  if (!p || !a || !b) return null;
  for (const q of g.players) if (q.id !== p.id) delete q.curse;
  delete p.curse;
  delete p.fractured;
  delete p.fracturedTonight;
  if (kind === 'lostsoul') {
    p.shown = p.role;
    p.role = 'lostsoul';
    p.acts = a;
  } else {
    p.curse = kind;
    if (kind === 'fractured') p.fractured = a;
  }
  return { g, p };
}

/** Changes to a self-secret seat's game that its own view must not show. */
function selfPerturbations(g: Game, id: string, kind: SelfSecret) {
  const out: [string, Game][] = [];
  const edit = (
    what: string,
    change: (h: Game, p: Game['players'][0]) => void,
  ) => {
    const h = structuredClone(g);
    change(
      h,
      h.players.find((q) => q.id === id)!,
    );
    out.push([what, h]);
  };
  const [spare] = spareVillagers(g);
  const other = g.players.find((q) => q.id !== id)!;
  if (kind === 'drunk' || kind === 'sinful')
    edit('curse', (_h, p) => delete p.curse);
  if (kind === 'amnesiac' && spare)
    edit('true role', (_h, p) => {
      p.role = spare;
      if (p.shown) p.shown = spare;
    });
  if (kind === 'fractured')
    edit('dealt role', (_h, p) => {
      [p.role, p.fractured] = [p.fractured!, p.role];
      if (p.shown) p.shown = p.role;
    });
  if (kind === 'lostsoul' && spare)
    edit('acted role', (_h, p) => (p.acts = spare));
  edit('Horror masks', (h) => {
    h.bluffs = [...h.bluffs].reverse();
    if (spare) h.bluffs[0] = spare;
  });
  edit('Sinful Villager', (h) => {
    h.redHerring = h.redHerring === id ? other.id : id;
  });
  if (g.hms)
    edit('Body Double cover', (h) => {
      h.hms!.bodyDouble = { player: other.id, target: id };
    });
  return out;
}

/** Night prompts follow the role's own rules; compare days and quiet nights. */
const quiet = (v: ReturnType<typeof view>) =>
  v.phase !== 'night' || !v.nightChoice;

void test('a self-secret seat’s own view never shows its curse, true role, masks or redirects', () => {
  const leaks: string[] = [];
  const seen = new Set<SelfSecret>();
  for (const s of ALL) {
    if (s.g.phase === 'lobby' || s.g.phase === 'ended') continue;
    for (const kind of SELF_SECRETS) {
      if (kind === 'lostsoul' && s.script.startsWith('horrors')) continue; // The Lost Soul was only ever a Divine Celestials role.
      const made = withSelfSecret(s.g, kind);
      if (!made) continue;
      const me: Actor = { id: made.p.id, host: false };
      const before = view(made.g, me, 1, NOW);
      for (const [what, changed] of selfPerturbations(
        made.g,
        made.p.id,
        kind,
      )) {
        const after = view(changed, me, 1, NOW);
        if (!quiet(before) || !quiet(after)) continue;
        seen.add(kind);
        const paths: string[][] = [];
        diff(
          JSON.parse(JSON.stringify(before)),
          JSON.parse(JSON.stringify(after)),
          [],
          paths,
        );
        for (const path of paths)
          leaks.push(
            `${s.name}: ${kind} seat learns its ${what} at ${path.join('.')}`,
          );
      }
    }
  }
  assert.deepEqual([...seen].sort(), [...SELF_SECRETS].sort());
  assert.equal(leaks.length, 0, report(leaks));
});

void test('the self-secret check sees a shown curse change the view', () => {
  // Guards against a check that silently finds nothing: a Vengeful curse is
  // told to its holder, so removing it changes their view.
  const s = ALL.find((x) => x.name.startsWith('discovery/horrors/'))!;
  const p = s.g.players.find((q) => q.curse === 'vengeful')!;
  const lifted = structuredClone(s.g);
  delete lifted.players.find((q) => q.id === p.id)!.curse;
  const me: Actor = { id: p.id, host: false };
  assert.notEqual(
    JSON.stringify(view(lifted, me, 1, NOW)),
    JSON.stringify(view(s.g, me, 1, NOW)),
  );
});

void test('a self-secret seat’s night choice key never names a role', () => {
  const roles = new Set(scriptRoles('celestialsPlus').map((r) => r.id));
  for (const r of scriptRoles('horrorsPlus')) roles.add(r.id);
  let checked = 0;
  for (const s of ALL) {
    if (s.g.phase !== 'night') continue;
    for (const t of s.g.nightChoiceTasks ?? [])
      for (const kind of ['amnesiac', 'fractured', 'lostsoul'] as const) {
        const g = structuredClone(s.g);
        const p = g.players.find((q) => q.id === t.player)!;
        if (kind === 'lostsoul') {
          p.shown = p.role;
          p.role = 'lostsoul';
        } else p.curse = kind;
        const prompt = view(g, { id: p.id, host: false }, 1, NOW).nightChoice;
        if (!prompt) continue;
        checked++;
        assert.equal(prompt.task, 'choice', `${s.name}: ${kind} ${t.key}`);
        // Nor does the kind of ability behind its mark.
        assert.equal(prompt.kind, null, `${s.name}: ${kind} ${t.key}`);
        assert.ok(
          !prompt.task.split(':').some((part) => roles.has(part)),
          `${s.name}: ${kind} ${t.key}`,
        );
      }
  }
  assert.ok(checked > 0);
});

void test('blocked senders’ chat leaves the feed and every earlier recap', () => {
  const s = ALL.find((x) => x.name.startsWith('ended-traveler/'))!;
  const g = structuredClone(s.g);
  const [blocked, other] = g.players;
  const chat = (id: string, from: string) => ({
    id,
    from,
    to: 'all',
    text: id,
    at: NOW,
    kind: 'chat' as const,
  });
  const recap = recapOf(g, NOW);
  recap.messages = [
    chat('old-blocked', blocked.id),
    chat('old-other', other.id),
    { ...chat('old-system', blocked.id), from: 'host', kind: 'info' },
  ];
  g.recaps = [recap];
  g.messages.push(chat('live-blocked', blocked.id));
  const visible = withoutHiddenChat(g, [blocked.id]);
  const ids = (list: { id: string }[] = []) => list.map((m) => m.id);
  assert.deepEqual(ids(visible.recaps![0].messages), [
    'old-other',
    'old-system',
  ]);
  assert.ok(!ids(visible.messages).includes('live-blocked'));
  // The full player view carries the filtered recaps.
  const seen = JSON.stringify(
    view(visible, { id: other.id, host: false }, 1, NOW),
  );
  assert.ok(!seen.includes('old-blocked') && !seen.includes('live-blocked'));
  assert.ok(seen.includes('old-other') && seen.includes('old-system'));
  // Nothing blocked: the game passes through unchanged.
  assert.equal(withoutHiddenChat(g, []), g);
});

void test('a night choice’s answer reaches only its own player’s Tonight card', () => {
  let checked = 0;
  for (const s of ALL) {
    if (s.g.phase !== 'night') continue;
    for (const t of s.g.nightChoiceTasks ?? [])
      for (const amnesiac of [false, true]) {
        const g = structuredClone(s.g);
        const p = g.players.find((q) => q.id === t.player)!;
        if (amnesiac) p.curse = 'amnesiac';
        const key = choiceAnswerKey(g, p, t.key);
        g.messages.push({
          id: 'answer-sentinel',
          from: 'host',
          to: p.id,
          text: token('message', p.id),
          at: NOW,
          kind: 'info',
          answers: key,
        });
        // The key names the role only where the player's own card does.
        if (amnesiac) assert.ok(key.endsWith(':choice'), `${s.name} ${t.key}`);
        for (const q of g.players) {
          const seen = JSON.stringify(
            view(g, { id: q.id, host: false }, 1, NOW),
          );
          assert.equal(
            seen.includes('answer-sentinel'),
            q.id === p.id,
            `${s.name}: ${q.name} and ${t.key}`,
          );
        }
        checked++;
      }
  }
  assert.ok(checked > 0);
});

void test('a Vigilante’s announced kill carries only what its public declaration and death say, the same for every seat', () => {
  for (const amnesiac of [false, true]) {
    const g = buildFixture('discussion', NOW, { script: 'horrorsPlus' });
    const [vigilante, target] = g.players.filter(
      (p) => p.alive && role(p.role)?.team === 'townsfolk',
    );
    vigilante.role = vigilante.shown = 'vigilante';
    delete vigilante.curse;
    delete target.curse;
    if (amnesiac) vigilante.curse = 'amnesiac';
    execute(
      g,
      { id: vigilante.id, host: false },
      { action: 'vigilanteDeclare', target: target.id, confirm: true },
      NOW + 1,
    );
    // Before the ruling nobody's view announces it.
    for (const p of g.players)
      assert.equal(
        view(g, { id: p.id, host: false }, 1, NOW).declaredDeath,
        null,
      );
    execute(g, HOST, { action: 'ruleClaim' }, NOW + 2);
    const seen = g.players.map(
      (p) => view(g, { id: p.id, host: false }, 1, NOW).declaredDeath,
    );
    assert.ok(seen[0]);
    for (const s of seen) assert.deepEqual(s, seen[0]);
    assert.deepEqual(Object.keys(seen[0]!).sort(), [
      'by',
      'id',
      'player',
      'role',
      'target',
    ]);
    // The declaration named the acting player and the role, whoever made it.
    assert.equal(seen[0]!.role, 'Vigilante');
    assert.ok(
      g.messages.some(
        (m) =>
          m.to === 'all' &&
          m.text ===
            `${vigilante.name} declares: I am the Vigilante, and I kill ${target.name}.`,
      ),
    );
  }
});

void test('why a Vengeful declaration killed nobody reaches the Storyteller alone, during the game and after it', () => {
  for (const script of ['horrorsPlus', 'celestialsPlus'] as const) {
    const g = buildFixture('discussion', NOW, { script });
    const [vengeful] = g.players.filter(
      (p) => p.alive && role(p.role)?.team === 'townsfolk',
    );
    const target = g.players.find(
      (p) => p.alive && role(p.role)?.team === 'demon',
    )!;
    vengeful.curse = 'vengeful';
    Object.assign(vengeful, { alive: false, publicAlive: false });
    (g.hms!.hag ??= {})[vengeful.id] = true;
    execute(
      g,
      { id: vengeful.id, host: false },
      { action: 'hagDeclare', target: target.id },
      NOW + 1,
    );
    const death = g.hms!.deathQueue[0];
    execute(g, HOST, { action: 'resolveDeath', death: death.id }, NOW + 2);
    assert.ok(target.alive);
    const why = `${target.name} survives (Vengeful; they are Evil).`;
    assert.match(
      JSON.stringify(view(g, HOST, 1, NOW + 3).log),
      /they are Evil/,
    );
    assert.ok(g.log.some((l) => !l.public && l.text === why));
    const seats = [...g.players.map((p) => p.id), ''];
    const leaks = () =>
      seats.filter((id) =>
        /they are Evil|survives \(/.test(
          JSON.stringify(view(g, { id, host: false }, 1, NOW + 3)),
        ),
      );
    assert.deepEqual(leaks(), []);
    execute(
      g,
      HOST,
      { action: 'end', winner: 'evil', override: true },
      NOW + 4,
    );
    assert.equal(g.phase, 'ended');
    assert.deepEqual(leaks(), [], 'in the recap');
  }
});

// A Jester ends the game for everybody, so that one is in play, and that a
// nominee is one, must not show anywhere before the end: not in the page, the
// controls or the Elo a game puts at stake.
void test('until the game ends every other player’s view, Elo figures included, is the same with a Jester as with another Traveler', () => {
  let compared = 0;
  for (const s of ALL) {
    const at = s.g.players.findIndex((p) => role(p.role)?.team === 'traveler');
    if (at < 0 || s.g.phase === 'ended' || s.g.phase === 'lobby') continue;
    const seat = s.g.players[at];
    const as = (id: string) => {
      const g = structuredClone(s.g);
      const p = g.players[at];
      p.role = p.shown = id;
      g.progression = {
        ranked: true,
        hostAccount: 'teller',
        seats: g.players.map((q) => ({
          player: q.id,
          account: `account-${q.id}`,
          team: q.id === p.id ? ('neutral' as const) : ('good' as const),
          rated: true,
          rating: 1000,
          rankedGames: 30,
          opponentRating: 1000,
          teamRating: 1000,
          win: 125,
          loss: -125,
        })),
      };
      // The nominee whose vote is open or whose execution is next.
      if (g.active) g.active.target = p.id;
      if (g.phase === 'dayReview') g.execution = p.id;
      return g;
    };
    const [jester, other] = [as('jester'), as('juror')];
    for (const p of s.g.players) {
      if (p.id === seat.id) continue;
      const actor: Actor = { id: p.id, host: false };
      const [mine, theirs] = [render(jester, actor), render(other, actor)];
      const differs: string[][] = [];
      diff(mine, theirs, [], differs);
      // A role that looks through every role reads this one by its ability.
      const hints = differs.filter(([field]) => field !== 'glimpse');
      assert.deepEqual(hints, [], `${s.name}: seat ${p.seat}`);
      assert.deepEqual(view(jester, actor, 1, NOW).ratingPreview, {
        rating: 1000,
        win: 125,
        loss: -125,
      });
      compared++;
    }
    // Their own page keeps the ordinary figure: the doubled one is theirs to
    // turn over with the card.
    assert.equal(
      view(jester, { id: seat.id, host: false }, 1, NOW).ratingPreview!.win,
      125,
    );
  }
  assert.ok(compared > 50);
});
