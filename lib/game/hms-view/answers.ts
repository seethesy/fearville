// The answers of the Divine Celestials information roles, for the
// Storyteller's page.
import { type Game, type Option, type Player } from '../types.ts';
import { ALLEGIANCES } from '../comet.ts';
import { nameOf } from '../engine/shared.ts';
import {
  astrologistOptions,
  hms,
  registersEvil,
  roleName,
  ST,
  stargazerVisitorIds,
  targetCount,
  type Task,
} from '../rules/shared.ts';
import { loverOf } from '../hms/star-crossed.ts';
import {
  numberOptions,
  seatedOptions,
  type AnswerParts,
} from '../rules/night-answer.ts';
import { insomniacReport, suggestions } from '../hms/suggestions.ts';
import { NO_VISITS, visitsTonight } from '../hms/quasar.ts';
import { listAnswer, listTask } from '../hms/vayu.ts';
import { oracleAnswer } from './oracle.ts';
import { prophetAnswer } from './prophet.ts';
import { taughtAnswer, WUKONG_ANSWER } from './wukong.ts';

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
  // The Halo and Comet read the player they visit.
  const reads = {
    picks: 1 as const,
    tell: ([q]: Player[]) => ({
      values: [suggestions(g, t, { id: '', target: q.id, target2: '' })],
    }),
  };
  switch (t.role) {
    case 'vayu':
      return t.key === listTask(p) ? listAnswer(g, p) : null;
    case 'quasar':
      return {
        kind: 'visits',
        label: 'Who visited whom',
        options: visitors(g),
        nothing: NO_VISITS,
        nothingLabel: 'Nobody',
        ...(!t.lesson && { when: { field: 'invoke', value: 'yes' } }),
        tell: () => ({ values: visitsTonight(g) }),
      };
    case 'oracle':
      return oracleAnswer(g, t, p);
    case 'comet':
      return {
        kind: 'choice',
        label: 'Announced at dawn',
        options: ALLEGIANCES.map((a) => choice(a)),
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
      return t.lesson ? taughtAnswer(g) : prophetAnswer(g, t, p);
    case 'wukong':
      return WUKONG_ANSWER;
    case 'stargazer': {
      const watched = hms(g).stargazer[p.id];
      // The first night picks the player; nothing is told yet.
      if (targetCount('stargazer', g, p) || !watched) return null;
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
    case 'starcrossed': {
      const lover = loverOf(g, p);
      return {
        kind: 'fields',
        label: 'What they learn',
        fields: ['lover', 'reveal'],
        truth: lover
          ? `Their lover is ${lover.name}, the ${roleName(lover.role)}.`
          : 'They have no lover.',
      };
    }
    case 'asterism': {
      const evil = g.players.filter(
        (q) => q.id !== p.id && registersEvil(g, q),
      );
      return {
        kind: 'fields',
        label: 'What they learn',
        fields: ['star1', 'star2', 'star3'],
        truth: `Players who count as Evil: ${evil.map((q) => q.name).join(', ') || 'nobody'}. The true answer has exactly one of them.`,
      };
    }
  }
  return null;
}
