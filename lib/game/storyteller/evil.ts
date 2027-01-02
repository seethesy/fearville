// What helps Evil: the measure behind every choice the AI Storyteller makes
// about an ability that fails or a player who comes to harm. It reads the real
// game, so nothing here may reach a player. Its reasons are for the log of an
// AI game alone; a real table keeps none of them.
import { alignment } from '../engine/shared.ts';
import { threatened } from '../hof.ts';
import { team } from '../hms.ts';
import { role, type Game, type Player } from '../types.ts';

/** Something a player said to the whole table. */
export type Said = { by: string } & (
  | { kind: 'role'; role: string }
  /** They spoke against a player, or for one. */
  | { kind: 'against' | 'for'; seat: string }
);
/** What speaks for or against a choice, in points, with the reason. */
export type Note = { points: number; text: string };
/** One choice the rules allow and how it was weighed. */
export type Option = {
  id: string;
  /** It in words. */
  label: string;
  notes: Note[];
  /** It is so. */
  truth?: boolean;
  /** Why it would show the player that they are being misled. */
  clash?: string;
};
export type Weighed = Option & { score: number };

export type FavorSettings = {
  /** Choices this close to the best are equal, and the seed draws one. */
  close: number;
  /** Living Evil players for every living Good one: Evil is far ahead. */
  ahead: number;
  /** How far that must be past what the game began with. */
  gain: number;
  /**
   * How many times as often as a working ability a failed one may say one kind
   * of thing (blend.ts). Without it, as often as that helps Evil.
   */
  blend?: number;
  /** What it is worth to Evil in itself that an answer is false, in points. */
  lie?: number;
};
/** The settings of a policy that lets a lie show. */
export const UNBLENDED: FavorSettings = { close: 0.1, ahead: 0.66, gain: 1.3 };
export const FAVOR_SETTINGS: FavorSettings = {
  ...UNBLENDED,
  blend: 1.75,
  lie: 1,
};

// ------------------------------------------------------------- the table

/** The table as the measure reads it. */
export type Table = {
  g: Game;
  name: (id: string) => string;
  /** How much suspicion on a player is worth to Evil: above 0 for a Good one. */
  worth: (id: string) => number;
  /** What each Evil player says they are. */
  covers: Map<string, string>;
  /** Players an Evil player has spoken against, and who did. */
  accused: Map<string, string>;
  /** Players an Evil player has spoken for, and who did. */
  defended: Map<string, string>;
  /** Players who die tonight unless something changes. */
  dying: Set<string>;
};

/** What suspicion on each kind of player is worth to Evil. */
const WORTH = { good: 1, horror: -1.6, haunt: -0.8, neutral: 0 };
/** Suspicion on somebody dead or dying changes little. */
const GONE = 0.25;

/**
 * What the game itself has made public of what players say: the roles they
 * declared, and whom they declared a kill on. It is all a real table's AI
 * Storyteller reads: it does not follow the talk.
 */
export function declaredTalk(g: Game): Said[] {
  const roles = Object.entries(g.hms?.claimed ?? {}).flatMap(([by, claims]) =>
    Object.keys(claims).map((id) => ({ by, kind: 'role' as const, role: id })),
  );
  const kills = Object.entries(g.hms?.declared ?? {}).flatMap(([by, d]) =>
    d.what === 'kill' && d.target
      ? [{ by, kind: 'against' as const, seat: d.target }]
      : [],
  );
  return [...roles, ...kills];
}

export function tableOf(g: Game, talk: readonly Said[] = []): Table {
  const dying = new Set(threatened(g).map((d) => d.player));
  const byId = new Map(g.players.map((p) => [p.id, p]));
  const isEvil = (id: string) => {
    const p = byId.get(id);
    return !!p && alignment(p) === 'evil';
  };
  const covers = new Map<string, string>();
  const accused = new Map<string, string>();
  const defended = new Map<string, string>();
  for (const s of [...declaredTalk(g), ...talk]) {
    if (!isEvil(s.by)) continue;
    if (s.kind === 'role') covers.set(s.by, s.role);
    else if (s.seat !== s.by)
      (s.kind === 'against' ? accused : defended).set(s.seat, s.by);
  }
  return {
    g,
    name: (id) => byId.get(id)?.name ?? '',
    worth(id) {
      const p = byId.get(id);
      if (!p || p.departed) return 0;
      const side = alignment(p);
      const full =
        side === 'evil'
          ? team(p.role) === 'demon'
            ? WORTH.horror
            : WORTH.haunt
          : WORTH[side];
      return p.publicAlive && !dying.has(id) ? full : full * GONE;
    },
    covers,
    accused,
    defended,
    dying,
  };
}

