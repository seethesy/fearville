'use client';
import type { Block } from '@/lib/rite/types';
import { SpriteArt } from './painted';
/** A block's picture. The red carriage also has a red line and a still glow. */
export function Wreckage({ block }: { block: Block }) {
  if (block.key)
    return (
      <span className="rite-wreckage rite-wreckage-key">
        <SpriteArt name="escape/carriage-h2" />
      </span>
    );
  const length = ['tree', 'brick', 'coach'].includes(block.kind) ? 3 : 2;
  return (
    <SpriteArt
      name={`escape/${block.kind}-${block.horiz ? 'h' : 'v'}${length}`}
      className="rite-wreckage"
    />
  );
}
