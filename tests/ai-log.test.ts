// The record of an AI game: the Markdown and the JSON tell the same game, no
// action is missing or told twice, and the longest log is kept in full.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PART_IDS, type Enjoyment } from '../lib/ai-games/enjoyment.ts';
import { entriesOf, leaning } from '../lib/ai-games/entries.ts';
import type {
  MatchEvent,
  TellerChoice,
  Weighed,
} from '../lib/ai-games/events.ts';
import { filesOf, seatRows } from '../lib/ai-games/library.ts';
import { logOf, type GameLog } from '../lib/ai-games/log.ts';
import { markdownOf } from '../lib/ai-games/markdown.ts';
import { startMatch, step } from '../lib/ai-games/match.ts';
import { openGame, openRun, saveGame } from '../lib/ai-games/record.ts';
import type { GameSettings } from '../lib/ai-games/settings.ts';
import { ENGINE, type Engine, type Match } from '../lib/ai-games/state.ts';
import { seatsCsv } from '../lib/ai-games/download.ts';
import { unpack } from '../lib/ai-games/zip.ts';
import { TELL_TEXT } from '../lib/game/cpu/tells.ts';
import { STYLE_PARTS } from '../lib/game/storyteller/styles.ts';
import { aiSettings, only, play } from './ai-table.ts';
import { migratedD1 } from './sqlite-d1.ts';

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
function logged(settings: GameSettings, engine?: Engine): [GameLog, Match] {
  const { match, events } = engine ? through(settings, engine) : play(settings);
  return [logOf(match, events, played), match];
}
function through(settings: GameSettings, engine: Engine) {
  const match = startMatch(settings);
  const events: MatchEvent[] = [];
  while (!match.ending) events.push(...step(match, engine));
  return { match, events };
}
const two = (n: number) => n.toFixed(2);

/** What a choice must say of itself wherever it is written. */
function pieces(e: MatchEvent): string[] {
  if (!('choice' in e) || !e.choice) return [];
  if (e.type === 'tell' || e.type === 'death') {
    const c = e.choice as TellerChoice;
    return [
      c.why,
      ...c.options.flatMap((o) => [
        o.label,
        ...(o.score === undefined ? [] : [two(o.score)]),
        ...(o.parts ? STYLE_PARTS.map((p) => two(o.parts![p])) : []),
      ]),
    ];
  }
  const c = e.choice as Weighed;
  return [
    c.why,
    ...(c.score === null ? [] : [two(c.score)]),
    ...(c.random ? ['random'] : []),
    ...(c.hunch ? ['hunch', 'Hunch: '] : []),
    ...c.considered.flatMap((x) => [x.label.replace(/[.]$/, ''), two(x.score)]),
  ];
}

