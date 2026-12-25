'use client';
import type { ReactNode } from 'react';
import { RITE_ART } from '@/lib/rite/art-assets';
import { PaintedArt } from './painted';
import { SymbolArt } from './divination';

export function EscapeFrame({ children }: { children: ReactNode }) {
  return (
    <div className="escape-frame">
      <PaintedArt
        art={RITE_ART.surfaces['escape/board-6x6']}
        className="escape-frame-art"
      />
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
