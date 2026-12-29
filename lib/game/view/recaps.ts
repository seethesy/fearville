// The session recaps in a viewer's view, each with what only that viewer may
// read of it: their own votes and rewards.
import {
  type Actor,
  type Game,
  type SessionRecap,
  type Team,
} from '../types.ts';
import { namedNow, openVote, recapOf } from '../lobby.ts';
import { alignmentOf, winnerOf } from '../../social/derive.ts';
import {
  BASE_XP,
  eloChange,
  isRated,
  mvpShares,
} from '../../social/progression.ts';
/** Every finished game of the session, this one included once it has ended. */
export function recapFields(
  g: Game,
  a: Actor,
  now: number,
  compactRecaps: boolean,
) {
  const recaps =
    g.phase === 'ended'
      ? [...(g.recaps ?? []), recapOf(g, now)]
      : (g.recaps ?? []);
  const open = openVote(g, now);
  return recaps.map((full) => {
    // The votes and the accounts' progression stay behind; the viewer gets
    // only their own part of each below.
    const {
      votes,
      progression: _privateProgression,
      travelerWins: _travelerWins,
      storyNotes,
      ...recap
    } = namedNow(full);
    return {
      ...recap,
      // How a game's story turned is for the people who played it.
      ...(storyNotes &&
        recap.players.some((p) => p.id === a.id) && { storyNotes }),
      ...(compactRecaps
        ? {
            messages: [],
            decisions: [],
            detailsDeferred: true,
            detailsRevision: `${recap.messages?.length ?? 0}:${recap.decisions.length}:${recap.players.map((p) => p.name).join('|')}`,
          }
        : {}),
      winners: recap.players.filter((p) => wonBy(full, p)).map((p) => p.id),
      ...(recap.id === open && { voting: true }),
      myReward: ownReward(g, a, full),
      myVotes: votes?.[a.host ? 'host' : a.id] ?? [],
      mvpCounts: Object.values(votes ?? {})
        .flat()
        .reduce<Record<string, number>>((counts, id) => {
          counts[id] = (counts[id] ?? 0) + 1;
          return counts;
        }, {}),
    };
  });
}
/** Whether a seat won: with its side, or a Traveler by their own goal. */
function wonBy(recap: SessionRecap, player?: { id: string; team?: Team }) {
  const team = alignmentOf(player?.team);
  return team === 'neutral'
    ? !!player && !!recap.travelerWins?.includes(player.id)
    : !!team && team === winnerOf(recap.winner);
}
// The viewer's own XP and rating change for a game they played or ran.
function ownReward(g: Game, a: Actor, recap: SessionRecap) {
  const { progression } = recap;
  if (
    g.sandbox ||
    !progression ||
    !(a.host || recap.players.some((p) => p.id === a.id))
  )
    return null;
  const won = wonBy(
    recap,
    recap.players.find((p) => p.id === a.id),
  );
  const seat = progression.seats.find((p) => p.player === a.id);
  const base = BASE_XP * (a.host ? 3 : won ? 1.5 : 1);
  const bonus = a.host
    ? 0
    : (mvpShares(
        recap.players.map((p) => p.id),
        recap.votes,
      )[a.id]?.xp ?? 0);
  return {
    baseXp: base,
    mvpXp: bonus,
    xp: base + bonus,
    eloDelta:
      !a.host && progression.ranked && seat && isRated(seat)
        ? eloChange(seat, winnerOf(recap.winner), won)
        : null,
    saved: a.host ? !!progression.hostAccount : !!seat?.account,
  };
}
