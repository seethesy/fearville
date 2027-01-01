// The record everybody at the table shares: who has died, who nominated and
// voted for whom, what was declared and what was said. It is made from the
// view of somebody with no seat, so nothing private can be in it.
import { roleNamed } from './lore.ts';
import type { OpenView, PublicRecord } from './types.ts';

export function newRecord(view: OpenView): PublicRecord {
  const counts = view.roleDistribution;
  return {
    script: view.script,
    seats: view.players.map(({ id, name, seat }) => ({ id, name, seat })),
    counts: {
      good: counts?.townsfolk ?? 0,
      cursed: view.cursedCount,
      neutral: counts?.traveler ?? 0,
      haunts: counts?.minion ?? 0,
      horrors: counts?.demon ?? 0,
    },
    deaths: [],
    ballots: [],
    declared: [],
    spoken: [],
    rooms: [],
    together: [],
  };
}

// Anybody may declare a kill or a pardon, so its words are no more than a
// claim until something comes of it.
const DECLARED: [RegExp, 'kill' | 'pardon' | 'death'][] = [
  [/^(.+?) declares: I am the (.+?), and I kill (.+)\.$/, 'kill'],
  [/^(.+?) declares: I am the (.+?), and I pardon (.+)\.$/, 'pardon'],
  // Tables saved with the older words.
  [
    /^(.+?): “(?:I am the (.+?) and I|I) declare that I want to kill (.+?)\.”$/,
    'kill',
  ],
  [/^(.+?): “(?:I am the (.+?) and I|I) pardon (.+?)\.”$/, 'pardon'],
  [/^(.+?): “I am (Vengeful) and I declare that (.+?) will die\.”$/, 'death'],
];

/** What a Vengeful declaration that killed nobody ends in. It says nothing of
 * why: the target may be Evil, Neutral, or a Good player who was saved. */
const NO_ONE_DIED = 'No one died.';
const RESULT = /^(Nothing happens\.|.+ dies\.|.+ is not executed today\.)$/;

function readDeclarations(record: PublicRecord, view: OpenView) {
  const id = (name: string) =>
    view.players.find((p) => p.name === name)?.id ?? '';
  const isPublic = view.messages.filter((m) => m.to === 'all');
  // Declarations are ruled on in the order they were made, each with one
  // public line.
  const waiting: string[] = [];
  // A Vengeful declaration has a line of its own when nobody dies of it. When
  // its target dies the death is all there is to see.
  const owed: { key: string; target: string }[] = [];
  const came = new Map<string, boolean>();
  const alive = (seat: string) =>
    !!view.players.find((p) => p.id === seat)?.publicAlive;
  for (const m of isPublic) {
    if (m.text === NO_ONE_DIED) {
      const at = owed.findIndex((d) => alive(d.target) && !came.has(d.key));
      if (at >= 0) came.set(owed[at].key, false);
      continue;
    }
    if (RESULT.test(m.text)) {
      const settled = waiting.shift();
      if (settled) came.set(settled, m.text !== 'Nothing happens.');
      continue;
    }
    for (const [pattern, what] of DECLARED) {
      const found = m.text.match(pattern);
      if (!found) continue;
      const by = id(found[1]);
      const target = id(found[3]);
      if (m.text.includes(' declares: ')) waiting.push(by + what + target);
      if (what === 'death') owed.push({ key: by + what + target, target });
      if (
        record.declared.some(
          (d) => d.by === by && d.what === what && d.target === target,
        )
      )
        continue;
      record.declared.push({
        day: view.day,
        by,
        what,
        target,
        role: roleNamed(found[2] ?? ''),
        worked: null,
      });
      break;
    }
  }
  // The table is read once what was declared has been settled.
  for (const d of record.declared.filter((x) => x.worked === null)) {
    const target = view.players.find((p) => p.id === d.target);
    // Whether a Vengeful declaration kills is open until the table is told.
    if (
      d.what === 'death' &&
      d.day === view.day &&
      target?.publicAlive &&
      !came.has(d.by + d.what + d.target)
    )
      continue;
    d.worked =
      came.get(d.by + d.what + d.target) ??
      (d.what === 'pardon'
        ? isPublic.some(
            (m) =>
              m.text ===
              `${target?.name} is pardoned. Nobody is executed today.`,
          )
        : !target?.publicAlive);
  }
}

/** Takes in what the table has seen since the last look. */
export function readTable(record: PublicRecord, view: OpenView): void {
  readDeclarations(record, view);
  for (const b of view.ballots) {
    if (b.count === undefined) continue;
    if (record.ballots.some((x) => x.day === view.day && x.target === b.target))
      continue;
    record.ballots.push({
      day: view.day,
      by: b.by,
      target: b.target,
      votes: { ...b.votes },
      count: b.count,
      threshold: b.threshold,
    });
  }
  for (const p of view.players) {
    if (p.publicAlive || record.deaths.some((d) => d.seat === p.id)) continue;
    // The dawn names those who died in the night. Everybody else died by
    // day: of a declaration, or of the vote (in their ward's place, too).
    const dawn = view.dawnAnnouncement;
    const night = dawn?.night === view.day && !!dawn.playerIds?.includes(p.id);
    const declared = record.declared.some(
      (d) =>
        d.target === p.id &&
        d.what !== 'pardon' &&
        d.worked !== false &&
        d.day === view.day,
    );
    record.deaths.push({
      seat: p.id,
      n: view.day,
      at: night ? 'night' : 'day',
      cause: night ? 'night' : declared ? 'declaration' : 'execution',
    });
  }
}

export const nameIn = (record: PublicRecord) => (id: string) =>
  record.seats.find((s) => s.id === id)?.name ?? '';
export const isDead = (record: PublicRecord, id: string) =>
  record.deaths.some((d) => d.seat === id);
/** Who has died, as seen on the morning after `night`. */
export const diedOn = (record: PublicRecord, night: number) =>
  record.deaths
    .filter((d) => d.at === 'night' && d.n === night)
    .map((d) => d.seat);
/** The role each player last said they hold. */
export function claimedRoles(record: PublicRecord): Record<string, string> {
  const roles: Record<string, string> = {};
  for (const s of record.spoken)
    if (s.claim.kind === 'role') roles[s.by] = s.claim.role;
    else if (s.claim.kind === 'result') roles[s.by] ??= s.claim.result.ability;
  for (const d of record.declared) if (d.role) roles[d.by] = d.role;
  return roles;
}
/** The same, with what others say they were told where that is all there is. */
export function rolesHeard(record: PublicRecord): Record<string, string> {
  const second: Record<string, string> = {};
  for (const { claim } of record.spoken)
    if (claim.kind === 'told')
      if (claim.fact.kind === 'role') second[claim.by] = claim.fact.role;
      else second[claim.by] ??= claim.fact.result.ability;
  return { ...second, ...claimedRoles(record) };
}
/** The seats on either side, nearest first. */
export function neighborsOf(record: PublicRecord, id: string): string[] {
  const s = [...record.seats].sort((a, b) => a.seat - b.seat);
  const at = s.findIndex((p) => p.id === id);
  return [
    ...new Set([
      s[(at + 1) % s.length].id,
      s[(at - 1 + s.length) % s.length].id,
    ]),
  ];
}
/** Seats apart, the short way round. */
export function apart(record: PublicRecord, a: string, b: string): number {
  const seat = (id: string) => record.seats.find((s) => s.id === id)!.seat;
  const d = Math.abs(seat(a) - seat(b));
  return Math.min(d, record.seats.length - d);
}
