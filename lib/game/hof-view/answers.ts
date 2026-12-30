// The answers of the Horrors of Fearville information roles, for the
// Storyteller's page.
import { CURSES, role, type Game, type Player } from '../types.ts';
import {
  carpenterGap,
  seatNeighbors,
  team,
  type Task,
} from '../rules/shared.ts';
import {
  numberOptions,
  seatedOptions,
  type AnswerParts,
} from '../rules/night-answer.ts';
import { sinfulDecides } from '../rules/identity.ts';
import {
  apothecaryAnswer,
  detectiveAnswer,
  exorcistAnswer,
  judgeAnswer,
  mayorGoodRoles,
  morticianFindIds,
  seenVisitors,
  trackedVisits,
} from '../hof/night.ts';
import { roles } from './fields.ts';

const yesNo = (yes: string, no: string) => [
  { value: 'Yes', label: yes },
  { value: 'No', label: no },
];
const held = (list: Player[]) =>
  list.map((q) => `${q.name} (${role(q.role)?.name})`).join(', ') || 'nobody';

/** The roles the Mayor may truthfully be shown, with who holds them. */
export function mayorTruth(g: Game, p: Player) {
  const roles = mayorGoodRoles(g, p);
  const holders = g.players
    .filter((q) => q.id !== p.id && !q.departed)
    .flatMap((q) =>
      [q.role, q.curse === 'fractured' ? q.fractured : '']
        .filter((id) => id && roles.includes(id))
        .map((id) => `${role(id!)?.name} (${q.name})`),
    );
  const masks = g.bluffs.map((id) => role(id)?.name);
  return `Held by Good players: ${holders.join(', ') || 'none'}. Horror masks: ${masks.join(', ') || 'none chosen'}.`;
}

export function hofNightAnswer(
  g: Game,
  t: Task,
  p: Player,
): AnswerParts | null {
  switch (t.role) {
    case 'apothecary':
      return {
        kind: 'choice',
        label: 'Feared tonight?',
        options: yesNo('Yes', 'No'),
        picks: 1,
        tell: ([q]) => ({ values: [apothecaryAnswer(q)] }),
      };
    case 'detective':
      return {
        kind: 'choice',
        label: 'Is either a Horror?',
        options: yesNo('Yes', 'No'),
        picks: 2,
        tell: ([a, b]) => ({
          values: [detectiveAnswer(g, a, b)],
          ...(sinfulDecides(g, [a, b]) && { open: true as const }),
        }),
      };
    case 'judge':
      return {
        kind: 'choice',
        label: 'Their alignments',
        options: yesNo('The same', 'Different'),
        picks: 2,
        tell: ([a, b]) => ({ values: [judgeAnswer(g, a, b)] }),
      };
    case 'carpenter':
      return {
        kind: 'number',
        label: 'Seats apart',
        options: numberOptions(
          Math.floor(g.players.filter((q) => !q.departed).length / 2),
        ),
        tell: () => {
          const gap = carpenterGap(g);
          return gap === null ? null : { values: [String(gap)] };
        },
      };
    case 'tracker':
      return {
        kind: 'names',
        label: 'Players they visited',
        options: seatedOptions(g),
        nothing: 'nobody',
        nothingLabel: 'Nobody',
        picks: 1,
        tell: ([q]) => ({ values: trackedVisits(g, q.id) }),
      };
    case 'watchman':
      return {
        kind: 'names',
        label: 'Players who visited',
        options: seatedOptions(g),
        nothing: 'nobody',
        nothingLabel: 'Nobody',
        picks: 1,
        tell: ([q]) => ({ values: seenVisitors(g, q.id, p.id) }),
      };
    case 'mortician':
      return {
        kind: 'names',
        label: 'Roles that visited',
        options: roles(),
        nothing: 'none',
        nothingLabel: 'No role',
        picks: 1,
        tell: ([q]) => ({ values: morticianFindIds(g, q.id, p.id) }),
      };
    case 'exorcist':
      return {
        kind: 'choice',
        label: 'Curse',
        options: [
          { value: 'none', label: 'No curse' },
          ...CURSES.map((k) => ({ value: k.id, label: k.name })),
        ],
        picks: 1,
        tell: ([q]) => ({ values: [exorcistAnswer(g, q)] }),
      };
    case 'sheriff':
    case 'hoflibrarian': {
      const want = t.role === 'sheriff' ? 'minion' : 'townsfolk';
      return {
        kind: 'fields',
        label: 'What they learn',
        fields: ['target', 'target2', 'reveal'],
        truth: `${want === 'minion' ? 'Haunts' : 'Villagers'}: ${held(
          g.players.filter(
            (q) => !q.departed && q.id !== p.id && team(q.role) === want,
          ),
        )}.`,
      };
    }
    case 'mayor':
      return {
        kind: 'fields',
        label: 'What they learn',
        fields: ['good1', 'good2', 'mask'],
        truth: mayorTruth(g, p),
      };
    case 'teacher':
      return {
        kind: 'fields',
        label: 'What they learn',
        fields: ['reveal'],
        truth: `Neighbors: ${held(seatNeighbors(g, p))}.`,
      };
  }
  return null;
}
