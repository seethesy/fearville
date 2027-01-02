// What a seat takes from its own view: its card, its glimpse and what it was
// told in private. It reads the same words a person reads on that page.
import { CURSES } from '../types.ts';
import { isVillager, NIGHT, roleNamed, teamOf } from './lore.ts';
import type { CpuSettings, Learned, Mind, Result, SeatView } from './types.ts';

export const newMind = (seat: string, cpu: CpuSettings): Mind => ({
  seat,
  cpu,
  role: '',
  roles: [],
  curse: '',
  side: 'good',
  horror: false,
  mates: [],
  boss: '',
  masks: [],
  charge: '',
  tonight: '',
  woken: 0,
  glimpsed: {},
  results: [],
  heard: [],
  visits: [],
  read: { at: 0, texts: [] },
  bluff: '',
  made: [],
});

type Ids = (name: string) => string;
const names = (text: string) => text.split(/, | and /).filter(Boolean);
const curseNamed = (name: string) =>
  CURSES.find((c) => c.name === name)?.id ?? '';

type Reader = (m: RegExpMatchArray, id: Ids) => Result | null;
const pair = (m: RegExpMatchArray, id: Ids): [string, string] => [
  id(m[1]),
  id(m[2]),
];
const READERS: [RegExp, Reader][] = [
  [
    /^One of your neighbors \((.+) and (.+)\) is the (.+)\.$/,
    (m, id) => ({
      ability: 'teacher',
      seats: pair(m, id),
      role: roleNamed(m[3]),
    }),
  ],
  [
    /^One of (.+) and (.+) is the (.+)\.$/,
    (m, id) => ({
      ability: 'hoflibrarian',
      seats: pair(m, id),
      role: roleNamed(m[3]),
    }),
  ],
  [
    /^The two closest Evil players sit (\d+) seats? apart\.$/,
    (m) => ({ ability: 'carpenter', gap: Number(m[1]) }),
  ],
  [
    /^Your three Villager roles: (.+)\. Two belong/,
    (m) => ({ ability: 'mayor', roles: names(m[1]).map(roleNamed) }),
  ],
  [
    /^(.+) and (.+) are (the same alignment|different alignments)\.$/,
    (m, id) => ({
      ability: 'judge',
      seats: pair(m, id),
      same: m[3] === 'the same alignment',
    }),
  ],
  [
    /^Visitors to (.+) tonight: (.+)\.$/,
    (m, id) => ({
      ability: 'watchman',
      seat: id(m[1]),
      visitors: names(m[2]).map(id),
    }),
  ],
  [
    /^Nobody visited (.+) tonight\.$/,
    (m, id) => ({ ability: 'watchman', seat: id(m[1]), visitors: [] }),
  ],
  [
    /^Roles that visited (.+) this game: (.+)\.$/,
    (m, id) => ({
      ability: 'mortician',
      seat: id(m[1]),
      roles: m[2] === 'none' ? [] : names(m[2]).map(roleNamed),
    }),
  ],
  [
    // A saved game can hold the answer in its longer words.
    /^Is (.+) feared(?: or Drunk)? tonight\? (Yes|No)\.$/,
    (m, id) => ({ ability: 'apothecary', seat: id(m[1]), yes: m[2] === 'Yes' }),
  ],
  [
    /^(.+): no curse\.$/,
    (m, id) => ({ ability: 'exorcist', seat: id(m[1]), curse: '' }),
  ],
  [
    /^(.+) was cursed: (.+)\. The curse is (?:broken|lifted)\.$/,
    (m, id) => ({
      ability: 'exorcist',
      seat: id(m[1]),
      curse: curseNamed(m[2]),
    }),
  ],
  [
    /^You visit (.+) to save them tonight\.$/,
    (m, id) => ({ ability: 'doctor', seat: id(m[1]) }),
  ],
  [
    /^You stand in for (.+) tonight\.$/,
    (m, id) => ({ ability: 'bodydouble', seat: id(m[1]) }),
  ],
  [
    /^(.+) visited (.+) tonight\.$/,
    (m, id) => ({
      ability: 'tracker',
      seat: id(m[1]),
      visited: m[2] === 'nobody' ? [] : names(m[2]).map(id),
    }),
  ],
];
/**
 * The result a private message gives, or null when it gives none. An
 * Amnesiac's bare answer ("Mara and Oskar: Yes.") names no ability: it is a
 * Detective's to a player who holds the card and nothing to anybody else.
 */
export function resultIn(text: string, id: Ids, role = ''): Result | null {
  for (const [pattern, read] of READERS) {
    const m = text.match(pattern);
    if (m) return read(m, id);
  }
  const bare = text.match(/^(.+) and (.+): (Yes|No)\.$/);
  if (bare && role === 'detective')
    return {
      ability: 'detective',
      seats: pair(bare, id),
      yes: bare[3] === 'Yes',
    };
  return null;
}

