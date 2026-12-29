'use client';
// Friends around the fire of the campfire scene: the first ones of the list,
// clockwise from the left, with the player at the back.
import type { CSSProperties } from 'react';
import { PlayerAvatar } from '@/components/player-avatar';
import type { Friend } from '@/lib/social/view';
import { presenceText } from './presence';

/** A picture's middle, top edge and width in the scene's 390 units. */
type Seat = [x: number, y: number, width: number];

// Up to three friends sit close, in larger pictures.
const CLOSE = {
  left: [49, 288, 90],
  backLeft: [132, 206, 78],
  backRight: [258, 206, 78],
  right: [341, 288, 90],
} satisfies Record<string, Seat>;
const WIDE = {
  left: [46, 270, 74],
  backLeft: [103, 186, 66],
  back: [195, 158, 66],
  backRight: [287, 186, 66],
  right: [344, 270, 74],
  frontRight: [317, 378, 74],
  front: [195, 392, 74],
  frontLeft: [73, 378, 74],
} satisfies Record<string, Seat>;

type Circle = { you: Seat; friends: Seat[]; end: number };
const { left, backLeft, backRight, right, frontLeft, front, frontRight } = WIDE;
/** Where everyone sits, by how many friends there are; the last is full. */
const CIRCLES: Circle[] = [
  { you: CLOSE.backLeft, friends: [], end: 392 },
  { you: CLOSE.backLeft, friends: [CLOSE.backRight], end: 392 },
  { you: WIDE.back, friends: [CLOSE.left, CLOSE.right], end: 414 },
  {
    you: CLOSE.backLeft,
    friends: [CLOSE.left, CLOSE.backRight, CLOSE.right],
    end: 414,
  },
  { you: WIDE.back, friends: [left, backLeft, backRight, right], end: 392 },
  {
    you: WIDE.back,
    friends: [left, backLeft, backRight, right, front],
    end: 502,
  },
  {
    you: WIDE.back,
    friends: [left, backLeft, backRight, right, frontRight, frontLeft],
    end: 488,
  },
  {
    you: WIDE.back,
    friends: [left, backLeft, backRight, right, frontRight, front, frontLeft],
    end: 502,
  },
];

const place = ([x, y, width]: Seat) =>
  ({ '--x': x, '--y': y, '--w': width }) as CSSProperties;
/** Behind the fire the name stands over the picture, else under it. */
const isBack = ([, y]: Seat) => y < 240;

export function Campfire({
  me,
  friends,
  now,
  onOpen,
}: {
  me: { id: string; avatar?: string; backdrop?: string };
  /** In the order of the list: the first ones get the seats. */
  friends: Friend[];
  now: number;
  onOpen: (friend: Friend) => void;
}) {
  const circle = CIRCLES[Math.min(friends.length, CIRCLES.length - 1)];
  return (
    <div className="campfire" style={{ '--end': circle.end } as CSSProperties}>
      <span
        className="camper is-back"
        style={place(circle.you)}
        aria-hidden="true"
      >
        <PlayerAvatar avatar={me.avatar} backdrop={me.backdrop} id={me.id} />
        <b>You</b>
      </span>
      {circle.friends.map((seat, at) => {
        const friend = friends[at];
        const seen = presenceText(friend, now);
        return (
          <button
            key={friend.id}
            type="button"
            className={
              'camper' +
              (isBack(seat) ? ' is-back' : '') +
              (friend.online ? '' : ' is-away')
            }
            style={place(seat)}
            aria-label={friend.name + (seen && `, ${seen}`)}
            onClick={() => onOpen(friend)}
          >
            <PlayerAvatar
              avatar={friend.avatar}
              backdrop={friend.backdrop}
              id={friend.id}
            />
            <b>{friend.name}</b>
          </button>
        );
      })}
    </div>
  );
}
