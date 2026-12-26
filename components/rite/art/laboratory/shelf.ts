// The laboratory shelf's picture: every vial of a board on one canvas, drawn
// again only when something changes and frame by frame only while something
// moves. No React here; `useShelf` (use-shelf.ts) owns one per board.
import { VIAL_LIP, type ShelfLayout } from '@/lib/rite/vial-layout';
import { drawFullVial, drawPuff } from './full-vial';
import type { VialRow } from '@/lib/rite/pour-motion';
import { drawVial, wholeRows, type GlassOutline } from './glass';
import { onLiquidPicture } from './liquids';

/** The canvas reaches this far above the field, for what rises off a vial. */
export const SHELF_OVERHANG = 70;
/** And this far to each side, for a tipped vial near the edge. */
export const SHELF_MARGIN = 12;
/** The swirling light needs no more than this many frames a second. */
const SWIRL_RATE = 30;

export type ShelfVial = {
  id: string;
  /** Its liquids, bottom first. */
  layers: readonly number[];
  /** Full of one liquid: corked and lit. */
  locked: boolean;
  outline: GlassOutline;
  /** An arrow over the vial: `out` to pour from it, `in` to pour into it. */
  arrow?: 'out' | 'in';
};
export type ShelfView = {
  layout: ShelfLayout;
  vials: readonly ShelfVial[];
  /** Shows every light at rest. */
  still: boolean;
};

/** How a vial that takes part in a movement looks while it lasts. */
export type VialPose =
  /** Off its shelf: only a faint shadow stays. */
  | 'away'
  | {
      rows: readonly VialRow[];
      tilt?: number;
      /** Draws between the liquid and the glass, in the vial's coordinates. */
      inside?: (ctx: CanvasRenderingContext2D) => void;
    };
/**
 * A movement played over the shelf, such as a pour. While it runs, the
 * drawing shows the vials it names as it says and the others at rest.
 */
export type ShelfMovement = {
  /** Moves on to `now` (`performance.now()`); false once it is over. */
  step(now: number): boolean;
  /** How this vial looks at the moment, or nothing when it takes no part. */
  pose(id: string): VialPose | undefined;
  /** Draws over every vial, in the field's coordinates. */
  over?(ctx: CanvasRenderingContext2D, layout: ShelfLayout): void;
};

export type Shelf = {
  /** Shows a board; vials that are already full show their cork at once. */
  show(view: ShelfView): void;
  /** Plays a movement from this moment on; returns how to stop it. */
  play(movement: ShelfMovement): () => void;
  /** Says when a vial filled, so that its cork drops in from then on. */
  filled(id: string, at?: number): void;
  /** Draws again, following any vial's button that moves. */
  wake(): void;
  /** Stops every frame while nobody can see the shelf. */
  setVisible(visible: boolean): void;
  destroy(): void;
};