const kindOf = (t: Table, id: string) => {
  const p = t.g.players.find((q) => q.id === id)!;
  const side = alignment(p);
  return side === 'good'
    ? 'who is Good'
    : side === 'neutral'
      ? 'who is on neither side'
      : `who is the ${role(p.role)?.name ?? 'Horror'}`;
};

/**
 * What it does for Evil to draw suspicion to a player (`amount` above 0) or
 * from them. It counts for more when an Evil player has said the same.
 */
export function suspicion(t: Table, id: string, amount: number): Note[] {
  const worth = t.worth(id);
  if (!worth || !amount) return [];
  const who = `${t.name(id)}, ${kindOf(t, id)}`;
  const notes = [
    {
      points: worth * amount,
      text:
        amount > 0 ? `it points at ${who}` : `it draws suspicion from ${who}`,
    },
  ];
  const says = (amount > 0 ? t.accused : t.defended).get(id);
  if (says && says !== id)
    notes.push({
      points: 0.4 * Math.abs(amount),
      text: `it bears out what ${t.name(says)}, ${kindOf(t, says)}, has said`,
    });
  return notes;
}

/** Whether a player holds this role, a Fractured player's second one too. */
export const holds = (p: Player, id: string) =>
  p.role === id || (p.curse === 'fractured' && p.fractured === id);

/**
 * What it does for Evil when some players are told that one of `seats` is this
 * role: an Evil player's story is borne out, or a Good player's is not.
 */
export function oneOf(t: Table, seats: readonly string[], id: string): Note[] {
  const { g } = t;
  const side = team(id);
  if (side === 'demon' || side === 'minion')
    return seats.flatMap((seat) =>
      suspicion(t, seat, side === 'demon' ? 0.8 : 0.5),
    );
  const notes: Note[] = [];
  for (const seat of seats) {
    const worth = t.worth(seat);
    // One of the two is cleared, so each of them is by half.
    if (worth >= 0) notes.push(...suspicion(t, seat, -0.25));
    else if (t.covers.get(seat) === id)
      notes.push({
        points: 0.4 - worth,
        text: `it bears out that ${t.name(seat)}, ${kindOf(t, seat)}, is the ${role(id)?.name}, as they say`,
      });
    else if (g.bluffs.includes(id) && !t.covers.has(seat))
      notes.push({
        points: -0.7 * worth,
        text: `it gives ${t.name(seat)}, ${kindOf(t, seat)}, a role nobody can dispute`,
      });
    else notes.push(...suspicion(t, seat, -0.35));
  }
  const holder = g.players.find(
    (p) =>
      !p.departed &&
      alignment(p) === 'good' &&
      holds(p, id) &&
      !seats.includes(p.id),
  );
  if (holder)
    notes.push({
      points: 0.6 * t.worth(holder.id),
      text: `it makes a liar of ${t.name(holder.id)}, the real ${role(id)?.name}`,
    });
  return notes;
}

// ---------------------------------------------------------------- choosing

/**
 * Whether Evil is so far ahead that the AI Storyteller eases off: the living
 * Evil players nearly match the living Good ones, and that is more than the
 * table began with. An Evil side of one is never far ahead.
 */
export function evilFarAhead(g: Game, s: FavorSettings): boolean {
  const share = (players: Player[]) => {
    const evil = players.filter((p) => alignment(p) === 'evil').length;
    const good = players.filter((p) => alignment(p) === 'good').length;
    return { evil, of: evil / Math.max(1, good) };
  };
  const seated = g.players.filter((p) => !p.departed);
  const now = share(seated.filter((p) => p.alive));
  return (
    now.evil > 1 && now.of >= s.ahead && now.of >= s.gain * share(seated).of
  );
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
/** The options with their scores, best first. */
export const weigh = (options: readonly Option[]): Weighed[] =>
  options
    .map((o) => ({
      ...o,
      score: round(o.notes.reduce((sum, n) => sum + n.points, 0)),
    }))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));

/**
 * The options the pick is made from: those nearly as good as the best. One
 * that would show the player they are being misled is left out while another
 * is there.
 */
export function finalists(
  ranked: readonly Weighed[],
  close: number,
): readonly Weighed[] {
  const fair = ranked.filter((o) => !o.clash);
  const from = fair.length ? fair : ranked;
  return from.filter((o) => o.score >= from[0].score - close);
}
