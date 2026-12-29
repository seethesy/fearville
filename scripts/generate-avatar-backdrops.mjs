// Writes public/avatars/backdrops/<backdrop>-<color>.svg, the scenes behind the
// preset avatars, from the drawings in avatar-backdrops.mjs. Run:
// node --experimental-strip-types scripts/generate-avatar-backdrops.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  AVATAR_BACKDROPS,
  AVATAR_COLORS,
  backdropImage,
} from '../lib/game/avatars.ts';
import { backdropSvg } from './avatar-backdrops.mjs';

const root = new URL('../public', import.meta.url).pathname;
mkdirSync(`${root}/avatars/backdrops`, { recursive: true });
for (const backdrop of AVATAR_BACKDROPS)
  for (const color of AVATAR_COLORS)
    writeFileSync(
      root + backdropImage(backdrop, color.id),
      backdropSvg(backdrop, color),
    );
console.log(
  `Wrote ${AVATAR_BACKDROPS.length * AVATAR_COLORS.length} avatar backdrops.`,
);
