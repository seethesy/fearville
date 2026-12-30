// Small games written by hand, event by event, for the tests of what an AI
// game's score is made of. Seat 1 is the Horror, seat 2 a Haunt.
import { sideOf } from '../lib/ai-games/log.ts';
import type { LogSeat } from '../lib/ai-games/entries.ts';
import type { EventBody, MatchEvent, Weighed } from '../lib/ai-games/events.ts';
import type { WinningSide } from '../lib/game/winner.ts';

export const choice: Weighed = {
  label: '',
  why: '',
  score: 0,
  random: false,
  considered: [],
  legal: 1,
};
const ROLES = [
  'monster',
  'basilisk',
  'doctor',
  'teacher',
  'vigilante',
  'detective',
  'judge',
  'tracker',
];
export const seatsFor = (roles: readonly string[] = ROLES): LogSeat[] =>
  roles.map((role, i) => ({
    id: 'p' + (i + 1),
    seat: i + 1,
    name: 'Player ' + (i + 1),
    avatar: '',
    role,
    curse: '',
    side: sideOf(role),
    charge: '',
    archetype: 'Sleuth',
    skill: 'Casual',
    randomness: 0,
  }));

export class Story {
  events: MatchEvent[] = [];
  private phase: MatchEvent['phase'] = 'night';
  private cycle = 1;
  private add(...bodies: EventBody[]) {
    for (const body of bodies)
      this.events.push({
        n: this.events.length + 1,
        at: this.events.length * 1000,
        phase: this.phase,
        cycle: this.cycle,
        ...body,
      });
    return this;
  }
  night(cycle: number, ...bodies: EventBody[]) {
    this.phase = 'night';
    this.cycle = cycle;
    return this.add({ type: 'phase' }, ...bodies);
  }
  day(cycle: number, ...bodies: EventBody[]) {
    this.phase = 'discussion';
    this.cycle = cycle;
    return this.add({ type: 'phase' }, ...bodies);
  }
  /** The day ends: `chance` is what everybody gives each suspect. */
  dusk(top: Record<string, { seat: string; chance: number }[]>) {
    this.phase = 'dayReview';
    return this.add(
      { type: 'phase' },
      {
        type: 'beliefs',
        seats: Object.entries(top).map(([seat, list]) => ({
          seat,
          ...((seat === 'p1' || seat === 'p2') && { knows: true as const }),
          top: list,
        })),
      },
    );
  }
  end(winner: WinningSide, neutral: string[] = []) {
    this.phase = 'ended';
    return this.add(
      { type: 'phase' },
      {
        type: 'end',
        ending: { kind: 'won', winner, neutral },
        why: 'it ended',
      },
    );
  }
}
/** Everybody suspects one player, and then another. */
export const all = (
  seats: readonly LogSeat[],
  first: [string, number],
  second: [string, number],
) =>
  Object.fromEntries(
    seats.map((s) => [
      s.id,
      [first, second]
        .filter(([seat]) => seat !== s.id)
        .map(([seat, chance]) => ({ seat, chance })),
    ]),
  );
export const dies = (
  seat: string,
  cause = 'Monster',
): EventBody & { type: 'death' } => ({
  type: 'death',
  seat,
  cause,
  died: true,
});
export const visits = (
  seat: string,
  role: string,
  ...targets: string[]
): EventBody & { type: 'visit' } => ({
  type: 'visit',
  seat,
  role,
  targets,
  choice,
});
export const says = (
  seat: string,
  claim: (EventBody & { type: 'say' })['claim'],
  honest?: boolean,
): EventBody & { type: 'say' } => ({
  type: 'say',
  seat,
  claim,
  text: '',
  ...(honest !== undefined && { honest }),
  choice,
});
export const ballot = (
  by: string,
  target: string,
  yes: string[],
  no: string[],
  needed: number,
): EventBody & { type: 'ballot' } => ({
  type: 'ballot',
  by,
  target,
  yes,
  no,
  silent: [],
  spent: [],
  count: yes.length,
  needed,
  passed: yes.length >= needed,
  leader: yes.length >= needed ? target : '',
  tied: false,
});