function readCard(mind: Mind, view: SeatView) {
  const card = view.character;
  if (!card) return;
  mind.curse = card.curse?.id ?? '';
  mind.side = card.alignment;
  mind.roles = card.roles?.map((r) => r.id) ?? [];
  // An Amnesiac keeps what a message has given away.
  if (card.id) mind.role = card.id;
  else if (mind.curse !== 'amnesiac') mind.role = '';
  mind.horror = teamOf(card.id) === 'demon';
  if (mind.horror) mind.boss = mind.seat;
}

const known = (mind: Mind, ids: string[]) => {
  for (const id of ids)
    if (id && id !== mind.seat && !mind.mates.includes(id)) mind.mates.push(id);
};

function readPrivate(mind: Mind, text: string, id: Ids, night: number) {
  const intro = text.match(
    /^You are (?:the Horror|a Haunt) \(.+?\)\. (?:Your Horror is (.+?)\. Haunts: (.+?)\.|Your Haunts: (.+?)\.(?: Your Horror masks: (.+?)\.)?)$/,
  );
  if (intro) {
    const list = (part: string | undefined) =>
      part && part !== 'None' ? names(part).map(id) : [];
    if (intro[1]) mind.boss = id(intro[1]);
    known(mind, [...list(intro[1]), ...list(intro[2]), ...list(intro[3])]);
    if (intro[4]) mind.masks = names(intro[4]).map(roleNamed);
    return;
  }
  const charge = text.match(
    /^Your (?:execution target|target|ward) is (.+?)\./,
  );
  if (charge) {
    mind.charge = id(charge[1]);
    return;
  }
  const tonight = text.match(/^Tonight you have the (.+)\.$/);
  if (tonight) {
    mind.tonight = roleNamed(tonight[1]);
    return;
  }
  if (text.startsWith('The Medium has woken you')) {
    mind.woken = night;
    return;
  }
  const result = resultIn(text, id, mind.role || mind.tonight);
  if (!result) return;
  // Only an ability tells this much, so an Amnesiac now knows theirs.
  if (mind.curse === 'amnesiac') mind.role = result.ability;
  mind.results.push({ night, result });
}

/** Takes in everything the seat's own page shows that it has not read yet. */
export function readOwn(mind: Mind, view: SeatView): void {
  readCard(mind, view);
  const byName = new Map(view.players.map((p) => [p.name, p.id]));
  const id: Ids = (name) => byName.get(name) ?? '';
  if (view.phase === 'night' && mind.tonight && mind.curse !== 'fractured')
    mind.tonight = '';
  // A Nightstalker sees every role each night. A glimpse that names another
  // role for its own seat, or no Horror where it was told the Horror sits, is
  // a scrambled one, and tells it nothing.
  const glimpse = view.glimpse?.entries ?? [];
  const seen = (seat: string) =>
    roleNamed(glimpse.find((e) => id(e.name) === seat)?.role ?? '');
  if (
    glimpse.length &&
    seen(mind.seat) === mind.role &&
    (!mind.boss || teamOf(seen(mind.boss)) === 'demon')
  )
    for (const e of glimpse) {
      const seat = id(e.name);
      const role = roleNamed(e.role);
      if (!seat || !role || seat === mind.seat) continue;
      mind.glimpsed[seat] = role;
      if (teamOf(role) === 'demon') mind.boss = seat;
      if (!isVillager(role) && teamOf(role) !== 'traveler') known(mind, [seat]);
    }
  // The Horror's choices name its Haunts.
  known(
    mind,
    (view.nightChoice?.options ?? [])
      .filter((o) => o.knownRole)
      .map((o) => o.id),
  );
  // Messages already read are known by when they came and what they said:
  // two of the same moment are told apart by their words.
  const { at, texts } = mind.read;
  const fresh = view.messages.filter(
    (m) =>
      m.kind === 'info' &&
      m.to === mind.seat &&
      (m.at > at || (m.at === at && !texts.includes(m.text))),
  );
  for (const m of fresh) {
    readPrivate(mind, m.text, id, view.night);
    if (m.at > mind.read.at) mind.read = { at: m.at, texts: [] };
    mind.read.texts.push(m.text);
  }
}

/** Its results of one ability, newest first. */
export const resultsOf = (mind: Mind, ability: string): Learned[] =>
  mind.results.filter((r) => r.result.ability === ability).reverse();
/** The role a seat acts as when the night asks it for a choice. */
export function actingRole(mind: Mind): string {
  if (mind.curse === 'fractured') return mind.tonight;
  return NIGHT[mind.role] ? mind.role : '';
}
