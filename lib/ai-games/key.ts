// What each setting of an AI game means, in words for whoever chooses it.
// The numbers are read from the code that plays by them. A new style,
// archetype, skill, speed or setting has to be explained here
// (tests/ai-key.test.ts).
import {
  ARCHETYPES,
  HUNCHES,
  SKILLS,
  type Archetype,
  type HunchKind,
  type Skill,
} from '../game/cpu/types.ts';
import {
  STYLE_PARTS,
  STYLES,
  type StyleId,
  type StyleWeights,
} from '../game/storyteller/styles.ts';
import { AVERAGE, PART_IDS, PARTS } from './enjoyment.ts';
import { HUNCH_NAMES } from './entries.ts';
import { capital } from './figures.ts';
import { speedName, SPEEDS, type Speed } from './settings.ts';

export type Topic =
  | 'style'
  | 'archetype'
  | 'skill'
  | 'hunches'
  | 'speed'
  | 'enjoyment';
export type Entry = {
  name: string;
  says: readonly string[];
  lists: readonly {
    title?: string;
    items: readonly (readonly [name: string, means: string])[];
  }[];
};

const PART: Record<keyof StyleWeights, string> = {
  connection:
    'Clues that build on, or pay off, a story already running at the table.',
  deduction:
    'Clues that tell the player something new and narrow down who is who.',
  pacing:
    'Clues that raise a question while the table is quiet, and that settle one when it is heated.',
  opportunity:
    'Clues for living players, who can still act on them. Every answer for one player gets the same, so it hardly ever decides which one wins.',
  variety: 'Clues about another kind of role than the last few were about.',
};
const STYLE: Record<StyleId | 'custom', string> = {
  balanced: 'What real tables use.',
  generous: 'Tells players the most.',
  stingy: 'Does not count how much a clue tells.',
  dramatic: 'Follows the story and the mood of the table.',
  neutral: 'Scores nothing. Every answer is drawn at random.',
  custom:
    'Your own weights. They are scaled so that they add up to 100%, whatever you set.',
};
const ARCHETYPE: Record<Archetype, string> = {
  Sleuth:
    'Asks the most questions, takes people aside the most, and keeps to whoever they suspected first.',
  Leader:
    'Talks the most and mostly to everybody, is the first to say what they are and the readiest to nominate.',
  Follower:
    'Follows the loudest player and the vote of the table more than the others do, and seldom nominates.',
  Quiet: 'Speaks little, and is slow to nominate or to vote for an execution.',
  Bluffer:
    'Talks a lot, but keeps their role to themselves for two days even when they are Good. When they lie, an able one picks a bolder role to hide behind, and they tell two people two stories most readily.',
  Chaotic: 'Moved by a mood that changes with every choice.',
  Breaker:
    'Makes odd moves and tries ones the rules refuse. For testing: it is never drawn by itself.',
};
const SKILL: Record<Skill, string> = {
  New: 'Gives some weight to the reason for an accusation and ignores most other evidence. Trusts whoever confides in them and tells their role early. When they lie, they forget who heard which story.',
  Casual:
    'Uses some of what people claim and say they learned, and allows a little for who says it.',
  Skilled:
    'Uses most of that, and who visited and voted for whom. Allows for answers that may be false, and keeps a strong role from players they do not trust.',
  Expert:
    'Uses all of it in full and gives a hunch almost no weight. Never says what the table can see is untrue.',
};
const HUNCH: Record<HunchKind, string> = {
  near: 'Another choice looked almost as good.',
  gut: 'A good or bad feeling about somebody, which lasts three days.',
  first: 'They keep to whoever they suspected first.',
  follow: 'They do what most of the table, or the loudest player, does.',
  slip: 'They forget or mix up something they learned at night.',
};
const SPEED: Record<Speed, string> = {
  1: 'As long as a real table would take.',
  2: 'Twice as fast.',
  4: 'Four times as fast.',
  8: 'Eight times as fast.',
  100: 'Ten players in about half a minute. Nobody can follow it: each log opens when its game is over.',
};

const given = (weights: StyleWeights | null) =>
  weights
    ? ` ${STYLE_PARTS.map((p) => `${capital(p)} ${weights[p]}%`).join(', ')}.`
    : '';
export const KEY: Record<Topic, Entry> = {
  style: {
    name: 'Style',
    says: [
      'The style decides how the AI Storyteller scores each answer it could give a player. The highest score wins. It only chooses between answers the rules allow.',
      'A clue about players who were already pointed at loses a little.',
    ],
    lists: [
      {
        title: 'What each part rewards',
        items: STYLE_PARTS.map((p) => [capital(p), PART[p]]),
      },
      {
        title: 'What each style gives them',
        items: [
          ...Object.entries(STYLES).map(
            ([id, { name, weights }]) =>
              [name, STYLE[id as StyleId] + given(weights)] as const,
          ),
          ['Custom', STYLE.custom],
        ],
      },
    ],
  },
  archetype: {
    name: 'Archetype',
    says: [
      'How a player behaves, whatever they know. On Random it is drawn again for every game.',
    ],
    lists: [{ items: ARCHETYPES.map((a) => [a, ARCHETYPE[a]]) }],
  },
  skill: {
    name: 'Skill',
    says: [
      'How much of what they could know a player uses. On Random it is drawn again for every game.',
    ],
    lists: [{ items: SKILLS.map((s) => [s, SKILL[s]]) }],
  },
  hunches: {
    name: 'Hunches',
    says: [
      'How often, from 0 to 100, a player follows a hunch instead of making their best choice. At 0 they never do. No hunch works against their own side, and small mistakes are more common than large ones.',
      'Skill decides how large a mistake it can be. The archetype decides which kinds are likely. The log marks each one and names its kind.',
    ],
    lists: [
      {
        title: 'The five kinds',
        items: HUNCHES.map((kind) => [capital(HUNCH_NAMES[kind]), HUNCH[kind]]),
      },
    ],
  },
  speed: {
    name: 'Speed',
    says: ['How fast the game plays. It never changes what happens.'],
    lists: [{ items: SPEEDS.map((s) => [speedName(s), SPEED[s]]) }],
  },
  enjoyment: {
    name: 'Enjoyment',
    says: [
      'An estimate of how much people would have enjoyed the game in each seat, from 0 to 10. Nobody played, so nobody could be asked. It is worked out from the log.',
      `The score of the table is ${AVERAGE}% the average of its players and ${100 - AVERAGE}% the average of its unhappiest quarter.`,
    ],
    lists: [
      {
        title: 'What it is made of',
        items: PART_IDS.map((p) => [
          `${PARTS[p].name}, ${PARTS[p].weight}%`,
          `${capital(PARTS[p].says)}.`,
        ]),
      },
    ],
  },
};
export const TOPICS = Object.keys(KEY) as Topic[];
