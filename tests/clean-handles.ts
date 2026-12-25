// Random handles for integration suites. The server refuses a handle the
// offensive-words filter reads as a word (it also reads leetspeak, so a run
// of hex digits can spell one), which would fail a suite at random. Draw a
// new random value until every handle built from it passes.
import { randomBytes } from 'node:crypto';
import { isObjectionableHandle } from '../lib/social/moderation.ts';

/**
 * Hex of `bytes` random bytes for which every handle `handlesFor(hex)` returns
 * is acceptable to the filter.
 */
export function cleanHex(bytes: number, handlesFor: (hex: string) => string[]) {
  for (;;) {
    const hex = randomBytes(bytes).toString('hex');
    if (!handlesFor(hex).some(isObjectionableHandle)) return hex;
  }
}
