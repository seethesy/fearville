'use client';
/* Overflow regions need keyboard focus so their contents can be scrolled. */
/* eslint-disable jsx-a11y/no-noninteractive-tabindex */
import { useRef, type CSSProperties, type ReactNode } from 'react';
import type { BoardSize, Vial } from '@/lib/rite/types';
import { RITE_ART } from '@/lib/rite/art-assets';
import { vialDrawing } from '@/lib/rite/vial-art';
import { PaintedArt } from './painted';
import { VialArt, SUBSTANCES, LIQUIDS } from './laboratory';
import { usePour } from '@/hooks/use-glide';
import { SymbolArt } from './divination';

const [fiveSquares, sixSquares, sevenSquares] = RITE_ART.boards;
const ESCAPE_BOARDS = { 5: fiveSquares, 6: sixSquares, 7: sevenSquares };

/**
 * The painted Escape board: `size` squares a side, its gate on the carriage's
 * row. The rim differs by size, so the squares' place comes from the art index
 * and `.escape-board` (painted.css) fills exactly the painted squares.
 */
export function EscapeFrame({
  size = 6,
  children,
}: {
  size?: BoardSize;
  children: ReactNode;
}) {
  const { asset, canvas, play } = ESCAPE_BOARDS[size];
  return (
    <div
      className="escape-frame"
      data-size={size}
      style={
        {
          '--escape-rim': (play.x / canvas.width) * 100 + '%',
          '--escape-play': (play.width / canvas.width) * 100 + '%',
        } as CSSProperties
      }
    >
      <PaintedArt art={RITE_ART.surfaces[asset]} className="escape-frame-art" />
      {children}
    </div>
  );
}

export function LaboratoryShelves({
  vials,
  selected,
  disabled,
  onSelect,
  numbered = false,
  received,
}: {
  vials: Vial[];
  selected: string;
  disabled: boolean;
  onSelect: (vial: Vial) => void;
  numbered?: boolean;
  /** Marks the vial that just received a pour; `key` restarts the mark. */
  received?: { id: string; key: number };
}) {
  // A pour lifts the source vial and carries a drop to the target.
  const rooms = useRef<HTMLDivElement>(null);
  usePour(rooms, vials, LIQUIDS);
  return (
    <div className="lab-shelf-rooms" ref={rooms}>
      {Array.from({ length: Math.ceil(vials.length / 12) }, (_, batch) => (
        <section
          className="lab-viewport"
          aria-label="Laboratory shelves"
          tabIndex={0}
          key={batch}
        >
          <div className="lab-shelves lab-scene">
            {vials.slice(batch * 12, batch * 12 + 12).map((vial, index) => {
              const row = Math.floor(index / 6),
                col = index % 6;
              const portrait = RITE_ART.lab.portrait,
                landscape = RITE_ART.lab.landscape;
              return (
                <button
                  className={'vial ' + (selected === vial.id ? 'selected' : '')}
                  key={vial.id}
                  disabled={disabled}
                  aria-pressed={selected === vial.id}
                  data-vial={vial.id}
                  aria-label={`Vial ${batch * 12 + index + 1}${selected === vial.id ? ', selected source' : ''}: ${vial.layers.map((c) => `${['green', 'red', 'blue', 'purple', 'yellow', 'teal', 'pink', 'ink', 'orange', 'silver'][c]} ${SUBSTANCES[c]}`).join(', ') || 'empty'}`}
                  style={
                    {
                      '--vial-x': portrait.vialCenters[col] * 100 + '%',
                      '--vial-x-wide': landscape.vialCenters[col] * 100 + '%',
                      '--shelf-y': portrait.shelfBaselines[row] * 100 + '%',
                      '--shelf-y-wide':
                        landscape.shelfBaselines[row] * 100 + '%',
                      '--vial-baseline': vialDrawing(vial.shape).baseline / 60,
                    } as CSSProperties
                  }
                  onClick={() => onSelect(vial)}
                >
                  <VialArt vial={vial} selected={selected === vial.id} />
                  {received?.id === vial.id && (
                    <i className="vial-pour" key={received.key} />
                  )}
                  {numbered && <span>{batch * 12 + index + 1}</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export function OmensTablet({ omens }: { omens: number[][] }) {
  if (!omens.length) return null;
  return (
    <div className="omens-tablets">
      {Array.from({ length: Math.ceil(omens.length / 3) }, (_, batch) => (
        <div className="omens-tablet" key={batch}>
          <PaintedArt
            art={RITE_ART.surfaces['divination/omens-tablet']}
            className="omens-tablet-art"
          />
          <ol className="omen-bands" aria-label="Omen symbol sets">
            {omens.slice(batch * 3, batch * 3 + 3).map((set, row) => (
              <li
                className="omen-band"
                key={row}
                style={{ top: 23.5 + row * 26.5 + '%' }}
              >
                <span className="sr-only">Set {batch * 3 + row + 1}: </span>
                {set.map((symbol, col) => (
                  <span
                    className="omen-symbol"
                    key={col}
                    style={{ left: 23 + col * 27 + '%' }}
                  >
                    <SymbolArt symbol={symbol} />
                  </span>
                ))}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
