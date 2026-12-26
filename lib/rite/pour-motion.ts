// The timeline of one laboratory pour, worked out from the board alone:
// where the pouring vial is, how far it tips, what each vial holds and where
// the stream is at any moment. The board draws what `poseAt` returns.
//
// The vial travels to the target, tips just far enough for its liquid to
// reach the lip, empties while its surface stays level, and goes home. What
// leaves the lip lands a moment later. Lengths are in CSS pixels, times in
// milliseconds, and points are in the coordinates of the field that holds
// the vials.

export type Point = { x: number; y: number };
/** One unit of liquid, bottom first in a list. `amount` is 0 to 1. */
export type VialRow = { color: number; amount: number };

export type PourGeometry = {
  /** The width of the field; the vial tips to the side with room for it. */
  field: number;
  /** Every vial's drawn size, and the height of one unit of liquid. */
  width: number;
  height: number;
  unit: number;
  /** Top left corners of the two vials at rest on their shelves. */
  source: Point;
  target: Point;
  /** How far the source is already lifted off its shelf (0 when it is not). */
  lift?: number;
  /** From the vial's top edge down to its lip. */
  lip?: number;
  /** From the bottom of the liquid down to the vial's bottom edge. */
  foot?: number;
};

export type PourInput = {
  geometry: PourGeometry;
  /** Both vials' layers before the pour, bottom first. */
  source: readonly number[];
  target: readonly number[];
  /** How many units pour. */
  units: number;
};

export type PourTimes = {
  /** How long each phase lasts. */
  travel: number;
  pour: number;
  return: number;
  /** When the pour's sound starts: it swells in just as the stream does. */
  sound: number;
  /** When all the liquid is in, still, and a full vial may lock. */
  landed: number;
  /** When the source stands on its shelf again and the pour is over. */
  home: number;
};

export type PourPose = {
  /** The source is drawn with `pivot` (in its own box) at `x`, `y`, turned by
   * `rotation` radians, clockwise positive. */
  source: Point & { rotation: number; pivot: Point; rows: VialRow[] };
  /** `rock` is the tilt, in radians, of the target's disturbed surface. */
  target: { rows: VialRow[]; rock: number };
  /**
   * The liquid in the air, or null. It falls from `from` onto the target's
   * surface at `to`; `head` and `tail` say how far down that path its front
   * and its end are, 0 to 1.
   */
  stream: { from: Point; to: Point; head: number; tail: number } | null;
  /** 0 to 1: how much the stream is disturbing the target's surface. */
  wet: number;
};

export type PourMotion = {
  color: number;
  /** 1 tips clockwise, from the target's left; -1 the other way. */
  side: 1 | -1;
  times: PourTimes;
  poseAt: (ms: number) => PourPose;
};

/** The pouring lip is held this far to the side of the target's middle. */
const BESIDE = 6;
/** How long liquid takes from the lip to the target. */
const FALL = 95;
/** The source stays tipped this long after its last drop. */
const HOLD = 30;
/** The sound starts this long before the stream. */
const SOUND_LEAD = 50;
/** The stream's end falls a little slower than its front. */
const TAIL_FALL = FALL + 25;
/** From the last drop landing to the surface lying still. */
const CALM = 30;
/** The target's surface starts, and stops, rocking over these times. */
const ROCK_IN = 120;
const ROCK_OUT = 150;

const clamp = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const glide = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const soft = (t: number) => t * t * (3 - 2 * t);

/**
 * How far a vial tips, in radians, for liquid `depth` deep to just reach its
 * lip, `reach` above the bottom of the liquid.
 */
export function pourAngle(width: number, reach: number, depth: number) {
  const deep = Math.max(depth, 4);
  return Math.atan(
    deep >= reach / 2
      ? (2 * (reach - deep)) / width
      : reach ** 2 / (2 * width * deep),
  );
}

/** The lowest `amount` units of `layers`, the top one possibly in part. */
export function rowsUpTo(layers: readonly number[], amount: number): VialRow[] {
  const rows: VialRow[] = [];
  for (let i = 0; i < layers.length && amount - i > 1e-6; i++)
    rows.push({ color: layers[i], amount: Math.min(1, amount - i) });
  return rows;
}

/**
 * Which side of the target the source tips from: its own side, unless the
 * vial, tipped as far as `tilt`, would leave the field there and the other
 * side has more room.
 */
function pourSide(g: PourGeometry, tilt: number): 1 | -1 {
  const centre = g.target.x + g.width / 2,
    reach = g.height * Math.sin(tilt) + g.width * Math.cos(tilt) + BESIDE,
    room = Math.min(reach, g.field / 2);
  if (g.source.x <= g.target.x) return centre >= room ? 1 : -1;
  return g.field - centre >= room ? -1 : 1;
}

