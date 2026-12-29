// AI games that were played for real and are kept in a database of their own,
// for the tests of what an admin does with the record.
import assert from 'node:assert/strict';
import { crc32, inflateRawSync } from 'node:zlib';
import type { MatchEvent } from '../lib/ai-games/events.ts';
import { logOf } from '../lib/ai-games/log.ts';
import { startMatch, step } from '../lib/ai-games/match.ts';
import { openGame, openRun, saveGame } from '../lib/ai-games/record.ts';
import { styleOf } from '../lib/game/storyteller/styles.ts';
import { aiSettings, type Asked } from './ai-table.ts';
import { migratedD1 } from './sqlite-d1.ts';

export type Store = ReturnType<typeof migratedD1>;
type Play = {
  script: 'horrors' | 'horrorsPlus';
  players: number;
  asked?: Asked;
  /** Moments to play before an admin stops it, or it gets stuck. */
  steps?: number;
  stuck?: boolean;
};
export const PLAYS: Play[] = [
  { script: 'horrors', players: 5 },
  { script: 'horrors', players: 6, asked: { storyteller: styleOf('stingy') } },
  { script: 'horrors', players: 7, asked: { storyteller: styleOf('neutral') } },
  { script: 'horrorsPlus', players: 8 },
  {
    script: 'horrorsPlus',
    players: 9,
    asked: { storyteller: styleOf('dramatic') },
  },
  { script: 'horrors', players: 5, asked: { cpu: { skill: 'Expert' } } },
  { script: 'horrors', players: 8, steps: 60 },
  { script: 'horrors', players: 6, steps: 50, stuck: true },
];
/** Plays them for real, in one run, and keeps them. */
export async function stored(plays: readonly Play[] = PLAYS): Promise<Store> {
  const store = migratedD1();
  const { db } = store;
  const { seed: _, ...settings } = aiSettings('horrors', 5, '');
  await openRun(db, 'run', { ...settings, games: 100, speed: 8 }, 1).run();
  for (const [i, p] of plays.entries()) {
    const own = aiSettings(p.script, p.players, `kept-${i}`, p.asked);
    const match = startMatch(own);
    const events: MatchEvent[] = [];
    while (!match.ending && match.steps < (p.steps ?? Infinity))
      events.push(...step(match));
    if (p.stuck)
      match.ending = {
        kind: 'stuck',
        reason: 'Nothing happened',
        last: 'dusk',
      };
    const id = await openGame(
      db,
      {
        run: 'run',
        place: i + 1,
        seed: own.seed,
        script: p.script,
        players: p.players,
        style: own.storyteller.style,
        speed: 8,
        app: 'app',
        policy: 'policy',
        bots: 1,
      },
      1_800_000_000_000,
    );
    const log = logOf(match, events, {
      id,
      place: i + 1,
      of: 100,
      speeds: [8],
      realMs: 90_000,
      app: 'app',
      policy: 'policy',
      bots: 1,
      stopped: !match.ending,
    });
    await saveGame(db, log, 1_800_000_100_000);
  }
  return store;
}

export const all = <T>({ sqlite }: Store, table: string) =>
  sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as T[];

/** The files of a zip, read from its list as an unzip program does. */
export async function unzipped(
  stream: ReadableStream<Uint8Array>,
): Promise<Map<string, string>> {
  const zip = Buffer.from(await new Response(stream).arrayBuffer());
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  const files = new Map<string, string>();
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    const [crc, packed, size] = [16, 20, 24].map((o) =>
      zip.readUInt32LE(at + o),
    );
    const length = zip.readUInt16LE(at + 28);
    const name = zip.toString('utf8', at + 46, at + 46 + length);
    const local = zip.readUInt32LE(at + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const from = local + 30 + zip.readUInt16LE(local + 26);
    const data = inflateRawSync(zip.subarray(from, from + packed));
    assert.equal(data.length, size);
    assert.equal(crc32(data), crc);
    files.set(name, data.toString('utf8'));
    at += 46 + length;
  }
  assert.equal(at, end);
  return files;
}
