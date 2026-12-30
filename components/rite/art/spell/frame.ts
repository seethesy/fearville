import { calmBrew, type Brew } from './brew.ts';
import { ORDER, reveal, type Pen, type Picture } from './canvas.ts';
import { ORANGE, glow, keep, shadow } from './effects.ts';
import { made } from './canvas.ts';
import { clamp, TAU, type Point } from './math.ts';
import type { Pictures } from './pictures.ts';
import { BREW, POT, type Piece, type Table, type Tile } from './table.ts';

/** What the scene shows once every animation is over. */
export type Show = {
  /** The letters on the stones, in the order of the stones. */
  letters: string[];
  /** The stones of the word being spelled. */
  chosen: number[];
  finger: Point | null;
  /** The words that are known, by slot. */
  words: (string | undefined)[];
  /** Found, with a blank that has not been filled yet. */
  unwritten: Set<number>;
  /** Shown because the player gave up; never looks found. */
  gave: Set<number>;
  solved: boolean;
  /** The fire is out for good. */
  dead: boolean;
  /** Nothing has come out of the pot yet. */
  empty: boolean;
};

type Paint = (pen: Pen) => void;
/** Draws a picture through a mask; gets the picture of the lit side. */
type Mask = (pen: Pen, lit: Picture) => void;

/** How an animation changes one stone for this frame. */
export type StoneLook = {
  x?: number;
  y?: number;
  /** Another letter than the one it shows afterwards. */
  letter?: string;
  lit?: number;
  lift?: number;
  halo?: number;
  scale?: number;
  turn?: number;
  sink?: number;
  wet?: number;
  hide?: boolean;
  front?: number;
  mask?: Mask;
  draw?: Paint;
};
/** How an animation changes one tile for this frame. */
export type TileLook = {
  x?: number;
  y?: number;
  lit?: number;
  /** Its letter is in from an earlier word, or has landed in this frame. */
  in?: boolean;
  glow?: number;
  brighter?: number;
  flash?: number;
  scale?: number;
  squash?: number;
  turn?: number;
  height?: number;
  hide?: boolean;
  /** Drawn after the cauldron, not under it. */
  over?: boolean;
  /** How far a letter that was given up shows, from 0 to 1. */
  bone?: number;
  mask?: Mask;
};
/** A piece of the verse where it stands in this frame. */
export type Placed = Piece & { x: number; y: number; width: number };
export type WordLook = {
  wide: number;
  draw?: (pen: Pen, piece: Placed) => void;
};
export type RowLook = {
  each?: (pen: Pen, piece: Placed, row: Placed[]) => void;
  over?: (pen: Pen, row: Placed[]) => void;
};
export type NowLook = {
  text?: string;
  alpha?: number;
  hide?: boolean;
  letter?: (index: number) => {
    x?: number;
    y?: number;
    turn?: number;
    alpha?: number;
  };
};
type Layer = 'brew' | 'line' | 'paper' | 'rim' | 'over' | 'tiles';

export type Effects = {
  dark: number;
  /** The flames of the three candles, from 0 (out) to a little over 1. */
  candles: number[];
  brewLight: number;
  brew: Brew;
  stones: StoneLook[];
  tiles: Map<string, TileLook>;
  words: Map<number, WordLook>;
  rows: Map<number, RowLook>;
  paper: {
    hide?: boolean;
    y?: number;
    turn?: number;
    scale?: number;
    squash?: number;
    alpha?: number;
  };
  /** Bends the line into the nth chosen stone sideways. */
  bends: Map<number, (at: number) => number>;
  /** The rune that lights, by its place on the rim. */
  runes: number[];
  now: NowLook;
  camera: { y: number; scale: number };
  /** How far the Shuffle stone is pressed. */
  pressed: number;
};

/** One animation's word on its way: what was cast, and from which stones. */
export type Cast = {
  /** The number of the event, to tell what is newer. */
  no: number;
  word: string;
  stones: number[];
  slot?: number;
};

