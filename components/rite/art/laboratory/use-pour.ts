'use client';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Vial } from '@/lib/rite/types';
import {
  labSolved,
  pour,
  vialLocked,
  vialUnits,
  type Pour,
} from '@/lib/rite/lab';
import { pourBetween } from '@/lib/rite/motion';
import type { ShelfLayout } from '@/lib/rite/vial-layout';
import { sameShelves } from '@/lib/rite/vials';
import { catchingUp, prefersReducedMotion } from '@/lib/motion';
import { createPourSounds } from '../../pour-sounds';
import { fillSparks, playPour, type PlayingPour } from './pour';
import type { Shelf } from './shelf';

type PourOptions = {
  field: RefObject<HTMLElement | null>;
  shelf: RefObject<Shelf | null>;
  layout: ShelfLayout & { measured: boolean };
  vials: Vial[];
  selected: string;
  /** The pour this device just made and has not shown yet (`useVialTaps`). */
  takePour: () => Pour | null;
  /** Also plays, without sound, a pour that someone else made. */
  watching: boolean;
  /** Called with the vials once they stand still as they are now. */
  onRest?: (vials: Vial[]) => void;
};

/**
 * Plays each pour on the shelves when `vials` changes by one, and its sounds
 * on the device that made it. The server's echo of a pour the player already
 * sees changes nothing, so neither plays again. The next pour never waits:
 * it, or picking one of the two vials, finishes the last one at once. A
 * change that is no new pour (an undo, a reset, a pour the server refused)
 * shows at once and stops whatever plays. Under Reduce motion the liquid
 * moves at once and the sounds still play. Runs after `useShelf`.
 */
export function usePour(options: PourOptions) {
  const last = useRef<{ vials: Vial[]; before: Vial[] | null } | null>(null);
  const playing = useRef<PlayingPour | null>(null);
  const stopSparks = useRef<(() => void) | null>(null);
  const sounds = useRef<ReturnType<typeof createPourSounds>>(null);
  const rest = useRef(options.onRest);
  useLayoutEffect(() => {
    rest.current = options.onRest;
    const { vials, takePour, selected } = options;
    const known = last.current;
    if (!known) {
      last.current = { vials, before: null };
      rest.current?.(vials);
      return;
    }
    const current = playing.current;
    if (sameShelves(known.vials, vials)) {
      if (selected && (current?.from === selected || current?.to === selected))
        current.finish();
      return;
    }
    const own = takePour();
    last.current = { vials, before: known.vials };
    const change = newPour(known, vials, own, options.watching);
    if (!change) {
      current?.cancel();
      playing.current = null;
      stopSparks.current?.();
      sounds.current?.stop();
      rest.current?.(vials);
      return;
    }
    current?.finish();
    sounds.current ??= createPourSounds();
    playing.current = show(options, change, known.vials, {
      sounds: change.own ? sounds.current : null,
      sparks: (stop) => {
        stopSparks.current = stop;
      },
      home: () => {
        playing.current = null;
        rest.current?.(vials);
      },
    });
  });
  useEffect(
    () => () => {
      playing.current?.cancel();
      playing.current = null;
      sounds.current?.stop();
      last.current = null;
    },
    [],
  );
}

type NewPour = Pour & { own: boolean };

/** The pour that turned the last shelves into these, or null for any other
 * change. Shelves that go back to how they were are an undone pour. */
function newPour(
  known: { vials: Vial[]; before: Vial[] | null },
  vials: Vial[],
  made: Pour | null,
  watching: boolean,
): NewPour | null {
  const between = pourBetween(known.vials, vials);
  if (!between) return null;
  const { from, to } = between;
  if (made?.from === from && made.to === to) return { from, to, own: true };
  if (!watching || (known.before && sameShelves(known.before, vials)))
    return null;
  const after = pour(known.vials, { from, to });
  return after && sameShelves(after, vials) ? { from, to, own: false } : null;
}

function show(
  { field, shelf, layout, vials }: PourOptions,
  { from, to, own }: NewPour,
  before: Vial[],
  {
    sounds,
    sparks,
    home,
  }: {
    /** Null on a device that only watches. */
    sounds: ReturnType<typeof createPourSounds> | null;
    /** Given how to stop the sparks of a vial that filled. */
    sparks: (stop: () => void) => void;
    home: () => void;
  },
): PlayingPour | null {
  const at = (id: string) => {
    const index = before.findIndex((vial) => vial.id === id);
    return { id, index, layers: before[index].layers };
  };
  const source = at(from),
    target = at(to),
    filled = vials.find((vial) => vial.id === to)!;
  const units = filled.layers.length - target.layers.length;
  const sound = () =>
    sounds?.pour({
      units,
      before: target.layers.length,
      size: vialUnits(filled),
    });
  const locks = vialLocked(filled);
  // The solved sound takes the place of the last vial's own.
  const lock = () => {
    if (locks && !labSolved(vials)) sounds?.fill();
  };
  const root = field.current,
    drawing = shelf.current;
  if (
    !root ||
    !drawing ||
    !layout.measured ||
    prefersReducedMotion() ||
    (!own && catchingUp())
  ) {
    sound();
    lock();
    home();
    return null;
  }
  const calm = !!root.closest('.cosmetic-motion-off');
  root.dataset.pouring = `${from} ${to}`;
  const scene = {
    layout,
    from: source,
    to: target,
    units,
    lift: liftOf(root, from),
  };
  const play = playPour(drawing, scene, {
    sound,
    landed() {
      lock();
      if (!locks) return;
      drawing.filled(to);
      if (!calm)
        sparks(
          drawing.play(
            fillSparks(
              layout.spots[target.index],
              layout.glass,
              filled.layers[0],
            ),
          ),
        );
    },
    home() {
      delete root.dataset.pouring;
      home();
    },
  });
  return {
    ...play,
    cancel() {
      delete root.dataset.pouring;
      play.cancel();
    },
  };
}

/** How far a picked vial's button stands above its place right now. */
function liftOf(root: HTMLElement, id: string) {
  const button = root.querySelector(`[data-vial="${CSS.escape(id)}"]`);
  if (!button) return 0;
  const { transform } = getComputedStyle(button);
  return transform === 'none' ? 0 : Math.max(0, -new DOMMatrix(transform).f);
}
