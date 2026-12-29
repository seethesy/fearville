// Pure, server-authoritative progression rules. Keep calibration out of views.
import type { WinningSide } from '../game/winner.ts';

export const BASE_XP = 100;
export const STARTING_ELO = 1000;
export type RatingSeat = {
  player: string;
  account: string | null;
  team: 'good' | 'evil' | 'neutral';
  rating: number;
  rankedGames: number;
  // False for a seat that plays but gets no Elo change (a guest, an
  // account already in another rated game, or an account seated twice).
  // Older snapshots have no flag; read them as rated.
  rated?: boolean;
};
export type RatingSnapshot = RatingSeat & {
  opponentRating: number | null;
  teamRating: number | null;
  win: number;
  loss: number;
};
export type ProgressionSnapshot = {
  ranked: boolean;
  hostAccount: string | null;
  seats: RatingSnapshot[];
};

// A third of the original 750/650/550/450/350 steps.
const K_STEPS = [250, 217, 183, 150, 117];
export function volatility(rating: number) {
  return K_STEPS[
    Math.min(K_STEPS.length - 1, Math.floor(Math.max(0, rating) / 2000))
  ];
}
export function calibration(completedGames: number) {
  return completedGames < 10 ? 1.7 : completedGames < 25 ? 1.3 : 1;
}
export function expectedWin(rating: number, opponent: number) {
  return 1 / (1 + 10 ** ((opponent - rating) / 2500));
}
export function ratingChanges(rating: number, opponent: number, games: number) {
  const expected = expectedWin(rating, opponent);
  const k = volatility(rating) * calibration(games);
  return {
    win: Math.round(k * (1 - expected)),
    loss: Math.round(-k * expected) || 0,
  };
}
// Being executed is hard to bring about, and nobody can guard against a
// Jester they do not know of.
const JESTER_GAIN = 2;
const JESTER_LOSS = 1 / 4;
/**
 * What a rated seat gains or loses by the recorded winner, from the changes
 * fixed at the start: a Jester who wins gains twice their win, and everybody
 * else then loses a quarter of their loss.
 */
export function eloChange(
  { win, loss }: Pick<RatingSnapshot, 'win' | 'loss'>,
  winner: WinningSide | null,
  won: boolean,
) {
  if (winner !== 'jester') return won ? win : loss;
  return won ? JESTER_GAIN * win : Math.round(JESTER_LOSS * loss) || 0;
}
/**
 * The viewer's own gain and loss as their page shows them. A Jester's gain is
 * doubled only once they have turned over their card, which it would give
 * away. Nobody else is told that a Jester changes what they lose.
 */
export function shownRating<T extends { win: number }>(
  preview: T,
  ownRole: string | undefined,
  cardTurned: boolean,
): T {
  return cardTurned && ownRole === 'jester'
    ? { ...preview, win: JESTER_GAIN * preview.win }
    : preview;
}
/** True when a snapshot seat can gain or lose Elo. */
export const isRated = (p: RatingSeat) => !!p.account && p.rated !== false;

export function snapshotRatings(
  seats: RatingSeat[],
  ranked: boolean,
): RatingSnapshot[] {
  const average = (rows: RatingSeat[]) =>
    rows.length
      ? rows.reduce((sum, p) => sum + p.rating, 0) / rows.length
      : null;
  // A table with only one alignment changes nobody's Elo.
  const twoSided =
    seats.some((p) => p.team === 'good') &&
    seats.some((p) => p.team === 'evil');
  return seats.map((p) => {
    // Travelers are rated against every other seat; Good and Evil against
    // the opposing alignment. Guests count at their starting rating.
    const opponentRating =
      p.team === 'neutral'
        ? average(seats.filter((q) => q.player !== p.player))
        : average(
            seats.filter((q) => q.team !== 'neutral' && q.team !== p.team),
          );
    // Teammates excludes the player themselves.
    const teamRating =
      p.team === 'neutral'
        ? null
        : average(
            seats.filter((q) => q.team === p.team && q.player !== p.player),
          );
    const rated = ranked && twoSided && isRated(p);
    return {
      ...p,
      rated,
      opponentRating,
      teamRating,
      ...(rated && opponentRating !== null
        ? ratingChanges(p.rating, opponentRating, p.rankedGames)
        : { win: 0, loss: 0 }),
    };
  });
}

/**
 * Each player's MVP votes and bonus XP. `hostVotes` is false for a game the
 * AI Storyteller ran: it has no Storyteller, so only seats' votes count.
 */
export function mvpShares(
  players: string[],
  votes: Record<string, string[]> = {},
  hostVotes = true,
) {
  const counts: Record<string, number> = Object.fromEntries(
    players.map((id) => [id, 0]),
  );
  const allowed = new Set(players);
  let total = 0;
  for (const [voter, picks] of Object.entries(votes)) {
    if (voter === 'host' ? !hostVotes : !allowed.has(voter)) continue;
    if (!Array.isArray(picks)) continue;
    // Validate again at the reward boundary, including legacy game state.
    for (const target of [...new Set(picks)].slice(
      0,
      voter === 'host' ? 3 : 1,
    )) {
      if (!allowed.has(target) || target === voter) continue;
      counts[target]++;
      total++;
    }
  }
  return Object.fromEntries(
    players.map((id) => [
      id,
      {
        votes: counts[id],
        xp: total ? (BASE_XP * counts[id]) / total : 0,
      },
    ]),
  );
}

// Exponential cumulative thresholds, with no configured maximum level.
export function levelProgress(experience: number) {
  const xp = Math.max(0, Number.isFinite(experience) ? experience : 0);
  const threshold = (level: number) =>
    Math.ceil((500 * Math.expm1((level - 1) * Math.log(1.15))) / 0.15 - 1e-8);
  let level = Math.max(
    1,
    Math.floor(Math.log1p((xp * 0.15) / 500) / Math.log(1.15)) + 1,
  );
  while (level > 1 && threshold(level) > xp) level--;
  while (threshold(level + 1) <= xp) level++;
  const start = threshold(level),
    next = threshold(level + 1);
  return {
    xp,
    level,
    earned: xp - start,
    required: next - start,
    remaining: next - xp,
  };
}
