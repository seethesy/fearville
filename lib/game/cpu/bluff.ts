// The story a player tells instead of the truth: the role they say they
// hold, and what they say it told them. An Expert tells nothing that
// everybody at the table can see is untrue; less able players do not check.
import { settle } from './draw.ts';
import { known } from './hearing.ts';
import {
  atLeast,
  goesOut,
  isVillager,
  nameOfRole,
  NIGHT,
  rolesInScript,
  WORTH,
} from './lore.ts';
import { ownTeam } from './pact.ts';
import { claimedRoles, diedOn, isDead, neighborsOf } from './record.ts';
import type { Thought } from './think.ts';
import { clashesWith, townIssue } from './truth.ts';
import type {
  Claim,
  Draw,
  Learned,
  Option,
  Result,
  Sight,
  Skill,
} from './types.ts';

/** Whether a player hides what they are behind another role. */
export function lies({ mind }: Pick<Sight, 'mind'>): boolean {
  if (mind.side === 'evil') return true;
  // The town would keep an Executioner's target or a Juror's vote from them,
  // and would never execute a Jester.
  return (
    ['executioner', 'juror', 'jester'].includes(mind.role) &&
    atLeast(mind.cpu.skill, 'Casual')
  );
}
/** The last night that is over. */
export const lastNight = ({ view }: Pick<Sight, 'view'>) =>
  view.phase === 'night' ? view.night - 1 : view.night;

// Roles whose holders have little to show for their nights, and so little
// that can be checked.
const QUIET_STORY = [
  'hunter',
  'pastor',
  'doctor',
  'bodydouble',
  'carpenter',
  'mayor',
];
/** How much a player likes a role to hide behind. */
export function bluffScore({ mind }: Pick<Sight, 'mind'>, id: string): number {
  const { skill, archetype } = mind.cpu;
  const casual = atLeast(skill, 'Casual');
  let score = 0.35;
  if (casual && mind.masks.includes(id)) score += 0.35;
  // A Nightstalker saw whose role that is, and they can say so.
  if (Object.values(mind.glimpsed).includes(id)) score -= casual ? 0.7 : 0.3;
  if (
    atLeast(skill, 'Skilled') &&
    QUIET_STORY.includes(id) !== (archetype === 'Bluffer')
  )
    score += 0.12;
  return score;
}
/** How often a player forgets which claim was theirs. */
const FORGETS: Record<Skill, number> = {
  New: 0.3,
  Casual: 0.1,
  Skilled: 0,
  Expert: 0,
};
const FORGOT = 'I forgot which role we agreed on.';
/** The claim Evil agreed on for this player, or '' when it has none to use. */
function agreed(
  { mind }: Sight,
  draw: Draw,
  free: (role: string) => boolean,
): string {
  const mine = mind.pact?.[mind.seat] ?? [];
  if (!mine.length) return '';
  if (!mind.bluff && draw('bluff forgets') < FORGETS[mind.cpu.skill]) {
    mind.strayed = FORGOT;
    return '';
  }
  const role = mine.find(free) ?? '';
  if (role !== mine[0])
    mind.strayed = `Somebody else has claimed the ${nameOfRole(mine[0])}, so I left our plan.`;
  else if (mind.strayed === FORGOT) delete mind.strayed;
  return role;
}
/**
 * Whether a teammate hides behind the same role, by what the whole table heard
 * or by their plan, while this player has told it to a few at most.
 */
function doubled({ mind, open }: Sight): boolean {
  const aloud = claimedRoles(open);
  const plan = mind.pact ?? {};
  return (
    !!mind.bluff &&
    !aloud[mind.seat] &&
    Object.keys(plan).some(
      (id) =>
        id !== mind.seat &&
        (aloud[id] === mind.bluff || plan[id][0] === mind.bluff),
    )
  );
}
/**
 * The roles a player could still hide behind. Evil players with a plan look
 * for one nobody claims. At a full table there may be none, and then a role a
 * teammate only holds in reserve, or a Good player's, beats a teammate's own.
 */
function rolesLeft(
  { mind, open }: Pick<Sight, 'mind' | 'open'>,
  usable: (role: string) => boolean,
  taken: (role: string) => boolean,
): string[] {
  const roles = rolesInScript(open)
    .map((r) => r.id)
    .filter((id) => isVillager(id) && usable(id));
  if (!mind.pact) return roles;
  const mates = Object.entries(mind.pact).filter(([id]) => id !== mind.seat);
  const claims = claimedRoles(known({ mind, open }));
  const told = mates.map(([id]) => claims[id]);
  const first = mates.map(([, planned]) => planned[0]);
  const spare = mates.flatMap(([, planned]) => planned);
  const free = roles.filter((id) => !taken(id) && !first.includes(id));
  return (
    [
      free.filter((id) => !spare.includes(id)),
      free,
      roles.filter((id) => !told.includes(id) && !first.includes(id)),
    ].find((list) => list.length) ?? []
  );
}
/**
 * Picks the role to hide behind, once, and again if somebody proves it
 * theirs. Evil players with a plan keep to it, and pick another while they
 * still can when somebody claims the role first. One who finds a teammate
 * behind the same role tells the table another, and goes on with the old one
 * before those who have heard it.
 */
