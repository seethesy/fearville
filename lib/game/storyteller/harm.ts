// Whom the AI Storyteller lets come to harm when the rules leave it open, by
// what it does for Evil (evil.ts): the neighbor a Monster's kill frightens,
// the Haunt a Hunter takes along and which role a Fractured player has next.
import { alignment } from '../engine/shared.ts';
import { team } from '../hms.ts';
import { NIGHT, WORTH } from '../cpu/lore.ts';
import { role, type Game, type Player } from '../types.ts';
import {
  evilFarAhead,
  finalists,
  weigh,
  type FavorSettings,
  type Note,
  type Table,
  type Weighed,
} from './evil.ts';

/** What was weighed, best first, and the ids the seed draws from. */
export type HarmChoice = { weighed: Weighed[]; from: string[]; eased: boolean };

const name = (id: string) => role(id)?.name ?? id;
/** What a role that can do nothing more is still worth. */
const SPENT = 0.05;
/** What a living Haunt can still do for Evil, from 0 to 1. */
const HAUNTS: Record<string, number> = {
  hexer: 1,
  basilisk: 0.8,
  succubus: 0.8,
  sphinx: 0.6,
  banshee: 0.4,
};

/** What a player's ability can still do for Good after the first night. */
function useful(g: Game, p: Player, id: string): number {
  const night = NIGHT[id];
  const idle =
    night?.once ||
    p.used ||
    (night?.dead && !g.players.some((q) => !q.alive && !q.departed));
  return idle ? SPENT : (WORTH[id] ?? SPENT);
}

/** Whether their ability will fail in the night to come whatever happens. */
const failsAnyway = (g: Game, p: Player) =>
  !!p.drunk ||
  p.role === 'drunk' ||
  p.curse === 'drunk' ||
  (p.fearNight ?? 0) > g.night;

const chosen = (
  weighed: Weighed[],
  from: readonly Weighed[],
  eased: boolean,
): HarmChoice => ({ weighed, from: from.map((o) => o.id), eased });

/**
 * Which living neighbor of its victim a Monster frightens: a Good one before
 * any other, the one whose ability would do most, and never the Monster while
 * there is somebody else. When Evil is far ahead any Good one is as good.
 */
export function fearChoice(
  t: Table,
  near: readonly Player[],
  settings: FavorSettings,
): HarmChoice {
  const { g } = t;
  const weighed = weigh(
    near.map((p) => {
      const side = alignment(p);
      const works = !failsAnyway(g, p) && !t.dying.has(p.id);
      const note: Note =
        side === 'good'
          ? works
            ? {
                points: 0.2 + useful(g, p, p.role),
                text: `it stops ${p.name}, the ${name(p.role)}`,
              }
            : { points: 0.1, text: `${p.name}’s ability fails already` }
          : {
              points: 0.5 * t.worth(p.id),
              text:
                side === 'evil'
                  ? `it would stop ${p.name}, the ${name(p.role)}`
                  : 'it leaves Evil’s own alone',
            };
      return { id: p.id, label: p.name, notes: [note] };
    }),
  );
  const good = weighed.filter((o) => o.notes[0].points > 0);
  const eased = good.length > 1 && evilFarAhead(g, settings);
  return chosen(
    weighed,
    eased ? good : finalists(weighed, settings.close),
    eased,
  );
}

/** Which living Haunt a Hunter takes along: the one Evil misses least. */
export function hauntChoice(t: Table, settings: FavorSettings): HarmChoice {
  const { g } = t;
  const haunts = g.players.filter(
    (q) => q.alive && !q.departed && team(q.role) === 'minion',
  );
  const weighed = weigh(
    haunts.map((p) => {
      const left = p.used ? SPENT : (HAUNTS[p.role] ?? 0.5);
      return {
        id: p.id,
        label: p.name,
        notes: [
          {
            points: 1 - left,
            text: `Evil can do without ${p.name}, the ${name(p.role)}`,
          },
        ],
      };
    }),
  );
  const eased = weighed.length > 1 && evilFarAhead(g, settings);
  return chosen(
    weighed,
    eased ? weighed : finalists(weighed, settings.close),
    eased,
  );
}

/** How often a Fractured player has been told they have each role. */
function nightsAs(g: Game, p: Player, id: string): number {
  return g.messages.filter((m) => {
    const part = m.to === p.id ? m.card?.parts[0] : undefined;
    return (
      part?.kind === 'answer' &&
      part.label === 'Tonight you have the' &&
      part.roles?.[0] === id
    );
  }).length;
}
/** Roles that are told something, so that having them wrongly misleads. */
const MISLEADS = new Set([
  'detective',
  'judge',
  'apothecary',
  'watchman',
  'tracker',
  'mortician',
  'exorcist',
]);

/**
 * Which of their two roles a Fractured player has next. Evil gains when the
 * real one rests and more when the other misleads; the same one night after
 * night would show them which is real, so each turn a role has had more than
 * the other counts against it. When Evil is far ahead they have the real one.
 */
export function fracturedChoice(
  t: Table,
  p: Player,
  settings: FavorSettings,
): HarmChoice {
  const { g } = t;
  const real = p.role;
  const other = p.fractured!;
  const lead = nightsAs(g, p, other) - nightsAs(g, p, real);
  const turns = (ahead: number): Note[] =>
    ahead > 0
      ? [{ points: -0.7 * ahead, text: 'they have had it more often' }]
      : [];
  const weighed = weigh([
    {
      id: real,
      label: `${name(real)} (their real role)`,
      notes: [
        {
          points: failsAnyway(g, p) ? 0 : -useful(g, p, real),
          text: `it lets ${p.name} use their real ability`,
        },
        ...turns(-lead),
      ],
    },
    {
      id: other,
      label: name(other),
      notes: [
        MISLEADS.has(other)
          ? {
              points: 0.5 * useful(g, p, other),
              text: `it misleads ${p.name} with the ${name(other)}’s answers`,
            }
          : { points: 0.1, text: `it rests ${p.name}’s real ability` },
        ...turns(lead),
      ],
    },
  ]);
  const eased = evilFarAhead(g, settings);
  return chosen(
    weighed,
    eased
      ? weighed.filter((o) => o.id === real)
      : finalists(weighed, settings.close),
    eased,
  );
}
