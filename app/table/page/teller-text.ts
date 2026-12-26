import type { GameView } from '@/lib/game/view';

// What the Storyteller's day pages say, as plain functions of the view.

type Sway = NonNullable<GameView['ballots'][number]['sway']>;
type Name = (id: string) => string;

/** What a player answered, in a closed vote's list. */
export const ANSWERED = new Map<boolean | null, string>([
  [true, 'Yes'],
  [false, 'No'],
  [null, 'Abstained'],
]);
/** The same inside a sentence about whose vote counted for whom. */
const said = (vote: boolean | null) =>
  vote === null ? 'no vote' : ANSWERED.get(vote)!;

/**
 * What the Storyteller's page is called where the phase's own name says less
 * than the question in front of them: the vote, and the end of the day.
 */
export function tellerTitle(
  game: Pick<
    GameView,
    'host' | 'phase' | 'active' | 'players' | 'ballots' | 'execution'
  > &
    Pick<Partial<GameView>, 'ruling'>,
): string | null {
  if (!game.host) return null;
  const player = (id: string) => game.players.find((p) => p.id === id);
  const name = (id: string) => player(id)?.name ?? '';
  if (game.phase === 'dayReview' && game.ruling) {
    const { ruled, why, about } = game.ruling;
    if (ruled === 'execution')
      return `${name(game.execution)} ${player(game.execution)?.alive ? 'lives' : 'is dead'}`;
    if (ruled === 'none') return 'No execution';
    if (why === 'pardoned') return `${name(about)} is pardoned`;
    if (why === 'shielded') return `${name(about)} is shielded`;
    if (why === 'dead') return `${name(about)} is already dead`;
    if (why === 'tied') return 'A tie';
    if (why === 'none')
      return game.ballots.length ? 'Not enough votes' : 'End of the day';
    return 'Enough votes';
  }
  if (game.phase === 'voting' && game.active)
    return `Execute ${name(game.active.target)}?`;
  return null;
}

/** Who would be executed as the day's votes stand, in words. */
export function leaderText(game: Pick<GameView, 'leader'>) {
  if (game.leader.tied) return 'Tied for the lead. No execution as it stands.';
  return game.leader.target
    ? `${game.leader.name} leads with ${game.leader.count}.`
    : 'Nobody has enough votes.';
}

/** Why a closed vote's total differs from what one player answered. */
export function swayText(sway: Sway, name: Name) {
  return `${name(sway.player)} answered ${said(sway.own)}. It counted as ${name(sway.by)}’s ${said(sway.counts)}.`;
}

/**
 * Why the count differs from the votes everyone sees, in the Storyteller's
 * words, or null while the two agree.
 */
export function countDiffers(
  active: { counted?: number; sway?: Sway | null },
  yes: number,
  name: Name,
) {
  const { counted, sway } = active;
  if (counted === undefined || counted === yes || !sway) return null;
  return `${counted} ${counted === 1 ? 'counts' : 'count'}: ${name(sway.player)}’s ${said(sway.own)} counts as ${name(sway.by)}’s ${said(sway.counts)}.`;
}
