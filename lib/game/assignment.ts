import {
  HMS_ROLES,
  TEAM_ORDER,
  TEAM_NAMES,
  playerRange,
  scriptRoles,
  setupCounts,
  cursedCount,
  role,
  type Game,
} from './types.ts';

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

// "Randomly assign roles". Holy Moon and Stars keeps its random deal (it has
// no presets yet). In Horrors of Fearville (FEAR-64) no action makes up a
// role set: the Storyteller chooses a preset or a role set, then places each
// role or presses "Shuffle onto seats" (shuffleRoleSet). An explicit `roles`
// list (sent by older clients) is still shuffled onto the seats.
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
  const counts = [
    configured.townsfolk,
    configured.outsider,
    configured.minion,
    configured.demon,
  ];
  const shuffle = seededShuffle(g);
  if (g.script === 'holyMoonStars')
    return assignHms(g, counts, requested, shuffle);
  if (requested === undefined)
    throw Error(
      'Choose a role preset or a role set, then place the roles on seats or press Shuffle onto seats.',
    );
  return assignHof(g, requested, shuffle);
}

// Horrors of Fearville "Shuffle onto seats" (FEAR-64): places each role of
// the saved role set on one seat at random, and nothing else. Seats whose
// role changes lose that role's setup state (curse, target, Fractured second
// role), as when the Storyteller assigns a role by hand. Horror masks, the
// Sinful Villager and the curses to place are untouched.
export function shuffleRoleSet(g: Game): string {
  const set = g.roleSet;
  if (!set?.roles.length)
    throw Error('Choose a role preset or a role set before shuffling.');
  const expected = setupCounts(g);
  if (!expected)
    throw Error(
      `Join ${playerRange(g.script)} players before assigning roles.`,
    );
  if (set.roles.length !== g.players.length)
    throw Error(
      `The role set has ${set.roles.length} role${set.roles.length === 1 ? '' : 's'} for ${g.players.length} players. Choose a preset for this table or edit the role set in Seats.`,
    );
  const team = (id: string) => role(id)?.team;
  if (
    TEAM_ORDER.some(
      (t) => set.roles.filter((id) => team(id) === t).length !== expected[t],
    )
  )
    throw Error(
      'The role set needs ' +
        TEAM_ORDER.filter((t) =>
          scriptRoles(g.script).some((r) => r.team === t),
        )
          .map((t) => `${expected[t]} ${TEAM_NAMES[t]}`)
          .join(', ') +
        '. Edit the role set in Seats.',
    );
  const deal = seededShuffle(g)(set.roles);
  const ordered = g.players.slice().sort((a, b) => a.seat - b.seat);
  ordered.forEach((p, i) => {
    if (p.role === deal[i]) return;
    p.role = deal[i];
    p.shown = p.role;
    delete p.acts;
    delete p.charge;
    delete p.curse;
    delete p.fractured;
  });
  return (
    'Shuffle the role set onto seats (characters remain private until the game starts):\n' +
    ordered
      .map((p) => `${p.seat}. ${p.name}: ${role(p.role)!.name}`)
      .join('\n') +
    '\nYou can change any seat in Seats before starting.'
  );
}

// Setup picks a random deal leaves empty for the Storyteller (see "Storyteller
// picks" in docs/game-engine.md): Horror masks and picks that name a player.
function stillToChoose(g: Game, bluffs: boolean) {
  const picks = g.players
    .slice()
    .sort((a, b) => a.seat - b.seat)
    .filter((p) => p.role === 'executioner' || p.role === 'guardian')
    .map(
      (p) =>
        `${p.name}’s ${p.role === 'executioner' ? 'Executioner target' : 'Guardian ward'}`,
    );
  // Holy Moon and Stars hidden Villagers (FEAR-66).
  if (g.script === 'holyMoonStars') {
    const moon = g.players.some((p) => p.role === 'moonshiner');
    picks.unshift(
      ...g.players
        .slice()
        .sort((a, b) => a.seat - b.seat)
        .flatMap((p) =>
          p.role === 'lostsoul'
            ? [`the hidden Villager ${p.name} (Lost Soul) acts as`]
            : p.role === 'dazed' || (moon && role(p.role)?.team === 'outsider')
              ? [`the role shown to ${p.name}`]
              : [],
        ),
    );
  }
  if (bluffs && g.players.length >= 7) picks.unshift('Horror masks');
  // Horrors of Fearville curses and the Detective's Sinful Villager (FEAR-33).
  if (g.script !== 'holyMoonStars') {
    const cursed = cursedCount(g);
    if (cursed)
      picks.push(
        `${cursed} curse${cursed === 1 ? '' : 's'} on different Villagers`,
      );
    if (g.players.some((p) => p.role === 'detective'))
      picks.push('the Detective’s Sinful Villager');
  }
  return picks.length ? '\nStill to choose: ' + picks.join(', ') : '';
}