export function chooseBluff(sight: Sight, draw: Draw): void {
  const { mind, open } = sight;
  const night = lastNight(sight);
  const twice = doubled(sight);
  const usable = (role: string) =>
    !(twice && role === mind.bluff) &&
    !townIssue({ kind: 'role', role }, mind.seat, night, open);
  const record = known(sight);
  const claims = claimedRoles(record);
  const taken = (role: string) =>
    Object.keys(claims).some((id) => id !== mind.seat && claims[id] === role);
  const fits = (role: string) =>
    usable(role) && !(mind.pact && taken(role) && !claims[mind.seat]);
  if (mind.bluff && fits(mind.bluff)) return;
  const said = record.spoken.some(
    (s) => s.by === mind.seat && s.claim.kind === 'role',
  );
  if (said && mind.bluff && !twice) return;
  const planned = agreed(sight, draw, (role) => usable(role) && !taken(role));
  const options = rolesLeft(sight, usable, taken).map((id): Option<string> => {
    const score =
      bluffScore(sight, id) -
      (taken(id) && atLeast(mind.cpu.skill, 'Casual') ? 0.35 : 0);
    return { value: id, label: id, score, why: '' };
  });
  // Every role proven to be another's: the first story stands.
  if (!planned && !options.length) return;
  if (twice && claims[mind.seat])
    mind.tales = { ...mind.tales, [mind.bluff]: mind.made };
  mind.bluff =
    planned ||
    settle(options, mind.cpu.randomness, (l) => draw('bluff ' + l)).value;
  mind.made = [];
}

type Ctx = Sight & { thought: Thought; night: number; draw: Draw };
const living = (c: Ctx, night: number) =>
  c.open.seats
    .map((s) => s.id)
    .filter(
      (id) =>
        id !== c.mind.seat &&
        !c.open.deaths.some((d) => d.seat === id && d.n < night),
    );
/** Good players first by how much the town doubts them already. */
const doubted = (c: Ctx, ids: string[]) =>
  [...ids].sort(
    (a, b) => (c.thought.seems[b] ?? 0) - (c.thought.seems[a] ?? 0),
  );

