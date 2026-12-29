// What anybody who has read the script knows of its roles.
import {
  fitsTable,
  HOF_RETIRED_ROLES,
  role,
  roleNameNow,
  scriptRoles,
} from '../types.ts';
import type { PublicRecord, Skill } from './types.ts';

export const nameOfRole = (id: string) => role(id)?.name ?? id;
export const teamOf = (id: string) => role(id)?.team ?? '';
export const isVillager = (id: string) => teamOf(id) === 'townsfolk';
export const isEvilRole = (id: string) =>
  teamOf(id) === 'minion' || teamOf(id) === 'demon';
const IDS = new Map<string, string>();
/** The role a printed name is, or ''. */
export function roleNamed(name: string): string {
  if (!IDS.size)
    for (const r of scriptRoles('horrorsPlus')) IDS.set(r.name, r.id);
  return IDS.get(roleNameNow(name)) ?? '';
}
/** The roles a table of this size can hold. */
export const rolesInScript = (open: Pick<PublicRecord, 'script' | 'seats'>) =>
  scriptRoles(open.script).filter(
    (r) =>
      fitsTable(r, open.seats.length) &&
      !HOF_RETIRED_ROLES.some((x) => x.id === r.id),
  );

/** When a role acts at night, and on whom. */
type Night = {
  /** The first night it acts on. */
  from: 1 | 2;
  /** It acts on the first night only. */
  once?: true;
  /** It visits this many players. */
  visits: 0 | 1 | 2;
  /** Those it visits are dead. */
  dead?: true;
};
export const NIGHT: Record<string, Night> = {
  detective: { from: 1, visits: 2 },
  judge: { from: 1, visits: 2 },
  apothecary: { from: 1, visits: 1 },
  exorcist: { from: 1, visits: 1 },
  hoflibrarian: { from: 1, once: true, visits: 0 },
  teacher: { from: 1, once: true, visits: 0 },
  carpenter: { from: 1, once: true, visits: 0 },
  mayor: { from: 1, once: true, visits: 0 },
  doctor: { from: 2, visits: 1 },
  watchman: { from: 2, visits: 1 },
  tracker: { from: 2, visits: 1 },
  bodydouble: { from: 2, visits: 1 },
  mortician: { from: 2, visits: 1, dead: true },
  hofmedium: { from: 2, visits: 1, dead: true },
  basilisk: { from: 1, visits: 1 },
  succubus: { from: 1, visits: 1 },
  hexer: { from: 1, visits: 1 },
  monster: { from: 2, visits: 1 },
  wraith: { from: 2, visits: 1 },
  ghoul: { from: 2, visits: 1 },
};
/** Whether a role with a claim of this kind goes out at night. */
export const goesOut = (id: string, night: number) =>
  !!NIGHT[id] && NIGHT[id].visits > 0 && night >= NIGHT[id].from;

/**
 * What a role is worth to Good while it lives, from 0 to 1: what the Horror
 * should kill, a Basilisk should fear and a Doctor should save.
 */
export const WORTH: Record<string, number> = {
  detective: 1,
  vigilante: 0.9,
  doctor: 0.8,
  watchman: 0.75,
  tracker: 0.75,
  judge: 0.7,
  exorcist: 0.6,
  hofmedium: 0.6,
  bodydouble: 0.6,
  pastor: 0.6,
  mortician: 0.55,
  apothecary: 0.5,
  magistrate: 0.5,
  hoflibrarian: 0.35,
  teacher: 0.35,
  carpenter: 0.3,
  mayor: 0.35,
  hunter: 0.3,
  executioner: 0.15,
  juror: 0.15,
  guardian: 0.1,
  drifter: 0.1,
};
/** The worth of a seat nobody knows the role of. */
export const UNKNOWN_WORTH = 0.45;

/**
 * How long a player with this role waits before saying so, in days, and why.
 * It is counted from the day their kind of player opens up.
 */
export const OPENS: Record<string, [wait: number, why: string]> = {
  detective: [
    1,
    'The Horror would kill me first, so I waited until I had answers.',
  ],
  vigilante: [2, 'I can still kill once, so I waited.'],
  doctor: [2, 'While nobody knew, the Horror could not work around me.'],
  watchman: [1, 'I waited until I had watched somebody.'],
  tracker: [1, 'I waited until I had followed somebody.'],
  judge: [1, 'I waited until I had answers.'],
  exorcist: [1, 'I waited until I had visited somebody.'],
  hofmedium: [1, 'The dead should know that I can wake them.'],
  bodydouble: [2, 'It only works while Evil does not know.'],
  pastor: [1, 'My neighbors are safe at night while I live.'],
  mortician: [0, 'I can tell who visited the dead.'],
  apothecary: [0, 'I can tell who was feared.'],
  magistrate: [1, 'I can pardon somebody once, so be careful whom you doom.'],
  hoflibrarian: [0, 'What I know is told, so I have nothing left to protect.'],
  teacher: [0, 'What I know is told, so I have nothing left to protect.'],
  carpenter: [0, 'What I know is told, so I have nothing left to protect.'],
  mayor: [0, 'The three roles I know help to place others.'],
  hunter: [-1, 'If the Horror kills me, a Haunt dies too.'],
  drifter: [0, 'I only want to live to the end.'],
  guardian: [1, 'I protect somebody, and I am no danger to anybody.'],
  executioner: [3, 'I am neither Good nor Evil.'],
  juror: [3, 'I am neither Good nor Evil.'],
};

const RANK: Record<Skill, number> = {
  New: 0,
  Casual: 1,
  Skilled: 2,
  Expert: 3,
};
export const atLeast = (skill: Skill, least: Skill) =>
  RANK[skill] >= RANK[least];