// Holy Moon and Stars: never deals an Atheist at random (it replaces the evil
// team), though the Storyteller may request one. The Moonshiner swaps a
// Villager for a Fool. The out-of-play Villagers shown to Dazed and Moonshiner
// Fools, and the Lost Soul's hidden Villager, are left blank for the
// Storyteller (FEAR-66).
function assignHms(
  g: Game,
  counts: number[],
  requested: unknown,
  shuffle: <T>(items: T[]) => T[],
): string {
  const team = (id: string) => role(id)?.team;
  const pool = (t: string) =>
    shuffle(
      HMS_ROLES.filter((r) => r.team === t && r.id !== 'atheist').map(
        (r) => r.id,
      ),
    );
  const expectedFor = (ids: string[]) => {
    if (g.roleDistribution) return counts;
    if (ids.includes('atheist'))
      return [g.players.length - counts[1], counts[1], 0, 0];
    const moon = ids.includes('moonshiner') ? 1 : 0;
    return [counts[0] - moon, counts[1] + moon, counts[2], counts[3]];
  };
  let selected: string[];
  if (requested !== undefined) {
    if (
      !Array.isArray(requested) ||
      requested.length !== g.players.length ||
      new Set(requested).size !== requested.length ||
      !requested.every(
        (id) => typeof id === 'string' && HMS_ROLES.some((r) => r.id === id),
      )
    )
      throw Error('Choose one unique character per player.');
    const expected = expectedFor(requested as string[]);
    if (
      ['townsfolk', 'outsider', 'minion', 'demon'].some(
        (t, i) =>
          (requested as string[]).filter((id) => team(id) === t).length !==
          expected[i],
      )
    )
      throw Error(
        `Choose ${expected[0]} Villagers, ${expected[1]} Fools, ${expected[2]} Haunts and ${expected[3]} Horror for this setup.`,
      );
    selected = (requested as string[]).slice();
  } else {
    const minions = pool('minion').slice(0, counts[2]);
    const e = expectedFor(minions);
    selected = [
      ...pool('townsfolk').slice(0, e[0]),
      ...pool('outsider').slice(0, e[1]),
      ...minions,
      ...pool('demon').slice(0, counts[3]),
    ];
    if (
      selected.length !== g.players.length ||
      new Set(selected).size !== selected.length
    )
      throw Error(
        'This distribution cannot be dealt randomly with the available characters. Choose characters manually.',
      );
  }
  const deal = shuffle(selected);
  const ordered = g.players.slice().sort((a, b) => a.seat - b.seat);
  ordered.forEach((p, i) => {
    p.role = deal[i];
    p.shown = p.role;
    delete p.acts;
  });
  g.bluffs = [];
  g.redHerring = '';
  return (
    'Assign this random setup (characters remain private until the game starts):\n' +
    ordered
      .map((p) => `${p.seat}. ${p.name}: ${role(p.role)!.name}`)
      .join('\n') +
    stillToChoose(g, !selected.includes('atheist')) +
    '\nYou can change individual assignments in Seats before starting.'
  );
}

// Horrors of Fearville, legacy `randomAssign` with an explicit role list:
// shuffles exactly those roles onto the seats (never a made-up role set,
// FEAR-64). Curses, the Detective's Sinful Villager, Horror masks,
// Executioner targets and Guardian wards are left empty for the Storyteller
// to choose in the start form (FEAR-33, FEAR-34).
function assignHof(
  g: Game,
  requested: unknown,
  shuffle: <T>(items: T[]) => T[],
): string {
  const expected = setupCounts(g)!;
  const team = (id: string) => role(id)?.team;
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
  const selected = (requested as string[]).slice();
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