// What the story could say of one night: a handful of candidates, each with
// what it would do for the teller.
function stories(c: Ctx, role: string): Option<Result>[] {
  const { open, night, thought, mind } = c;
  const list: Option<Result>[] = [];
  const add = (score: number, value: Result) =>
    list.push({ value, score, label: JSON.stringify(value), why: '' });
  const seats = living(c, night);
  const good = doubted(
    c,
    seats.filter((id) => !ownTeam(c, id)),
  );
  const mates = seats.filter((id) => ownTeam(c, id));
  const danger = (id: string) => thought.seems[id] ?? 0;
  const died = diedOn(open, night);
  const acts = NIGHT[role];
  if (!acts || night < acts.from || (acts.once && night > 1)) return list;
  switch (role) {
    case 'detective':
      good.slice(0, 4).forEach((a, i) => {
        for (const b of good.slice(i + 1, 5)) {
          add(0.55 + 0.4 * (danger(a) + danger(b)), {
            ability: role,
            seats: [a, b],
            yes: true,
          });
          add(0.25, { ability: role, seats: [a, b], yes: false });
        }
        for (const m of mates)
          add(0.45 + 0.8 * danger(m), {
            ability: role,
            seats: [m, a],
            yes: false,
          });
      });
      break;
    case 'judge':
      good.slice(0, 4).forEach((a, i) => {
        for (const b of good.slice(i + 1, 5))
          add(0.5 + 0.3 * danger(a), {
            ability: role,
            seats: [a, b],
            same: false,
          });
        for (const m of mates)
          add(0.45 + 0.6 * danger(m), {
            ability: role,
            seats: [m, a],
            same: true,
          });
      });
      break;
    case 'hoflibrarian':
    case 'teacher': {
      const near = neighborsOf(open, mind.seat);
      const pairs: [string, string][] =
        role === 'teacher'
          ? near.length > 1
            ? [[near[0], near[1]]]
            : []
          : [...mates, ...good.slice(0, 3)].flatMap((a, i, all) =>
              all.slice(i + 1).map((b): [string, string] => [a, b]),
            );
      for (const [a, b] of pairs)
        for (const r of rolesInScript(open)) {
          if (!isVillager(r.id) || r.id === role) continue;
          const mate = [a, b].find(
            (id) => ownTeam(c, id) && thought.claims[id] === r.id,
          );
          const holder = [a, b].some((id) => thought.claims[id] === r.id);
          const elsewhere =
            Object.values(thought.claims).includes(r.id) && !holder;
          add(mate ? 0.8 : holder ? 0.55 : elsewhere ? 0.3 : 0.4, {
            ability: role,
            seats: [a, b],
            role: r.id,
          });
        }
      break;
    }
    case 'carpenter':
      for (let gap = 1; gap <= Math.floor(open.seats.length / 2); gap++)
        add(0.5 - 0.05 * Math.abs(gap - 2), { ability: role, gap });
      break;
    case 'mayor': {
      const villagers = rolesInScript(open)
        .map((r) => r.id)
        .filter((id) => isVillager(id) && id !== role);
      const by = (id: string) => c.draw('mayor ' + id);
      const three = [...villagers].sort((a, b) => by(a) - by(b)).slice(0, 3);
      add(0.5, { ability: role, roles: three });
      break;
    }
    case 'watchman':
      for (const seat of seats) {
        if (!died.includes(seat))
          add(0.4, { ability: role, seat, visitors: [] });
        for (const v of good.slice(0, 3))
          if (v !== seat)
            add(died.includes(seat) ? 0.8 : 0.35, {
              ability: role,
              seat,
              visitors: [v],
            });
      }
      break;
    case 'tracker':
      for (const seat of seats) {
        if (ownTeam(c, seat))
          add(0.45 + 0.6 * danger(seat), { ability: role, seat, visited: [] });
        else {
          add(0.35, { ability: role, seat, visited: [] });
          for (const id of died)
            if (id !== seat)
              add(0.6 + 0.6 * danger(seat), {
                ability: role,
                seat,
                visited: [id],
              });
        }
      }
      break;
    case 'mortician':
      for (const { seat } of open.deaths.filter((d) => d.n < night)) {
        add(0.4, { ability: role, seat, roles: [] });
        for (const id of Object.values(thought.claims))
          if (goesOut(id, 1)) add(0.45, { ability: role, seat, roles: [id] });
      }
      break;
    case 'apothecary':
      for (const seat of good)
        add(0.4 + 0.3 * (WORTH[thought.claims[seat]] ?? 0.3), {
          ability: role,
          seat,
          yes: true,
        });
      for (const seat of seats) add(0.35, { ability: role, seat, yes: false });
      break;
    case 'exorcist':
      for (const seat of seats) add(0.4, { ability: role, seat, curse: '' });
      break;
    case 'doctor':
    case 'bodydouble':
      for (const seat of seats)
        add(died.includes(seat) ? 0.1 : 0.4, { ability: role, seat });
      break;
    case 'hofmedium':
      for (const d of open.deaths.filter((x) => x.n < night))
        add(0.4, { ability: role, seat: d.seat });
      break;
  }
  return list;
}

const says = (night: number, result: Result): Claim => ({
  kind: 'result',
  night,
  result,
});
/**
 * Makes up what the roles a player says they have would have learned on every
 * night so far: the bluff's, and any other they told somebody.
 */
export function inventResults(
  sight: Sight,
  thought: Thought,
  draw: Draw,
): void {
  const { mind } = sight;
  if (mind.bluff) invent(sight, thought, draw, mind.bluff, mind.made);
  for (const [role, made] of Object.entries(mind.tales ?? {}))
    invent(sight, thought, (l) => draw(`${role} ${l}`), role, made);
}
function invent(
  sight: Sight,
  thought: Thought,
  draw: Draw,
  role: string,
  made: Learned[],
): void {
  const { mind, open } = sight;
  const today = lastNight(sight);
  const from = Math.max(1, (made.at(-1)?.night ?? 0) + 1);
  for (let night = from; night <= today; night++) {
    if (
      isDead(open, mind.seat) &&
      open.deaths.some((d) => d.seat === mind.seat && d.n < night)
    )
      return;
    const label = (l: string) => draw(`story ${night} ${l}`);
    let options = stories({ ...sight, thought, night, draw: label }, role);
    if (atLeast(mind.cpu.skill, 'Expert'))
      options = options.filter(
        (o) => !townIssue(says(night, o.value), mind.seat, today, open),
      );
    if (atLeast(mind.cpu.skill, 'Skilled'))
      for (const o of options.sort((a, b) => b.score - a.score).slice(0, 12))
        o.score -=
          0.3 * clashesWith(says(night, o.value), mind.seat, known(sight));
    if (!options.length) continue;
    made.push({
      night,
      result: settle(options, mind.cpu.randomness, label).value,
    });
  }
}