function pourTimes(distance: number, units: number): PourTimes {
  const travel = 230 + Math.min(190, distance * 0.55),
    pour = 250 + units * 145,
    back = 250 + Math.min(150, distance * 0.4);
  return {
    travel,
    pour,
    return: back,
    sound: travel - SOUND_LEAD,
    landed: travel + pour + FALL + CALM,
    home: travel + pour + HOLD + back,
  };
}

/** The whole motion of one pour. */
export function pourMotion(input: PourInput): PourMotion {
  const { geometry: g, source, target, units } = input;
  const lip = g.lip ?? 3,
    foot = g.foot ?? 1.5,
    side = pourSide(
      g,
      pourAngle(
        g.width,
        g.height - foot - lip,
        (source.length - units) * g.unit,
      ),
    ),
    color = source[source.length - 1],
    after = [...target, ...Array<number>(units).fill(color)],
    centre = g.target.x + g.width / 2,
    // The vial turns about the end of its lip that the liquid leaves from.
    pivot = { x: side > 0 ? g.width - 1 : 1, y: lip },
    rest = { x: g.source.x + pivot.x, y: g.source.y + lip },
    held = { x: rest.x, y: rest.y - (g.lift ?? 0) },
    over = { x: centre - side * BESIDE, y: g.target.y - 9 },
    distance = Math.hypot(over.x - held.x, over.y - held.y),
    times = pourTimes(distance, units),
    { travel, pour } = times,
    poured = travel + pour;

  const angle = (left: number) =>
    side * pourAngle(g.width, g.height - foot - lip, left * g.unit);
  /** Units past the lip when a share `t` of the pour has passed. */
  const gone = (t: number) => units * (0.35 * t + 0.65 * soft(t));

  /** Between two points along a low arc, `rise` high at its middle. */
  const arc = (from: Point, to: Point, t: number, rise: number) => ({
    x: mix(from.x, to.x, t),
    y: mix(from.y, to.y, t) - Math.sin(Math.PI * t) * rise,
  });
  function sourceAt(ms: number): Point & { rotation: number } {
    if (ms < travel) {
      const t = clamp(ms / travel);
      return {
        ...arc(held, over, glide(t), Math.min(26, distance * 0.1)),
        rotation: angle(source.length) * soft(clamp((t - 0.22) / 0.78)),
      };
    }
    if (ms < poured)
      return {
        ...over,
        rotation: angle(source.length - gone((ms - travel) / pour)),
      };
    const t = clamp((ms - poured - HOLD) / times.return);
    return {
      ...arc(over, rest, glide(t), Math.min(20, distance * 0.07)),
      rotation: angle(source.length - units) * (1 - soft(clamp(t / 0.82))),
    };
  }

  function poseAt(ms: number): PourPose {
    const left = gone(clamp((ms - travel) / pour)),
      arrived = gone(clamp((ms - travel - FALL) / pour)),
      wet =
        clamp((ms - travel - FALL) / ROCK_IN) *
        clamp((times.landed - ms) / ROCK_OUT),
      head = clamp((ms - travel) / FALL) ** 1.7,
      tail = clamp((ms - poured) / TAIL_FALL) ** 1.7,
      surface =
        g.target.y + g.height - foot - (target.length + arrived) * g.unit;
    return {
      source: {
        ...sourceAt(ms),
        pivot,
        rows: rowsUpTo(source, source.length - left),
      },
      target: {
        rows: rowsUpTo(after, target.length + arrived),
        rock: Math.sin(ms / 62) * 0.045 * wet,
      },
      stream:
        head > 0 && tail < 1
          ? { from: over, to: { x: centre, y: surface }, head, tail }
          : null,
      wet,
    };
  }

  return { color, side, times, poseAt };
}

/** How far the liquid lags behind its moving vial, and how fast that changes. */
export type Slosh = { angle: number; speed: number };
export const STILL: Slosh = { angle: 0, speed: 0 };

/**
 * The slosh `ms` later: a damped spring pulled by the vial's sideways speed
 * (`velocity`, pixels a second). While the vial pours (`pouring`) its surface
 * is held level at the lip, so the slosh dies away at once. Draw the source's
 * liquid at a tilt of `rotation - angle`.
 */
export function stepSlosh(
  slosh: Slosh,
  velocity: number,
  ms: number,
  pouring = false,
): Slosh {
  const seconds = clamp(ms, 0, 40) / 1000,
    pull = pouring ? 0 : clamp(velocity * -0.00016, -0.2, 0.2),
    speed =
      slosh.speed + ((pull - slosh.angle) * 420 - slosh.speed * 11) * seconds,
    angle = clamp(slosh.angle + speed * seconds, -0.3, 0.3);
  return { angle: pouring ? angle * 0.8 ** (seconds * 60) : angle, speed };
}

/** The slosh is too small to see: the vial can be drawn at rest. */
export const sloshStill = ({ angle, speed }: Slosh) =>
  Math.abs(angle) < 0.012 && Math.abs(speed) < 0.12;
