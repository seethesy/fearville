'use client';
import type { CSSProperties, ReactNode } from 'react';
import type { BoardSize } from '@/lib/rite/types';
import { RITE_ART } from '@/lib/rite/art-assets';
import { PaintedArt } from './painted';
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
