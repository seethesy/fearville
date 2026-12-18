import {
  TEAM_ORDER,
  TEAM_NAMES,
  playerRange,
  scriptRoles,
  fitsTable,
  dealShortage,
  setupCounts,
  cursedCount,
  isCelestialsScript,
  role,
  type Game,
} from './types.ts';
import { CHARGED, chargeName } from './hof/shared.ts';

// A saved seed makes previews and confirmation deal exactly the same roles.
// The engine rotates it only when a deal is committed to the saved game.
function seededShuffle(g: Game) {
  let seed = 2166136261;
  for (const char of g.assignmentSeed ?? g.players.map((p) => p.id).join(''))
    seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  function random() {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  }
  return function shuffle<T>(items: T[]): T[] {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };
}

// "Randomly assign roles". Divine Celestials (both versions) keeps its random
// deal (it has no role set yet). In Horrors of Fearville no server action
// makes up a role set or places one: the Storyteller chooses a preset, their
// own role set or the browser's Randomize, then places each role. An explicit
// `roles` list (sent by older clients) is still shuffled onto the seats.
export function assignRandomRoles(g: Game, requested?: unknown): string {
  const configured = setupCounts(g);
  if (
    !configured ||
    TEAM_ORDER.reduce((total, team) => total + configured[team], 0) !==
      g.players.length
  )
    throw Error(
      `Join ${playerRange(g.script)} players before assigning roles.`,
    );
  const shuffle = seededShuffle(g);
  if (isCelestialsScript(g.script)) return assignHof(g, requested, shuffle);
  if (requested === undefined)
    throw Error(
      'Choose a role preset or a role set, then place each role on a seat in the Seats step.',
    );
  return assignHof(g, requested, shuffle);
}

// Setup picks a random deal leaves empty for the Storyteller (see "Storyteller
// picks" in docs/game-engine.md): Horror masks and picks that name a player.
function stillToChoose(g: Game, bluffs: boolean) {
  const picks = g.players
    .slice()
    .sort((a, b) => a.seat - b.seat)
    .filter((p) => CHARGED.includes(p.role))
    .map((p) => `${p.name}’s ${chargeName(p.role)}`);
  if (bluffs && g.players.length >= 7) picks.unshift('Horror masks');
  // Curses and the Detective's Sinful Villager.
  const cursed = cursedCount(g);
  if (cursed)
    picks.push(
      `${cursed} curse${cursed === 1 ? '' : 's'} on different Villagers`,
    );
  if (g.players.some((p) => p.role === 'detective'))
    picks.push('the Detective’s Sinful Villager');
  return picks.length ? '\nStill to choose: ' + picks.join(', ') : '';
}

// Divine Celestials deals at random (no `roles`) or shuffles an explicit
// list. Horrors of Fearville's legacy `randomAssign` must send `roles` and
// shuffles exactly those onto the seats (never a made-up role set).
// Curses, the Detective's Sinful Villager, Horror masks, Executioner targets
// and Guardian wards are left empty for the Storyteller to choose in the
// start form.
function assignHof(
  g: Game,
  requested: unknown,
  shuffle: <T>(items: T[]) => T[],
): string {
  const expected = setupCounts(g)!;
  const team = (id: string) => role(id)?.team;
  const pool = (t: string) =>
    shuffle(
      scriptRoles(g.script)
        .filter((r) => r.team === t && fitsTable(r, g.players.length))
        .map((r) => r.id),
    );
  let selected: string[];
  if (requested !== undefined) {
    if (
      !Array.isArray(requested) ||
      requested.length !== g.players.length ||
      new Set(requested).size !== requested.length ||
      !requested.every(
        (id) =>
          typeof id === 'string' &&
          scriptRoles(g.script).some((r) => r.id === id),
      )
    )
      throw Error('Choose one unique character per player.');
    if (
      TEAM_ORDER.some(
        (t) =>
          (requested as string[]).filter((id) => team(id) === t).length !==
          expected[t],
      )
    )
      throw Error(
        'Choose ' +
          TEAM_ORDER.filter((t) => t !== 'outsider')
            .map((t) => `${expected[t]} ${TEAM_NAMES[t]}`)
            .join(', ') +
          ' for this setup.',
      );
    selected = (requested as string[]).slice();
  } else {
    selected = TEAM_ORDER.flatMap((t) => pool(t).slice(0, expected[t]));
    if (selected.length !== g.players.length)
      throw Error(
        dealShortage(g) ??
          'This distribution cannot be dealt with the available characters.',
      );
  }
  const deal = shuffle(selected);
  const ordered = g.players.slice().sort((a, b) => a.seat - b.seat);
  ordered.forEach((p, i) => {
    p.role = deal[i];
    p.shown = p.role;
    delete p.acts;
    delete p.charge;
    delete p.curse;
    delete p.fractured;
  });
  g.bluffs = [];
  g.redHerring = '';
  return (
    'Assign this random setup (characters remain private until the game starts):\n' +
    ordered
      .map((p) => `${p.seat}. ${p.name}: ${role(p.role)!.name}`)
      .join('\n') +
    stillToChoose(g, true) +
    '\nYou can change individual assignments in Seats before starting.'
  );
}