export class Frame {
  readonly fx: Effects;
  private readonly layers = new Map<Layer, Paint[]>();
  constructor(
    readonly show: Show,
    readonly table: Table,
    readonly pictures: Pictures,
    /** The number of the event that last took each stone. */
    private readonly takers: readonly number[] = [],
    /** Slots whose letters are still in the air. */
    readonly flying: ReadonlySet<number> = new Set(),
  ) {
    this.fx = {
      dark: show.dead ? 0.5 : 0,
      candles: show.dead ? [0, 0, 0] : [1, 1, 1],
      brewLight: show.dead ? 0 : 1,
      brew: { ...calmBrew(), cold: show.dead ? 1 : 0 },
      stones: table.stones.map(() => ({})),
      tiles: new Map(table.tiles.map(({ key }) => [key, {}])),
      words: new Map(),
      rows: new Map(),
      paper: {},
      bends: new Map(),
      runes: Array<number>(12).fill(0),
      now: {},
      camera: { y: 0, scale: 1 },
      pressed: 0,
    };
  }
  on(layer: Layer, paint: Paint) {
    const paints = this.layers.get(layer);
    if (paints) paints.push(paint);
    else this.layers.set(layer, [paint]);
  }
  run(layer: Layer, pen: Pen) {
    for (const paint of this.layers.get(layer) ?? []) {
      pen.save();
      paint(pen);
      pen.restore();
    }
  }
  /** A stone as the event `no` may change it. One that was chosen again since
   * belongs to the newer event, and what the older one says is dropped. */
  stone(index: number, no: number): StoneLook {
    return (this.takers[index] ?? 0) > no ? {} : this.fx.stones[index];
  }
  tile({ key }: Tile): TileLook {
    return this.fx.tiles.get(key)!;
  }
  row(index: number): RowLook {
    let row = this.fx.rows.get(index);
    if (!row) this.fx.rows.set(index, (row = {}));
    return row;
  }
  found(slot: number) {
    return !!this.show.words[slot] && !this.show.gave.has(slot);
  }
  /** Whether a word other than `slot` has already put its letter here. */
  litBefore({ words }: Tile, slot: number) {
    return words.some(
      (word) =>
        word.slot !== slot &&
        this.found(word.slot) &&
        !this.flying.has(word.slot),
    );
  }
  letterOf({ given, words }: Tile) {
    if (given) return given;
    for (const { slot, at } of words) {
      const word = this.show.words[slot];
      if (word) return word[at];
    }
    return undefined;
  }
  ripple(
    x: number,
    y: number,
    t: number,
    { strength = 1, life = 0.95, speed = 0.95, from = 0.12 } = {},
  ) {
    if (t <= 0 || t >= life) return;
    this.fx.brew.ripples.push([
      (x - BREW.x) / BREW.across,
      (y - BREW.y) / BREW.down,
      from + speed * t * (1 - (0.25 * t) / life),
      strength * (1 - t / life) ** 1.4,
    ]);
  }
}

// ── A stone in the brew ─────────────────────────────────────────────────────
const underGlow = () =>
  keep('under', () =>
    made(120, 120, (pen) => {
      const light = pen.createRadialGradient(60, 62, 0, 60, 62, 60);
      light.addColorStop(0, '#1a0501cc');
      light.addColorStop(0.56, '#1a0501bb');
      light.addColorStop(0.68, '#1a050144');
      light.addColorStop(0.73, '#ffa04a77');
      light.addColorStop(0.85, '#ff7a1a00');
      pen.fillStyle = light;
      pen.fillRect(0, 0, 120, 120);
    }),
  );
const litHalo = () =>
  keep('halo', () =>
    made(140, 140, (pen) => {
      const light = pen.createRadialGradient(70, 70, 0, 70, 70, 70);
      light.addColorStop(0, '#ffc27a');
      light.addColorStop(0.49, '#ffc27a');
      light.addColorStop(0.56, '#ff9433cc');
      light.addColorStop(0.7, '#ff6a0055');
      light.addColorStop(1, '#ff6a0000');
      pen.fillStyle = light;
      pen.fillRect(0, 0, 140, 140);
    }),
  );

/** A picture as bright as the room is where it lies. */
export function lay(
  pen: Pen,
  picture: Picture,
  [x, y, width, height]: [number, number, number, number],
  light = 1,
) {
  if (light >= 1 || !picture.night) {
    pen.drawImage(picture, x, y, width, height);
    return;
  }
  const before = pen.globalAlpha;
  pen.drawImage(picture.night, x, y, width, height);
  pen.globalAlpha = before * light;
  pen.drawImage(picture, x, y, width, height);
  pen.globalAlpha = before;
}
const STONE: [number, number, number, number] = [-45, -45, 90, 90];
/** How high a chosen stone rests. */
export const RESTING = 0.35;

