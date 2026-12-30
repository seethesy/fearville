// The answers of the Divine Celestials information roles, for the
// Storyteller's page.
import { type Game, type Option, type Player } from '../types.ts';
import { nameOf } from '../engine/shared.ts';
import {
  astrologistOptions,
  hms,
  registersEvil,
  roleName,
  ST,
  stargazerVisitorIds,
  team,
  type Task,
} from '../rules/shared.ts';
import {
  numberOptions,
  seatedOptions,
  type AnswerParts,
} from '../rules/night-answer.ts';
import { insomniacReport, suggestions } from '../hms/suggestions.ts';
import { roleList } from './fields.ts';

const choice = (value: string, label = value): Option => ({ value, label });
// A visit the Storyteller's own ability made is told as an unseen visitor.
const visitors = (g: Game) => [
  ...seatedOptions(g),
  ...(hms(g).stRole ? [choice(ST, 'an unseen visitor')] : []),
];

export function celestialAnswer(
  g: Game,
  t: Task,
  p: Player,
): AnswerParts | null {
  // The Quasar, Oracle, Halo and Comet read the player they visit.
  const reads = {
    picks: 1 as const,
    tell: ([q]: Player[]) => ({
      values: [suggestions(g, t, { id: '', target: q.id, target2: '' })],
    }),
  };
  switch (t.role) {
    case 'quasar':
      return {
        kind: 'choice',
        label: 'Are they a Villager?',
        options: [
          choice('Villager'),
          choice('not a Villager', 'Not a Villager'),
        ],
        ...reads,
      };
    case 'oracle':
      return {
        kind: 'choice',
        label: 'Their alignment',
        options: [choice('Good'), choice('Evil')],
        ...reads,
      };
    case 'comet':
      return {
        kind: 'choice',
        label: 'Announced at dawn',
        options: [choice('Evil'), choice('not Evil', 'Not Evil')],
        ...reads,
      };
    case 'halo':
      return {
        kind: 'number',
        label: 'Evil living neighbors',
        options: numberOptions(2, 0),
        ...reads,
      };
    case 'astronaut':
      return {
        kind: 'number',
        label: 'Seats to the nearest Evil player',
        options: [
          choice('none', 'No Evil player'),
          ...numberOptions(
            Math.floor(g.players.filter((q) => !q.departed).length / 2),
          ),
        ],
        tell: () => ({ values: [suggestions(g, t)] }),
      };
    case 'prophet':
      return {
        kind: 'names',
        label: 'Haunts and Horror in play',
        options: roleList((id) => ['minion', 'demon'].includes(team(id))),
        nothing: 'none',
        nothingLabel: 'No role',
        when: { field: 'invoke', value: 'yes' },
        tell: () => ({
          values: g.players
            .filter((q) => ['minion', 'demon'].includes(team(q.role)))
            .map((q) => q.role),
        }),
      };
    case 'stargazer': {
      const watched = hms(g).stargazer[p.id];
      // The first night picks the player; nothing is told yet.
      if (g.night === 1 || !watched) return null;
      return {
        kind: 'names',
        label: `Players who visited ${nameOf(g, watched)}`,
        options: visitors(g),
        nothing: 'nobody',
        nothingLabel: 'Nobody',
        tell: () => ({ values: stargazerVisitorIds(g, p) ?? [] }),
      };
    }
    case 'insomniac': {
      const report = insomniacReport(g, p);
      return {
        kind: 'report',
        label: 'Players who visited them',
        options: visitors(g),
        nothing: 'nobody',
        nothingLabel: 'Nobody',
        counts: {
          label: 'Living neighbors who visited someone',
          options: numberOptions(2, 0),
        },
        tell: () => ({
          values: report.visitors,
          count: String(report.out.length),
        }),
      };
    }
    case 'astrologist': {
      const left = astrologistOptions(g, p);
      return {
        kind: 'fields',
        label: 'What they learn',
        fields: ['reveal1'],
        truth: left.length
          ? `Villagers in play they have not been shown: ${left.map(roleName).join(', ')}.`
          : 'No Villager in play is left to show.',
      };
    }
    case 'guardianangel': {
      const ward = g.players.find((q) => q.id === p.charge);
      return ward
        ? {
            kind: 'fields',
            label: 'What they learn',
            fields: ['reveal'],
            truth: `The ward is ${ward.name}, the ${roleName(ward.role)}.`,
          }
        : null;
    }
    case 'asterism': {
      const evil = g.players.filter(
        (q) => q.id !== p.id && registersEvil(g, q),
      );
      return {
        kind: 'fields',
        label: 'What they learn',
        fields: ['star1', 'star2', 'star3'],
        truth: `Registering as Evil: ${evil.map((q) => q.name).join(', ') || 'nobody'}. The true answer has exactly one of them.`,
      };
    }
  }
  return null;
}
