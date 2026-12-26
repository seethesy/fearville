// How the laboratory's pour sound follows the vial being filled. Its ring
// rises seven semitones from an empty vial to a full one. Each file
// (public/audio/sfx/rite.move.lab.<n>.mp3) is a pour of n units centred on
// the half-full level, so playing it faster or slower puts its ring where
// this pour's own levels are.

/** Semitones the ring rises from an empty vial to a full one. */
const RING_RISE = 7;
/** The most units a file covers; a vial of six gives at most five away. */
const LONGEST_POUR = 5;

/** A pour into a vial: units poured, units it held before, units it holds. */
export type PourLevel = { units: number; before: number; size: number };

/** Which file a pour plays and how fast (about 0.84 to 1.19). */
export function pourSound({ units, before, size }: PourLevel) {
  const centre = Math.min(1, Math.max(0, (before + units / 2) / size));
  return {
    variant: Math.min(LONGEST_POUR, Math.max(1, Math.round(units))),
    rate: 2 ** (((centre - 0.5) * RING_RISE) / 12),
  };
}