function stoneFace(
  pen: Pen,
  frame: Frame,
  letter: string,
  look: StoneLook,
  lit: number,
  light: number,
) {
  const { pictures } = frame;
  const cold = pictures.of(letter ? `stone-${letter}` : 'stone-blank');
  if (look.mask) {
    lay(pen, cold, STONE, light);
    look.mask(pen, pictures.of(`stone-${letter}-lit`));
  } else {
    if (lit < 1) lay(pen, cold, STONE, light);
    if (lit > 0 && letter) {
      const before = pen.globalAlpha;
      pen.globalAlpha = before * lit;
      lay(pen, pictures.of(`stone-${letter}-lit`), STONE, light);
      pen.globalAlpha = before;
    }
  }
  if (look.wet) {
    pen.save();
    pen.globalCompositeOperation = 'source-atop';
    pen.fillStyle = `rgba(20,6,2,${look.wet * 0.6})`;
    pen.fillRect(...STONE);
    pen.restore();
  }
  look.draw?.(pen);
}

export function drawStone(
  pen: Pen,
  frame: Frame,
  index: number,
  lightAt: (x: number, y: number) => number,
  scratch: (width: number, height: number) => [HTMLCanvasElement, Pen],
  ratio: number,
) {
  const { fx, show, table } = frame;
  const look = fx.stones[index];
  if (look.hide) return;
  const [atX, atY] = table.stones[index];
  const x = atX + (look.x ?? 0);
  const y = atY + (look.y ?? 0);
  const light = lightAt(x, y);
  const chosen = show.solved || show.chosen.includes(index);
  const lit = look.lit ?? (chosen ? 1 : 0);
  const lift = look.lift ?? RESTING * lit;
  const size = table.stone * (look.scale ?? 1) * (1 + 0.1 * lift);
  const sink = look.sink ?? 0;
  const letter = look.letter ?? show.letters[index];
  if (sink >= 0.98) return;
  pen.save();
  const alpha = pen.globalAlpha;
  const dry = 1 - sink;
  pen.globalAlpha =
    alpha * (1 - lit * 0.7) * dry * (1 - 0.85 * clamp(fx.brew.cold));
  const under = 112 * size * Math.sqrt(dry);
  pen.drawImage(underGlow(), x - under / 2, y - under / 2 + 1, under, under);
  if (lift > 0) {
    pen.globalAlpha = alpha * 0.55 * clamp(lift * 1.6) * dry;
    const wide = 80 * table.stone * (1 + 0.06 * lift);
    pen.drawImage(
      shadow(),
      x - wide / 2 + lift * 2,
      y - wide / 2 + 3 + lift * 7,
      wide,
      wide,
    );
  }
  const halo = look.halo ?? lit;
  if (halo > 0) {
    pen.globalAlpha = alpha * clamp(halo) * dry;
    const wide = 118 * size * (1 + 0.12 * Math.max(0, halo - 1));
    pen.drawImage(litHalo(), x - wide / 2, y - wide / 2 - lift * 6, wide, wide);
  }
  pen.globalAlpha = alpha;
  pen.translate(x, y - lift * 7);
  pen.rotate(look.turn ?? 0);
  pen.scale(size, size);
  if (sink > 0 || look.wet) {
    const side = Math.ceil(90 * ratio);
    const [face, on] = scratch(side, side);
    on.scale(ratio, ratio);
    on.translate(45, 45);
    stoneFace(on, frame, letter, look, lit, light);
    if (sink > 0)
      reveal(
        pen,
        face,
        STONE,
        ORDER.disc(),
        (0.8 * Math.sqrt(1 - sink)) / 1.16,
        { soft: 0.05, edge: 0.12, color: '#ff6a10', strength: 0.38 },
      );
    else pen.drawImage(face, ...STONE);
  } else stoneFace(pen, frame, letter, look, lit, light);
  pen.restore();
}

/** Light rings and drops around the pot use the ring's own middle. */
export const potGlow = (pen: Pen, radius: number, alpha: number) =>
  glow(pen, POT[0], POT[1], radius, ORANGE, alpha);
export const circle = (pen: Pen, x: number, y: number, radius: number) => {
  pen.beginPath();
  pen.arc(x, y, radius, 0, TAU);
};
