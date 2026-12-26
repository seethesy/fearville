'use client';
import type { Piece } from '@/lib/rite/placing';
import { ActivityArt, CharacterArt } from '../art';

export function PieceArt({ piece }: { piece: Piece }) {
  return piece.kind === 'character' ? (
    <CharacterArt character={piece.value} />
  ) : (
    <ActivityArt activity={piece.value} />
  );
}
/** Names a piece for its glides, wherever it stands. */
export const pieceId = ({ kind, value }: Piece) => `${kind}-${value}`;
