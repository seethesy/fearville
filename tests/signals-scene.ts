// The eight-seat example with its Librarian about to be told something, and
// a table that is divided about every player.
import { execute, nightChoiceTask } from '../lib/game/engine.ts';
import type { Projection } from '../lib/game/signals/graph.ts';
import {
  directorTurn,
  enableAutomatic,
  obligation,
} from '../lib/game/storyteller/director.ts';
import { organizedLanterns, seatId } from '../lib/game/storyteller/fixture.ts';

/** Every night choice of the example is in or has run out. */
export const WINDOW = 60_001;
export const DIVIDED: Projection = {
  version: 'controversy-1',
  night: 1,
  watermark: 'w1',
  audience: [],
  edges: [],
  controversies: Array.from({ length: 8 }, (_, i) => ({
    id: 'controversy:' + seatId(i + 1),
    subject: seatId(i + 1),
    support: 0.5,
    oppose: 0.5,
    heat: (i + 1) / 8,
  })),
  comparisons: [],
  acts: [],
};
export function librarian(secret = 'shadow') {
  let g = organizedLanterns();
  let d = enableAutomatic(g, secret);
  const detective = seatId(5);
  execute(
    g,
    { id: detective, host: false },
    {
      action: 'nightChoice',
      task: 'detective:' + detective,
      round: nightChoiceTask(g, detective)!.round,
      target: seatId(2),
      target2: seatId(4),
    },
    10,
  );
  for (let i = 0; i < 20; i++) {
    const o = obligation(g, WINDOW);
    if (o.kind === 'step' && o.key.endsWith('hoflibrarian:' + seatId(1)))
      return { g, d };
    ({ game: g, director: d } = directorTurn(g, d, i, WINDOW)!);
  }
  throw new Error('The Librarian was never due.');
}
