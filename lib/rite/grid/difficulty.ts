import { allAnswers } from './solver.ts';
// ---------------------------------------------------------------------------
// Difficulty: how a solver that reasons one clue at a time on the grid fares
// ---------------------------------------------------------------------------
// The knowledge state is the three cross-off grids (character-location,
// character-activity, location-activity). Each round, every clue is combined
// with the current grids alone, and any pairing impossible under that clue is
// crossed off. Easy puzzles fall to a few rounds of this; hard ones need many
// rounds, or stall entirely and demand combining several clues at once. A step
// is one clue that crosses something off in one round.
export function difficulty(clueBits: Uint32Array[], within = allAnswers()) {
  const { cells, words, worlds } = within;
  const total = worlds.length,
    size = cells.length / total,
    pairs = size * within.scope.suspects.length;
  let marks = new Uint8Array(pairs).fill(1); // 1 = still possible
  let rounds = 0,
    steps = 0,
    stalled = false;
  for (;;) {
    const grid = new Uint32Array(words);
    let alive = 0;
    for (let i = 0; i < total; i++) {
      let ok = true;
      for (let k = i * size; k < (i + 1) * size; k++)
        if (!marks[cells[k]]) {
          ok = false;
          break;
        }
      if (ok) {
        grid[i >>> 5] |= 1 << (i & 31);
        alive++;
      }
    }
    if (alive === 1) break;
    const next = marks.slice();
    for (const c of clueBits) {
      const seen = new Uint8Array(pairs);
      for (let j = 0; j < words; j++) {
        let v = grid[j] & c[j];
        while (v) {
          const b = 31 - Math.clz32(v & -v);
          v &= v - 1;
          const i = (j << 5) + b;
          for (let k = i * size; k < (i + 1) * size; k++) seen[cells[k]] = 1;
        }
      }
      let news = false;
      for (let k = 0; k < pairs; k++)
        if (!seen[k]) {
          news ||= marks[k] === 1;
          next[k] = 0;
        }
      if (news) steps++;
    }
    if (next.every((v, k) => v === marks[k])) {
      stalled = true;
      break;
    }
    marks = next;
    rounds++;
  }
  return { rounds, steps, stalled };
}
