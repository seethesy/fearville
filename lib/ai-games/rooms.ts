// Who talks to whom in private in an AI game, and who hears it. There is no
// place for it in a real game: this is between the CPU players of one match,
// and its record of who stood together is all anybody else has.
import type { Place } from '../game/cpu/company.ts';
import { pickOne } from '../game/cpu/draw.ts';
import type { Room, Spoken, Whispered } from '../game/cpu/types.ts';
import type { Match } from './state.ts';

/** The private conversation a seat is in. */
export const roomOf = (m: Match, seat: string): Room | undefined =>
  m.open.rooms.find((r) => r.seats.includes(seat));

/**
 * The conversation a place is in. Somebody taken aside is alone in theirs
 * until whoever asked for it is let in.
 */
export function roomFor(m: Match, place: Place): Room | undefined {
  const { rooms } = m.open;
  if (place.to === 'room') return rooms.find((r) => r.id === place.room);
  if (place.to !== 'aside') return;
  // It is named after the event it begins with, so no two have one name.
  const room = { id: m.events + 1, seats: [place.seat] };
  rooms.push(room);
  return room;
}
/** Lets a seat in. Everybody can see who stands together now. */
export function enter(m: Match, room: Room, seat: string) {
  room.seats = [...room.seats, seat];
  m.open.together.push({ day: m.game.day, seats: room.seats });
}
/** Takes seats out. A conversation of one is over. */
export function leave(m: Match, room: Room, seats: readonly string[]) {
  room.seats = room.seats.filter((id) => !seats.includes(id));
  if (room.seats.length < 2)
    m.open.rooms = m.open.rooms.filter((r) => r !== room);
}

/** Keeps a private line with everybody in the conversation, and nobody else. */
export function whisper(
  m: Match,
  room: Room,
  said: Omit<Spoken, 'n' | 'with'>,
): Omit<Whispered, 'n'> {
  const line = { ...said, with: room.seats, after: m.open.spoken.length };
  for (const { seat, heard } of m.minds)
    if (room.seats.includes(seat)) heard.push({ n: heard.length + 1, ...line });
  return line;
}
/**
 * Who answers a private line: whoever was asked, or anybody. They speak when
 * it is their turn, so that turn comes forward and is not one more.
 */
export function answers(
  m: Match,
  { by, claim, with: seats }: Omit<Whispered, 'n'>,
  draw: (label: string) => number,
) {
  const others = seats.filter((id) => id !== by);
  const next =
    claim.kind === 'ask' && others.includes(claim.target)
      ? claim.target
      : pickOne(others, draw('who'));
  const turns = m.acts.filter(
    (a) => a.seat === next && a.kind === 'say' && a.stretch === m.stretch,
  );
  if (!turns.length) return;
  const turn = turns.reduce((a, b) => (b.at < a.at ? b : a));
  turn.at = Math.min(
    turn.at,
    m.now + Math.round(1000 * (3 + 6 * draw('wait'))),
  );
}
