'use client';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent as Press,
  type RefObject,
} from 'react';
import type { Piece } from '@/lib/rite/placing';
import type { LetGo } from '@/hooks/use-glide';
import { pieceId } from './piece-art';

/** A finger that moves less than this has tapped. */
const DRAG_FROM = 7;
/** The carried piece is drawn above the finger, not under it. */
const ABOVE = 19;

type Carried = { piece: Piece; x: number; y: number };

/**
 * Carrying a piece with a finger or a mouse, over the whole page: the picture
 * that follows (`ghostRef`), the place under it (`over`) and where it is let go.
 * A press that does not move stays a tap, which the piece's own button takes.
 */
export function useCarry({
  letGoRef,
  onLift,
  onDrop,
  onStuck,
}: {
  /** Told where the picture was let go: the piece glides on from there. */
  letGoRef: RefObject<LetGo | null>;
  onLift: () => void;
  /** `place` is null away from the street. */
  onDrop: (piece: Piece, place: number | null) => void;
  /** Something that cannot be moved was dragged. */
  onStuck: () => void;
}) {
  const [carried, setCarried] = useState<Carried | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const press = useRef<{
    piece: Piece | null;
    pointer: number;
    x: number;
    y: number;
    lifted: boolean;
  } | null>(null);
  // The click that some browsers send after a drag is not a tap.
  const dragged = useRef(false);

  const placeAt = (event: PointerEvent) => {
    const place = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-place]')?.dataset.place;
    return place === undefined ? null : Number(place);
  };
  const move = useEffectEvent((event: PointerEvent) => {
    const held = press.current;
    if (!held || event.pointerId !== held.pointer) return;
    const { clientX: x, clientY: y } = event;
    if (!held.lifted) {
      if (Math.hypot(x - held.x, y - held.y) < DRAG_FROM) return;
      dragged.current = true;
      if (!held.piece) {
        press.current = null;
        onStuck();
        return;
      }
      held.lifted = true;
      setCarried({ piece: held.piece, x, y: y - ABOVE });
      onLift();
    }
    if (ghostRef.current)
      ghostRef.current.style.transform = `translate(${x}px, ${y - ABOVE}px)`;
    setOver(placeAt(event));
  });
  const end = useEffectEvent((event: PointerEvent) => {
    const held = press.current;
    if (!held || event.pointerId !== held.pointer) return;
    press.current = null;
    if (!held.lifted || !held.piece) return;
    letGoRef.current = {
      id: pieceId(held.piece),
      x: event.clientX,
      y: event.clientY - ABOVE,
    };
    setCarried(null);
    setOver(null);
    // A drag that the browser took away changes nothing.
    if (event.type === 'pointerup') onDrop(held.piece, placeAt(event));
  });
  useEffect(() => {
    // A new press: a tap after a drag that sent no click is a tap again.
    const pressed = () => {
      dragged.current = false;
    };
    const moved = (event: PointerEvent) => move(event);
    const ended = (event: PointerEvent) => end(event);
    window.addEventListener('pointerdown', pressed, true);
    window.addEventListener('pointermove', moved);
    window.addEventListener('pointerup', ended);
    window.addEventListener('pointercancel', ended);
    return () => {
      window.removeEventListener('pointerdown', pressed, true);
      window.removeEventListener('pointermove', moved);
      window.removeEventListener('pointerup', ended);
      window.removeEventListener('pointercancel', ended);
    };
  }, []);

  return {
    carried,
    over,
    ghostRef,
    /** Takes hold of a piece, or of something that cannot move (null). */
    hold: (piece: Piece | null) => (event: Press) => {
      if (press.current || event.button !== 0) return;
      press.current = {
        piece,
        pointer: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        lifted: false,
      };
    },
    /** Whether a click only ends a drag. A key press has no such click. */
    endsDrag: (event: { detail: number }) =>
      event.detail > 0 && dragged.current,
  };
}
