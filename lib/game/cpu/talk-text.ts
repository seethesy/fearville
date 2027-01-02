// Every claim reads as a sentence, and as data. Nothing here decides
// anything.
import { curseDef } from '../types.ts';
import { nameOfRole } from './lore.ts';
import { groundKey, groundText } from './reasons.ts';
import type { Claim, Result } from './types.ts';

type Names = (id: string) => string;
const list = (items: string[], none: string) =>
  items.length > 1
    ? items.slice(0, -1).join(', ') + ' and ' + items.at(-1)
    : (items[0] ?? none);

export function resultText(night: number, r: Result, name: Names): string {
  const on = `On night ${night}`;
  switch (r.ability) {
    case 'detective':
      return `${on} I investigated ${name(r.seats[0])} and ${name(r.seats[1])}: ${r.yes ? 'Yes, one of them is the Horror' : 'No, neither is the Horror'}.`;
    case 'judge':
      return `${on} I compared ${name(r.seats[0])} and ${name(r.seats[1])}: ${r.same ? 'the same alignment' : 'different alignments'}.`;
    case 'hoflibrarian':
      return `One of ${name(r.seats[0])} and ${name(r.seats[1])} is the ${nameOfRole(r.role)}.`;
    case 'teacher':
      return `One of my neighbors, ${name(r.seats[0])} and ${name(r.seats[1])}, is the ${nameOfRole(r.role)}.`;
    case 'carpenter':
      return `The two closest Evil players sit ${r.gap} seat${r.gap === 1 ? '' : 's'} apart.`;
    case 'mayor':
      return `I learned three Villager roles: ${list(r.roles.map(nameOfRole), 'none')}. One of them is a Horror mask.`;
    case 'watchman':
      return `${on} I watched ${name(r.seat)}: ${r.visitors.length ? `${list(r.visitors.map(name), '')} came` : 'nobody came'}.`;
    case 'tracker':
      return `${on} I followed ${name(r.seat)}: they visited ${list(r.visited.map(name), 'nobody')}.`;
    case 'mortician':
      return `${on} I examined ${name(r.seat)}: ${
        r.roles.length
          ? `visited this game by ${list(
              r.roles.map((id) => `the ${nameOfRole(id)}`),
              '',
            )}`
          : 'no role had visited them'
      }.`;
    case 'apothecary':
      return `${on} ${name(r.seat)} was ${r.yes ? '' : 'not '}feared.`;
    case 'exorcist':
      return r.curse
        ? `${on} I broke ${name(r.seat)}’s curse: ${curseDef(r.curse)?.name ?? r.curse}.`
        : `${on} I visited ${name(r.seat)}: they had no curse.`;
    case 'doctor':
      return `${on} I visited ${name(r.seat)} to save them.`;
    case 'bodydouble':
      return `${on} I stood in for ${name(r.seat)}.`;
    case 'hofmedium':
      return `${on} I woke ${name(r.seat)}.`;
  }
}

/** What `by` says, in the first person. */
export function sentence(claim: Claim, by: string, name: Names): string {
  switch (claim.kind) {
    case 'role':
      return `I am the ${nameOfRole(claim.role)}.`;
    case 'result':
      return resultText(claim.night, claim.result, name);
    case 'told':
      return `${name(claim.by)} told me: “${sentence(claim.fact, claim.by, name)}”`;
    case 'accuse':
      return `I think ${name(claim.target)} is ${claim.of === 'horror' ? 'the Horror' : 'Evil'}${claim.ground ? groundText(claim.ground, by, name) : ''}.`;
    case 'defend':
      return claim.target === by
        ? 'I am not Evil.'
        : `I do not think ${name(claim.target)} is Evil.`;
    case 'dare':
      return 'If you doubt me, execute me.';
    case 'ask':
      return claim.about === 'role'
        ? `${name(claim.target)}, what is your role?`
        : `${name(claim.target)}, what have you learned?`;
    case 'vote':
      return `I plan to vote ${claim.yes ? 'yes' : 'no'} on ${name(claim.target)}.`;
  }
}

/** Two claims with the same key say the same thing. */
export function claimKey(c: Claim): string {
  switch (c.kind) {
    case 'role':
      return 'role ' + c.role;
    case 'result':
      return `result ${c.night} ${JSON.stringify(c.result)}`;
    case 'told':
      return `told ${c.by} ${claimKey(c.fact)}`;
    case 'accuse':
      return `accuse ${c.target} ${c.of}${c.ground ? ' ' + groundKey(c.ground) : ''}`;
    case 'defend':
      return 'defend ' + c.target;
    case 'dare':
      return 'dare';
    case 'ask':
      return `ask ${c.target} ${c.about}`;
    case 'vote':
      return `vote ${c.target} ${c.yes}`;
  }
}
