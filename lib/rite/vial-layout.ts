// Where the laboratory's vials stand: how many shelves a board uses, how big
// every vial is and where the room behind them goes, worked out from the
// field's own size. Lengths are CSS pixels in the field's coordinates.
import { RITE_ART } from './art-assets.ts';

/** One vial's glass. Every vial of a board is the same size. */
export type Glass = {
  width: number;
  height: number;
  /** The height of one unit of liquid, and how many units a vial holds. */
  unit: number;
  units: number;
};

/** From a vial's top edge down to its lip, and to a full vial's surface. */
export const VIAL_LIP = 3;
export const VIAL_NECK = 15;
/** From the bottom of the liquid down to the glass's bottom edge. */
export const VIAL_FOOT = 1.5;
/** A tap target is never narrower. */
export const TAP_WIDTH = 44;
/** A field at least this wide shows the landscape room. */
export const WIDE_FIELD = 640;

/** The smallest unit whose picture reads well; fewer shelves come first. */
const READABLE_UNIT = 17;
const LARGEST_UNIT = 42;
const SMALLEST_UNIT = 6;
const WIDEST_VIAL = 56;
/** Kept free above the top shelf's vials, for a cork or a lifted vial. */
const HEAD = 32;
/** The plank below the bottom shelf's vials. */
const END = 20;
/** The least and the usual most between one shelf and the vials under it. */
const SHELF_GAP = 48;
const WIDEST_GAP = 84;
const SIDE = 8;

export type SceneName = keyof typeof RITE_ART.lab;
export type ShelfLayout = {
  field: { width: number; height: number };
  glass: Glass;
  shelves: number;
  /** Each vial's top left corner, in the order of the board. */
  spots: { x: number; y: number }[];
  /** The tap target's box around a vial, from the vial's corner. */
  target: { x: number; y: number; width: number; height: number };
  /** The room, placed so that its painted shelves carry the vials. */
  scene: {
    name: SceneName;
    left: number;
    top: number;
    width: number;
    height: number;
  };
};

type Board = { count: number; units: number; width: number; height: number };
type Fit = { shelves: number; pitch: number; glass: Glass };

/** The biggest vials that fit when the board uses this many shelves. */
function fit({ count, units, width, height }: Board, shelves: number): Fit {
  const columns = Math.ceil(count / shelves);
  // Six narrow columns take the field's side margins for their tap targets.
  const side = Math.min(SIDE, Math.max(0, (width - columns * TAP_WIDTH) / 2));
  const pitch = (width - side * 2) / columns;
  const room = height - HEAD - END - (shelves - 1) * SHELF_GAP;
  const most = (room / shelves - VIAL_NECK - VIAL_FOOT) / units;
  const unit = Math.max(
    SMALLEST_UNIT,
    Math.floor(Math.min(LARGEST_UNIT, most) * 2) / 2,
  );
  return {
    shelves,
    pitch,
    glass: {
      width: Math.round(Math.min(WIDEST_VIAL, unit * 1.95, pitch * 0.74)),
      height: units * unit + VIAL_NECK + VIAL_FOOT,
      unit,
      units,
    },
  };
}

/**
 * Four vials to a shelf in a narrow field and six in a wide one. A field too
 * short to keep the liquids readable that way uses fewer, longer shelves, as
 * long as every vial keeps its tap target.
 */
function bestFit(board: Board): Fit {
  const usual = Math.min(3, Math.max(2, Math.ceil(board.count / 4)));
  const order = board.width >= WIDE_FIELD ? [2, 1] : [usual, 2, 1, 3];
  const fits = order
    .filter((shelves) => shelves <= Math.max(1, board.count))
    .map((shelves) => fit(board, shelves));
  const tappable = fits.filter(({ pitch }) => pitch >= TAP_WIDTH);
  const usable = tappable.length ? tappable : fits;
  return (
    usable.find(({ glass }) => glass.unit >= READABLE_UNIT) ??
    usable.reduce((a, b) => (b.glass.unit > a.glass.unit ? b : a))
  );
}

/**
 * The shelves' heights and the room behind them. The room is scaled until its
 * painted shelves are as far apart as the board's; shelves move apart where
 * the room would otherwise end inside the field.
 */
function placeShelves({ width, height }: Board, { shelves, glass }: Fit) {
  const name: SceneName =
    width >= WIDE_FIELD ? 'landscape' : shelves > 2 ? 'three' : 'two';
  const { shelfBaselines, ...art } = RITE_ART.lab[name];
  const first = shelfBaselines[0],
    step = shelfBaselines[1] - first;
  const free = height - HEAD - END - shelves * glass.height;
  const spread = shelves > 1 ? free / (shelves - 1) : free + SHELF_GAP;
  const place = (gap: number) => {
    const slack = Math.max(0, free - (shelves - 1) * gap);
    const top = HEAD + slack / 2,
      baseline = top + glass.height,
      sceneHeight = (glass.height + gap) / step;
    return { gap, top, sceneHeight, sceneTop: baseline - first * sceneHeight };
  };
  let placed = place(Math.min(WIDEST_GAP, Math.max(SHELF_GAP, spread)));
  while (
    placed.gap < spread &&
    (placed.sceneTop > 0 || placed.sceneTop + placed.sceneHeight < height)
  )
    placed = place(placed.gap + 4);
  // A portrait room keeps its carved sides in view; the landscape one is
  // cropped at the sides instead of squeezed.
  const natural = (placed.sceneHeight * art.width) / art.height;
  const sceneWidth = name === 'landscape' ? Math.max(width, natural) : width;
  return {
    top: placed.top,
    step: glass.height + placed.gap,
    scene: {
      name,
      left: (width - sceneWidth) / 2,
      top: placed.sceneTop,
      width: sceneWidth,
      height: placed.sceneHeight,
    },
  };
}

/** The whole board inside a field of this size, however many vials it has. */
export function shelfLayout(board: Board): ShelfLayout {
  const chosen = bestFit(board);
  const { shelves, glass } = chosen;
  const { top, step, scene } = placeShelves(board, chosen);
  const { count, width, height } = board;
  // As far apart as reads well, or as the fullest shelf allows.
  const apart = Math.max(TAP_WIDTH, glass.width * 2.05);
  const fullest = Math.ceil(count / shelves);
  const spots: ShelfLayout['spots'] = [];
  for (let shelf = 0; shelf < shelves; shelf++) {
    const onShelf =
      Math.floor(count / shelves) + (shelf < count % shelves ? 1 : 0);
    const spacing = Math.min((chosen.pitch * fullest) / onShelf, apart);
    for (let i = 0; i < onShelf; i++)
      spots.push({
        x: Math.round(
          width / 2 + (i - (onShelf - 1) / 2) * spacing - glass.width / 2,
        ),
        y: Math.round(top + shelf * step),
      });
  }
  const targetWidth = Math.min(
    Math.floor(chosen.pitch),
    Math.max(TAP_WIDTH, glass.width + 12),
  );
  return {
    field: { width, height },
    glass,
    shelves,
    spots,
    target: {
      x: (glass.width - targetWidth) / 2,
      y: -12,
      width: targetWidth,
      height: glass.height + 18,
    },
    scene,
  };
}