void test('the Markdown holds every event, choice and score of the JSON', () => {
  for (const [script, players] of [
    ['horrors', 8],
    ['horrorsPlus', 13],
  ] as const) {
    const [log] = logged(aiSettings(script, players, 'same'));
    // What is read back is what was written.
    const json = JSON.parse(JSON.stringify(log)) as GameLog;
    const markdown = markdownOf(json);
    const entries = entriesOf(json.seats, json.events);
    // Each event is told once: by itself, or with the count of its vote. The
    // clocks that open no part of the game anybody sees say nothing.
    const told = entries.flatMap((e) => [e.n, ...(e.with ?? [])]);
    const silent = json.events.filter((e) => !told.includes(e.n));
    assert.deepEqual(
      new Set(silent.map((e) => e.type)),
      new Set(silent.length ? ['phase'] : []),
    );
    assert.equal(new Set(told).size, told.length);
    // In the Markdown one entry follows the other, and each has all it is of.
    const body = markdown.slice(markdown.indexOf('Horror masks:'));
    const blocks = body.split(/\n(?=\*\*#\d|## )/).slice(1);
    assert.equal(blocks.length, entries.length + 1);
    const byNumber = new Map(json.events.map((e) => [e.n, e]));
    entries.forEach((entry, i) => {
      const block = blocks[i];
      assert.ok(block.includes(entry.did), block);
      // Each can be named by its number.
      assert.ok(entry.heading || block.startsWith(`**#${entry.n} · `), block);
      for (const n of [entry.n, ...(entry.with ?? [])])
        for (const piece of pieces(byNumber.get(n)!))
          assert.ok(
            block.includes(piece.replaceAll('|', '\\|')),
            `${piece}\nis not in\n${block}`,
          );
    });
    // And who is who, and how it came out.
    for (const s of json.seats) assert.ok(markdown.includes(`| ${s.name} |`));
    assert.match(markdown, /wins on (day|night) \d+/);
  }
});

void test('every action a player sends is in the log once, accepted or refused', () => {
  const settings = aiSettings('horrors', 10, 'counted', {
    cpu: { archetype: 'Breaker', skill: 'Expert' },
  });
  const sent = { accepted: 0, refused: 0 };
  const engine: Engine = {
    ...ENGINE,
    execute: (g, actor, command, now) => {
      if (actor.host) return ENGINE.execute(g, actor, command, now);
      try {
        const result = ENGINE.execute(g, actor, command, now);
        sent.accepted++;
        return result;
      } catch (e) {
        sent.refused++;
        throw e;
      }
    },
  };
  const [log] = logged(settings, engine);
  const attempts = only(log.events, 'attempt');
  const done =
    only(log.events, 'visit').length +
    only(log.events, 'nominate').filter((e) => e.target).length +
    only(log.events, 'vote').length +
    only(log.events, 'declare').filter((e) => e.target).length;
  assert.ok(sent.refused > 20);
  assert.equal(attempts.filter((e) => !e.accepted).length, sent.refused);
  assert.equal(done + attempts.filter((e) => e.accepted).length, sent.accepted);
});

void test('the log of the largest table is kept in D1 and opens in full', async () => {
  const [log] = logged(aiSettings('horrorsPlus', 20, 'r1'));
  const { db, sqlite } = migratedD1();
  const { seed: _, ...settings } = log.game.settings;
  await openRun(db, 'run', { ...settings, games: 1, speed: 8 }, 1).run();
  const id = await openGame(
    db,
    {
      run: 'run',
      place: 1,
      seed: log.game.seed,
      script: 'horrorsPlus',
      players: 20,
      style: 'balanced',
      speed: 8,
      app: 'a',
      policy: 'p',
      bots: 3,
    },
    1,
  );
  const mine = { ...log, game: { ...log.game, id } };
  await saveGame(db, mine, 2);
  // Tried again, as after a failure, it is the same game and no second one.
  await saveGame(db, mine, 3);
  const files = await filesOf(db, [id]);
  assert.deepEqual([...files.keys()].toSorted(), [`${id}.json`, `${id}.md`]);
  const markdown = await unpack(files.get(`${id}.md`)!.data);
  assert.equal(markdown, markdownOf(mine));
  assert.deepEqual(
    JSON.parse(await unpack(files.get(`${id}.json`)!.data)),
    JSON.parse(JSON.stringify(mine)),
  );
  assert.ok(mine.events.length > 1000);
  // D1 takes 2 MB in one value; nothing comes near it.
  const [{ most }] = sqlite
    .prepare('SELECT MAX(LENGTH(data)) AS most FROM ai_game_logs')
    .all() as { most: number }[];
  assert.ok(most <= 900_000);
});

void test('what a table keeps of its AI Storyteller has no options and no scores', () => {
  // The same turns run real tables. An AI game reads their workings as they
  // happen; the game and the AI Storyteller's own memory keep none of it.
  const [log, match] = logged(aiSettings('horrors', 8, 'kept'));
  assert.ok(only(log.events, 'tell').some((e) => e.choice?.options.length));
  const keys = new Set<string>();
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    for (const [key, child] of Object.entries(v)) {
      // How a message is laid out: its parts are words, not parts of a score.
      if (key === 'card') continue;
      if (!Array.isArray(v)) keys.add(key);
      walk(child);
    }
  };
  walk(match.game);
  walk(match.director ?? {});
  for (const key of ['options', 'parts', 'penalty', 'considered', 'score'])
    assert.ok(!keys.has(key), key);
});

void test('the log says what enjoyment is made of, for each player and the table, and none is given for a stopped game', () => {
  const [log, match] = logged(aiSettings('horrors', 7, 'fun'));
  const { enjoyment, seats } = log.result;
  const markdown = markdownOf(log);
  assert.match(
    markdown,
    /Enjoyment \d+\.\d of 10, an estimate: 70% the average/,
  );
  const rows: [string, Enjoyment][] = [
    ...seats.map((s, i): [string, Enjoyment] => [
      log.seats[i].name,
      s.enjoyment!,
    ]),
    ['The table', enjoyment!],
  ];
  for (const [name, e] of rows) {
    const cells = [e.score, ...PART_IDS.map((p) => e.parts[p])];
    for (const n of cells) assert.ok(n >= 0 && n <= 10);
    const row = `| ${name} | ${cells.map((n) => n.toFixed(1)).join(' | ')} |`;
    assert.ok(markdown.includes(row), row);
  }
  assert.match(markdown, /AI Storyteller policy-1, bots 3/);
  const stopped = logOf(
    { ...match, ending: undefined },
    log.events.slice(0, 40),
    {
      ...played,
      stopped: true,
    },
  );
  assert.equal(stopped.result.state, 'stopped');
  assert.equal(stopped.result.enjoyment, null);
  assert.ok(stopped.result.seats.every((s) => s.won === null && !s.enjoyment));
  assert.ok(!markdownOf(stopped).includes('Enjoyment'));
});

void test('a game the Jester wins says so, and nobody else in it has won', () => {
  // Players decide by the seed, so look for one that executes the Jester.
  let found: GameLog | undefined;
  for (let i = 0; i < 80 && !found; i++) {
    const [log] = logged(aiSettings('horrors', 8, `jester-${i}`));
    if (log.result.winner === 'jester') found = log;
  }
  const { result, seats, events } = found!;
  const jester = seats.find((s) => s.role === 'jester')!;
  assert.deepEqual(result.neutral, [jester.id]);
  assert.equal(result.reason, 'the Jester was executed');
  assert.deepEqual(result.ruleChecks.failed, []);
  assert.deepEqual(
    result.seats.filter((s) => s.won).map((s) => s.id),
    [jester.id],
  );
  for (const part of Object.values(result.enjoyment!.parts))
    assert.ok(part >= 0 && part <= 10);
  assert.match(markdownOf(found!), /The Jester wins on day \d/);
  const end = entriesOf(seats, events).at(-1)!;
  assert.match(JSON.stringify(end), /The Jester wins\./);
  assert.ok(only(events, 'end').length === 1);
});

/** A game saved in an empty database, and its players as they come back. */
async function saved(log: GameLog) {
  const { db } = migratedD1();
  const { seed, ...settings } = log.game.settings;
  await openRun(db, 'run', { ...settings, games: 1, speed: 8 }, 1).run();
  const { script } = settings;
  const { players } = log.game;
  const head = { run: 'run', place: 1, seed, script, players, speed: 8 };
  const made = { style: 'balanced', app: 'a', policy: 'p', bots: 1 };
  const id = await openGame(db, { ...head, ...made }, 1);
  await saveGame(db, { ...log, game: { ...log.game, id } }, 2);
  return seatRows(db, id, id);
}

void test('a hunch says what kind it is, a tell is told as public and Evil’s plan as theirs alone', () => {
  const kinds = new Set<string>();
  let tells = 0;
  let changed = 0;
  for (let i = 0; i < 6; i++) {
    const [log] = logged(
      aiSettings('horrors', 9, `words-${i}`, { cpu: { hunches: 60 } }),
    );
    const entries = new Map(
      entriesOf(log.seats, log.events).map((e) => [e.n, e]),
    );
    const [plan] = only(log.events, 'pact');
    const words = entries.get(plan.n)!;
    assert.equal(
      `${words.who} ${words.did}`,
      'Evil agrees who will claim what.',
    );
    assert.match(words.said, /^\w+: the .+\. Known to Evil only\.$/);
    for (const { seat } of plan.plans)
      assert.equal(log.seats.find((s) => s.id === seat)!.side, 'evil');
    for (const e of only(log.events, 'say')) {
      const { said } = entries.get(e.n)!;
      const seen = `${e.to ? 'They' : 'Everybody'} can see that`;
      assert.equal(said.includes(seen), !!e.tell);
      if (e.tell) assert.ok(said.endsWith(`${TELL_TEXT[e.tell]}.`), said);
      if (e.tell) tells++;
    }
    const markdown = markdownOf(log);
    for (const e of log.events) {
      if (!('choice' in e) || !e.choice || !('hunch' in e.choice)) continue;
      const { hunch, why } = e.choice as Weighed;
      kinds.add(hunch!.kind);
      // A sentence of its own, with the kind in words beside the score.
      assert.match(why, /^Hunch: .+\.$/);
      assert.ok(markdown.includes(`- Why: ${why}`) || e.type === 'vote');
    }
    for (const text of Object.values(TELL_TEXT))
      if (new RegExp(`Why: .*${text}`).test(markdown)) changed++;
    assert.match(
      markdown,
      /A hunch \((near miss|gut feeling|first suspicion|following the table|slip of memory)\): scored/,
    );
    assert.match(markdown, /\| Skill \| Hunches \| End \|/);
    assert.doesNotMatch(markdown, /Randomness/);
  }
  assert.deepEqual([...kinds].toSorted(), [
    'first',
    'follow',
    'gut',
    'near',
    'slip',
  ]);
  assert.ok(tells > 10 && changed > 0, `${tells} tells, ${changed} named`);
});

void test('a log shows who talked to whom in private, and what was said there to whom', () => {
  const [log] = logged(aiSettings('horrors', 8, 'aside'));
  const entries = new Map(
    entriesOf(log.seats, log.events).map((e) => [e.n, e]),
  );
  const name = (id: string) => log.seats.find((s) => s.id === id)!.name;
  const markdown = markdownOf(log);
  let lines = 0;
  for (const e of log.events) {
    const told = entries.get(e.n)!;
    if (e.type === 'join')
      for (const id of e.with) assert.ok(told.did.includes(name(id)), told.did);
    if (e.type !== 'say' || !e.to || !e.claim) continue;
    lines++;
    assert.match(told.did, /^says to .+ in private:$/);
    for (const id of e.to) assert.ok(told.did.includes(name(id)), told.did);
    assert.ok(told.said.startsWith(e.text));
    assert.ok(markdown.includes(`${told.did}** ${e.text}`), told.did);
  }
  assert.ok(lines > 10);
  assert.match(markdown, /takes \w+ aside\./);
  assert.match(markdown, /end their private talk\./);
});

void test('a game from before hunches opens, reads and downloads with its Randomness', async () => {
  const [log] = logged(
    aiSettings('horrors', 7, 'older', {
      cpu: { hunches: undefined, randomness: 35 },
    }),
  );
  // As such a log was written: no field for hunches anywhere.
  const old = JSON.parse(JSON.stringify(log)) as GameLog;
  for (const s of old.seats) assert.ok(!('hunches' in s));
  for (const s of old.result.seats) delete s.hunches;
  for (const e of old.events)
    if (e.type === 'say' && e.claim?.kind === 'accuse') delete e.claim.ground;
  const markdown = markdownOf(old);
  assert.match(markdown, /\| Skill \| Randomness \| End \|/);
  assert.match(markdown, /\| 35% \|/);
  assert.doesNotMatch(markdown, /\| Hunches|A hunch \(|Why: Hunch:/);
  const rows = await saved(old);
  assert.ok(rows.every((r) => r.hunches === null && r.hunched === null));
  assert.equal(leaning(rows[0]), '35% random');
  const cells = (csv: string) => csv.split('\r\n').map((l) => l.split(','));
  const [head, first] = cells(seatsCsv(rows));
  assert.equal(first[head.indexOf('Randomness')], '35');
  assert.equal(first[head.indexOf('Hunches')], '');

  const [now] = logged(
    aiSettings('horrors', 7, 'newer', { cpu: { hunches: 40 } }),
  );
  const after = await saved(now);
  assert.equal(leaning(after[0]), '40% hunches');
  assert.ok(after.some((r) => r.hunched! > 0));
  const [names, player] = cells(seatsCsv(after));
  // The two figures are never in one column.
  assert.equal(player[names.indexOf('Randomness')], '');
  assert.equal(player[names.indexOf('Hunches')], '40');
});
