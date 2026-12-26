'use client';
import type { CSSProperties, PointerEventHandler } from 'react';
import { X } from 'lucide-react';
import { RITE_ART } from '@/lib/rite/art-assets';
import { KILLING, LOCATIONS } from '@/lib/rite/grid/vocabulary';
import {
  pieceName,
  placeOf,
  samePiece,
  shortName,
  type Piece,
} from '@/lib/rite/placing';
import type { CaseScope, Triple } from '@/lib/rite/types';
import { PieceArt, pieceId } from './piece-art';
import type { PaintedImage } from '../art/painted';

const KINDS = ['character', 'activity'] as const;
const SLOT = { character: 'suspect', activity: 'activity' } as const;
const ROW = { character: 'Suspects', activity: 'Activities' } as const;

/** One picture of the whole street, lit at the places of the case. */
function scene(places: readonly number[]) {
  const name = `${places[0]}-${places.length}`;
  const surfaces = RITE_ART.surfaces as Record<string, PaintedImage>;
  const url = (art: PaintedImage) =>
    `image-set(url("${art.src}") 1x, url("${art.src2x ?? art.src}") 2x)`;
  return {
    '--street': url(surfaces[`case/street-${name}`]),
    '--street-wide': url(surfaces[`case/street-wide-${name}`]),
  } as CSSProperties;
}

export type Hold = (
  piece: Piece | null,
) => PointerEventHandler<HTMLButtonElement>;

/**
 * The street: every place side by side in one picture, and for each place in
 * the case its name, a round slot for a suspect and a square one for an
 * activity. A tap anywhere on a place is a tap on the place.
 */
export function CaseStreet({
  scope,
  placements,
  held,
  carried,
  over,
  locked,
  isRuledOut,
  onHold,
  onTap,
}: {
  scope: CaseScope;
  placements: Triple[];
  /** The piece picked up or carried, if any. */
  held: Piece | null;
  carried: Piece | null;
  over: number | null;
  locked: boolean;
  isRuledOut: (piece: Piece, place: number) => boolean;
  onHold: Hold;
  /** A tap on a place, on the piece in the tapped slot if there is one. */
  onTap: (place: number, piece: Piece | null) => void;
}) {
  return (
    <fieldset
      className="case-street"
      style={scene(scope.places)}
      data-held={held?.kind}
      data-ordered={scope.places.length > 3 || undefined}
    >
      <legend className="sr-only">The street, from west to east</legend>
      {LOCATIONS.map((name, place) => {
        if (!scope.places.includes(place))
          return <div className="case-place" key={name} />;
        const row = placements.find((entry) => entry.location === place);
        return (
          /* The slots inside are the buttons; the rest of the place only
             makes them easier to hit. */
          /* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */
          <div
            className="case-place"
            key={name}
            data-place={place}
            data-over={over === place || undefined}
            onClick={() => held && onTap(place, null)}
          >
            <b>{name}</b>
            {KINDS.map((kind) => {
              const value = row?.[kind] ?? -1;
              const piece = value < 0 ? null : { kind, value };
              const killing = kind === 'activity' && value === KILLING;
              const out =
                !piece && held?.kind === kind && isRuledOut(held, place);
              return (
                <button
                  type="button"
                  key={kind}
                  className="case-slot"
                  data-kind={kind}
                  data-full={!!piece || undefined}
                  data-scene={killing || undefined}
                  data-out={out || undefined}
                  data-away={samePiece(piece, carried) || undefined}
                  aria-disabled={locked || killing || undefined}
                  aria-label={`${name}, ${SLOT[kind]}, ${
                    killing
                      ? 'Killing, the scene of the crime'
                      : piece
                        ? pieceName(piece)
                        : `empty${out ? ', ruled out in your notes' : ''}`
                  }`}
                  onPointerDown={
                    piece && !locked
                      ? onHold(killing ? null : piece)
                      : undefined
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    onTap(place, piece);
                  }}
                >
                  {piece && (
                    <span
                      data-glide={killing ? undefined : pieceId(piece)}
                      data-glide-at={place}
                      data-glide-ring
                    >
                      <PieceArt piece={piece} />
                    </span>
                  )}
                  {out && <X aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        );
      })}
    </fieldset>
  );
}

/**
 * The pieces still to be placed: the suspects in one row, the activities in
 * the other. A placed piece leaves its room in the row empty.
 */
export function CaseRows({
  scope,
  placements,
  picked,
  carried,
  locked,
  onHold,
  onPick,
}: {
  scope: CaseScope;
  placements: Triple[];
  picked: Piece | null;
  carried: Piece | null;
  locked: boolean;
  onHold: Hold;
  onPick: (piece: Piece) => void;
}) {
  const pieces = {
    character: scope.suspects,
    activity: scope.activities.filter((id) => id !== KILLING),
  };
  return KINDS.map((kind) => (
    <fieldset className="case-row" key={kind}>
      <legend className="sr-only">{ROW[kind]}</legend>
      {pieces[kind].map((value) => {
        const piece: Piece = { kind, value };
        if (placeOf(placements, piece) >= 0) return <span key={value} />;
        return (
          <button
            type="button"
            key={value}
            className="case-piece"
            aria-pressed={samePiece(piece, picked)}
            aria-disabled={locked || undefined}
            aria-label={pieceName(piece)}
            data-away={samePiece(piece, carried) || undefined}
            onPointerDown={locked ? undefined : onHold(piece)}
            onClick={() => onPick(piece)}
          >
            <span data-glide={pieceId(piece)} data-glide-at="row">
              <PieceArt piece={piece} />
            </span>
            <small aria-hidden="true">{shortName(piece)}</small>
          </button>
        );
      })}
    </fieldset>
  ));
}