/** `root` holds the vials' buttons, each marked `data-vial`. */
export function createShelf(
  canvas: HTMLCanvasElement,
  root: HTMLElement,
): Shelf {
  const ctx = canvas.getContext('2d')!;
  const filledAt = new Map<string, number>();
  const resting = new Map<string, HTMLCanvasElement>();
  let view: ShelfView | null = null,
    size = '',
    density = 1,
    movements: ShelfMovement[] = [],
    painting = false,
    visible = true,
    frame = 0,
    painted = 0,
    /** Whether the last frame left only slow light moving. */
    slow = false;

  const wake = () => {
    slow = false;
    if (!frame && visible && view) frame = requestAnimationFrame(tick);
  };
  const tick = (now: number) => {
    frame = 0;
    if (slow && now - painted < 1000 / SWIRL_RATE - 2) {
      frame = requestAnimationFrame(tick);
      return;
    }
    paint(now);
  };

  /** Sizes the canvas for the screen's pixels; kept pictures go with it. */
  const resize = ({ field, glass }: ShelfLayout) => {
    density = Math.min(3, window.devicePixelRatio || 1);
    const next = [
      field.width,
      field.height,
      glass.width,
      glass.height,
      glass.unit,
      density,
    ].join();
    if (next === size) return;
    size = next;
    resting.clear();
    canvas.width = Math.round((field.width + 2 * SHELF_MARGIN) * density);
    canvas.height = Math.round((field.height + SHELF_OVERHANG) * density);
  };

  /** A vial at rest is drawn once and reused. */
  const restingVial = (vial: ShelfVial, { glass }: ShelfLayout) => {
    const key = `${vial.layers.join()}:${vial.outline}`;
    let copy = resting.get(key);
    if (copy) return copy;
    copy = document.createElement('canvas');
    copy.width = Math.ceil((glass.width + 12) * density);
    copy.height = Math.ceil((glass.height + 12) * density);
    const own = copy.getContext('2d')!;
    own.scale(density, density);
    own.translate(6, 6);
    drawVial(own, glass, wholeRows(vial.layers), { outline: vial.outline });
    if (resting.size > 60) resting.clear();
    resting.set(key, copy);
    return copy;
  };

  /**
   * Moves the drawing to where the vial's button is (lifted, nudged or tipped
   * by its own transform). Returns how far up it stands and if it still moves.
   */
  const followButton = (id: string, { glass, target }: ShelfLayout) => {
    const button = root.querySelector(`[data-vial="${CSS.escape(id)}"]`);
    if (!button) return { lift: 0, moving: false };
    const moving = !!button.getAnimations?.().length;
    const { transform } = getComputedStyle(button);
    if (transform === 'none') return { lift: 0, moving };
    const { a, b, c, d, e, f } = new DOMMatrix(transform);
    // A button turns about the middle of its own box.
    const x = target.x + target.width / 2,
      y = target.y + target.height / 2;
    ctx.translate(x, y);
    ctx.transform(a, b, c, d, e, f);
    ctx.translate(-x, -y);
    return { lift: Math.min(glass.height, Math.max(0, -f)), moving };
  };

  const drawShadow = (
    x: number,
    y: number,
    { glass }: ShelfLayout,
    strength: number,
  ) =>
    drawPuff(
      ctx,
      '#000000',
      x + glass.width / 2,
      y + glass.height + 0.5,
      glass.width * 0.72,
      7.5,
      0.75 * strength,
    );

  /** One vial in its place. Returns whether it is still moving, and how. */
  const paintVial = (
    vial: ShelfVial,
    index: number,
    { layout, still }: ShelfView,
    now: number,
  ): 'still' | 'swirling' | 'moving' => {
    const { x, y } = layout.spots[index];
    const { glass } = layout;
    const pose = movements.map((m) => m.pose(vial.id)).find(Boolean);
    if (pose === 'away') {
      drawShadow(x, y, layout, 0.35);
      return 'still';
    }
    // The button's transform is read before the shadow is drawn under it.
    ctx.save();
    ctx.translate(x, y);
    const base = ctx.getTransform();
    const { lift, moving } = followButton(vial.id, layout);
    const placed = ctx.getTransform();
    ctx.setTransform(base);
    drawShadow(0, 0, layout, Math.max(0, 1 - lift / 30));
    ctx.setTransform(placed);
    const lit = !pose && vial.locked;
    if (pose) drawVial(ctx, glass, pose.rows, pose);
    else if (lit)
      drawFullVial(ctx, glass, vial.layers[0], {
        seconds: still ? null : now / 1000 + index * 1.7,
        age: (now - (filledAt.get(vial.id) ?? -Infinity)) / 1000,
      });
    else
      ctx.drawImage(
        restingVial(vial, layout),
        -6,
        -6,
        Math.ceil((glass.width + 12) * density) / density,
        Math.ceil((glass.height + 12) * density) / density,
      );
    if (vial.arrow) drawArrow(ctx, glass.width / 2, vial.arrow);
    ctx.restore();
    if (moving) return 'moving';
    if (!lit || still) return 'still';
    // The cork going in plays at the full frame rate, the light after it not.
    return now - (filledAt.get(vial.id) ?? -Infinity) < 1100
      ? 'moving'
      : 'swirling';
  };

  const paint = (now: number) => {
    if (!view) return;
    painted = now;
    painting = true;
    const { layout } = view;
    resize(layout);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(
      density,
      0,
      0,
      density,
      SHELF_MARGIN * density,
      SHELF_OVERHANG * density,
    );
    // A step may start another movement, which plays from the next frame on.
    const running = movements;
    movements = [];
    const left = running.filter((movement) => movement.step(now));
    movements = [...left, ...movements];
    const states = view.vials.map((vial, i) => paintVial(vial, i, view!, now));
    for (const movement of movements) {
      ctx.save();
      movement.over?.(ctx, layout);
      ctx.restore();
    }
    slow = !movements.length && !states.includes('moving');
    painting = false;
    if (!frame && visible && (!slow || states.includes('swirling')))
      frame = requestAnimationFrame(tick);
  };

  const stopWaiting = onLiquidPicture(() => {
    resting.clear();
    wake();
  });

  return {
    show(next) {
      view = next;
      const full = new Set(next.vials.filter((v) => v.locked).map((v) => v.id));
      for (const id of filledAt.keys()) if (!full.has(id)) filledAt.delete(id);
      // Drawn before the browser paints, so a change never shows a frame late.
      paint(performance.now());
    },
    play(movement) {
      movements.push(movement);
      // Drawn at once, so the shelf never shows a frame without it.
      if (painting) wake();
      else paint(performance.now());
      return () => {
        movements = movements.filter((entry) => entry !== movement);
        wake();
      };
    },
    filled(id, at = performance.now()) {
      filledAt.set(id, at);
      wake();
    },
    wake,
    setVisible(next) {
      visible = next;
      if (next) return wake();
      cancelAnimationFrame(frame);
      frame = 0;
    },
    destroy() {
      stopWaiting();
      cancelAnimationFrame(frame);
      frame = 0;
      view = null;
    },
  };
}

/** Points at a hinted vial: up out of the source, down into the target. */
function drawArrow(
  ctx: CanvasRenderingContext2D,
  middle: number,
  way: 'out' | 'in',
) {
  const tip = way === 'out' ? -23 : -7,
    tail = way === 'out' ? -7 : -23,
    neck = (tip + tail) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(middle, tip);
  ctx.lineTo(middle + 9, neck);
  ctx.lineTo(middle + 3.5, neck);
  ctx.lineTo(middle + 3.5, tail);
  ctx.lineTo(middle - 3.5, tail);
  ctx.lineTo(middle - 3.5, neck);
  ctx.lineTo(middle - 9, neck);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0b0f10';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#ffd97a';
  ctx.fill();
  ctx.restore();
}

/** Turns the drawing so that `pivot`, in a vial's coordinates, is at `at`. */
export function placeTurned(
  ctx: CanvasRenderingContext2D,
  at: { x: number; y: number },
  rotation: number,
  pivot: { x: number; y: number } = { x: 0, y: VIAL_LIP },
) {
  ctx.translate(at.x, at.y);
  ctx.rotate(rotation);
  ctx.translate(-pivot.x, -pivot.y);
}
