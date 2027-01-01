// The Voodoo Doctor's one curse: on whom, on which night and which curse. An
// able player weighs the three together. Who can be chosen is on their own
// card, and what anybody holds is no more than what was claimed or seen.
import { heardBy } from './hearing.ts';
import { atLeast, nameOfRole, UNKNOWN_WORTH, WORTH } from './lore.ts';
import type { Thought } from './think.ts';
import type { Draw, Sight } from './types.ts';

type Ctx = Sight & {
  thought: Thought;
  draw: Draw;
  name: (id: string) => string;
};
type Scored = { score: number; why: string };

/** Roles that learn something on every night. */
const LEARNS = [
  'detective',
  'judge',
  'watchman',
  'tracker',
  'mortician',
  'apothecary',
  'exorcist',
];
/** Roles Good leans on every night without learning from them. */
const ACTS = ['doctor', 'bodydouble', 'hofmedium'];
/** Roles whose one night is over. */
const DONE = ['hoflibrarian', 'teacher', 'carpenter', 'mayor'];
type Kind = 'learns' | 'acts' | 'done' | 'other' | 'unknown';
const kindOf = (role: string): Kind =>
  !role
    ? 'unknown'
    : LEARNS.includes(role)
      ? 'learns'
      : ACTS.includes(role)
        ? 'acts'
        : DONE.includes(role)
          ? 'done'
          : 'other';

const FITS: Record<'drunk' | 'fractured', Record<Kind, number>> = {
  drunk: { learns: 1, acts: 0.8, other: 0.7, unknown: 0.7, done: 0.15 },
  fractured: { acts: 1, learns: 0.8, unknown: 0.65, other: 0.5, done: 0.3 },
};
const roleOf = ({ mind, thought }: Ctx, id: string) =>
  mind.glimpsed[id] || thought.claims[id] || '';

/** How well a curse suits a player, from 0 to 1, and what it would do. */
function fit(c: Ctx, id: string, curse: string): [number, string] {
  const kind = kindOf(roleOf(c, id));
  const claims = Object.entries(c.thought.claims);
  switch (curse) {
    case 'drunk':
      return [
        FITS.drunk[kind],
        'Everything they learn may be false, and they never know.',
      ];
    case 'fractured':
      return [FITS.fractured[kind], 'Half of their nights go wrong.'];
    case 'sinful': {
      const detective = claims.some(
        ([seat, role]) => role === 'detective' && seat !== id,
      );
      const trusted = kind !== 'unknown' && (c.thought.seems[id] ?? 0) < 0.1;
      return [
        0.35 + (detective ? 0.35 : 0.05) + (trusted ? 0.2 : 0),
        detective
          ? 'The Detective will take them for the Horror.'
          : 'They look like the Horror to a Detective.',
      ];
    }
    case 'vengeful': {
      const wrong = new Set(
        heardBy(c).flatMap(({ by, claim }) =>
          by === id &&
          claim.kind === 'accuse' &&
          claim.target !== c.mind.seat &&
          claim.target !== c.mind.boss &&
          !c.mind.mates.includes(claim.target)
            ? [claim.target]
            : [],
        ),
      ).size;
      return [
        0.2 + Math.min(0.6, 0.2 * wrong),
        wrong
          ? 'They suspect the wrong people, and will take one along.'
          : 'They may take a Good player with them.',
      ];
    }
    case 'amnesiac':
      return [0.08, 'They have seen their role already, so it does little.'];
    default:
      return [0.2, ''];
  }
}

/** The chance that a curse on a player is soon lost with them. */
function soonLost(c: Ctx, id: string): { chance: number; why: string } {
  // The town executes whoever it doubts most, so a lead over the rest counts
  // for more than the doubt itself.
  const doubts = Object.values(c.thought.seems).map((n) => n * n);
  const all = doubts.reduce((a, b) => a + b, 0) || 1;
  const doubt = (0.9 * (c.thought.seems[id] ?? 0) ** 2) / all;
  const ranked = Object.entries(c.thought.claims).sort(
    (a, b) => (WORTH[b[1]] ?? 0) - (WORTH[a[1]] ?? 0),
  );
  // Fear and the kill go to the best role anybody has claimed.
  const prey = c.view.night > 1 && ranked.length > 1 && ranked[0][0] === id;
  return {
    chance: Math.min(0.85, doubt + (prey ? 0.25 : 0)),
    why:
      doubt > 0.25
        ? ' But the town may execute them tomorrow.'
        : prey
          ? ' But they are the likeliest to be attacked.'
          : '',
  };
}

/** What a curse on a player is worth to this Voodoo Doctor. */
export function curseScore(c: Ctx, id: string, curse: string): Scored {
  if (c.mind.mates.includes(id) || c.thought.evil[id] === 1)
    return { score: 0, why: `${c.name(id)} is on my side.` };
  const { skill } = c.mind.cpu;
  const role = roleOf(c, id);
  const who = role
    ? `${c.name(id)} ${c.mind.glimpsed[id] ? 'is' : 'claims'} the ${nameOfRole(role)}, and a curse lasts all game.`
    : `${c.name(id)} has claimed no role, and a curse lasts all game.`;
  const worth = role ? (WORTH[role] ?? 0.2) : UNKNOWN_WORTH;
  const [suits, does] = fit(c, id, curse);
  if (!atLeast(skill, 'Casual')) {
    // A new player likes the sound of one curse as much as of the next.
    const whim = 0.4 * c.draw(`curse whim ${id} ${curse}`);
    return { score: 0.25 + 0.15 * worth + whim, why: `${who} ${does}` };
  }
  const taste = 0.12 * (c.draw(`curse taste ${curse}`) - 0.5);
  const value = worth * (0.35 + 0.65 * (suits + taste));
  if (!atLeast(skill, 'Skilled'))
    return { score: 0.1 + 0.8 * value, why: `${who} ${does}` };
  const lost = soonLost(c, id);
  return {
    score: 0.1 + 0.8 * value * (1 - lost.chance),
    why: `${who} ${does}${lost.why}`,
  };
}

/** What keeping the curse for another night is worth. */
export function curseWait(c: Ctx): Scored {
  const { skill, archetype } = c.mind.cpu;
  if (!atLeast(skill, 'Skilled'))
    return { score: 0.25, why: 'I may find a better moment.' };
  const known = c.open.seats.some(({ id }) => roleOf(c, id));
  if (known)
    return {
      score: 0.12,
      why: 'I know enough, and a curse kept hurts nobody.',
    };
  // Nothing tells one player from the next yet. Waiting a night may, but the
  // curse works for a night less, so it is a matter of temper.
  const patient = ['Sleuth', 'Quiet'].includes(archetype) ? 0.45 : 0.2;
  return c.view.night === 1 && c.draw('curse patience') < patient
    ? {
        score: 0.55,
        why: 'I cannot tell yet whose role is worth a curse, so I wait one night.',
      }
    : { score: 0.15, why: 'A curse hurts longest when it comes early.' };
}
