import type { CaseScope, Logic, Triple } from '../rite/types.ts';

export type StoredCase = {
  scope: CaseScope;
  solution: Triple[];
  clues: { text: string; pattern: string; logic: Logic }[];
};
/**
 * The campaign of Crack the Case, easiest first. Everyone plays these very
 * cases, so one never changes once players have it; more go at the end. Names
 * are places in the lists of `lib/rite/grid/vocabulary.ts`. A clue's `logic`
 * says what its words mean.
 */
export const CAMPAIGN_CASES: StoredCase[] = [
  {
    scope: {
      suspects: [0, 1, 3],
      places: [0, 1, 2],
      activities: [13, 14, 15],
      scene: 0,
    },
    solution: [
      { character: 0, location: 0, activity: 15 },
      { character: 1, location: 2, activity: 13 },
      { character: 3, location: 1, activity: 14 },
    ],
    clues: [
      {
        text: 'The Detective spent the night in the Garden.',
        pattern: 'direct',
        logic: {
          t: 'is',
          a: { cat: 'location', id: 1 },
          b: { cat: 'character', id: 3 },
        },
      },
      {
        text: 'No one was playing chess in the Garden.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'activity', id: 13 },
          b: { cat: 'location', id: 1 },
        },
      },
      {
        text: 'The person who was playing chess was either the Detective or the Doctor.',
        pattern: 'either-or',
        logic: {
          t: 'oneOf',
          a: { cat: 'activity', id: 13 },
          bs: [
            { cat: 'character', id: 3 },
            { cat: 'character', id: 1 },
          ],
        },
      },
    ],
  },
  {
    scope: {
      suspects: [0, 1, 3],
      places: [0, 1, 2],
      activities: [2, 7, 15],
      scene: 2,
    },
    solution: [
      { character: 0, location: 1, activity: 7 },
      { character: 1, location: 0, activity: 2 },
      { character: 3, location: 2, activity: 15 },
    ],
    clues: [
      {
        text: 'The Detective was behind the killing.',
        pattern: 'direct',
        logic: {
          t: 'is',
          a: { cat: 'character', id: 3 },
          b: { cat: 'activity', id: 15 },
        },
      },
      {
        text: 'The Watchman wasn’t biking.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'character', id: 0 },
          b: { cat: 'activity', id: 2 },
        },
      },
      {
        text: 'Either the Watchman or the Detective was in the Garden.',
        pattern: 'either-or',
        logic: {
          t: 'oneOf',
          a: { cat: 'location', id: 1 },
          bs: [
            { cat: 'character', id: 0 },
            { cat: 'character', id: 3 },
          ],
        },
      },
    ],
  },
  {
    scope: {
      suspects: [0, 2, 4],
      places: [2, 3, 4],
      activities: [3, 5, 15],
      scene: 3,
    },
    solution: [
      { character: 0, location: 2, activity: 3 },
      { character: 2, location: 3, activity: 15 },
      { character: 4, location: 4, activity: 5 },
    ],
    clues: [
      {
        text: 'The Librarian was the killer.',
        pattern: 'direct',
        logic: {
          t: 'is',
          a: { cat: 'character', id: 2 },
          b: { cat: 'activity', id: 15 },
        },
      },
      {
        text: 'The Watchman was neither the killer nor painting.',
        pattern: 'neither-nor',
        logic: {
          t: 'none',
          a: { cat: 'character', id: 0 },
          bs: [
            { cat: 'activity', id: 15 },
            { cat: 'activity', id: 5 },
          ],
        },
      },
      {
        text: 'The Watchman wasn’t in the Graveyard.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'location', id: 4 },
          b: { cat: 'character', id: 0 },
        },
      },
    ],
  },
  {
    scope: {
      suspects: [1, 2, 4],
      places: [1, 2, 3],
      activities: [10, 13, 15],
      scene: 1,
    },
    solution: [
      { character: 1, location: 2, activity: 13 },
      { character: 2, location: 3, activity: 10 },
      { character: 4, location: 1, activity: 15 },
    ],
    clues: [
      {
        text: 'The one behind the killing spent the night next door to the chess player.',
        pattern: 'relational',
        logic: {
          t: 'rel',
          a: { cat: 'activity', id: 13 },
          b: { cat: 'activity', id: 15 },
          r: 'next',
        },
      },
      {
        text: 'The Doctor was at the House.',
        pattern: 'direct',
        logic: {
          t: 'is',
          a: { cat: 'location', id: 2 },
          b: { cat: 'character', id: 1 },
        },
      },
      {
        text: 'The Librarian stayed away from the Garden.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'character', id: 2 },
          b: { cat: 'location', id: 1 },
        },
      },
    ],
  },
  {
    scope: {
      suspects: [0, 1, 2],
      places: [2, 3, 4],
      activities: [7, 9, 15],
      scene: 4,
    },
    solution: [
      { character: 0, location: 3, activity: 7 },
      { character: 1, location: 4, activity: 15 },
      { character: 2, location: 2, activity: 9 },
    ],
    clues: [
      {
        text: 'The Librarian stayed away from the Graveyard.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'character', id: 2 },
          b: { cat: 'location', id: 4 },
        },
      },
      {
        text: 'The person who was writing was either the Doctor or the Librarian.',
        pattern: 'either-or',
        logic: {
          t: 'oneOf',
          a: { cat: 'activity', id: 9 },
          bs: [
            { cat: 'character', id: 1 },
            { cat: 'character', id: 2 },
          ],
        },
      },
      {
        text: 'Whoever did the killing was right next door to the Watchman.',
        pattern: 'relational',
        logic: {
          t: 'rel',
          a: { cat: 'activity', id: 15 },
          b: { cat: 'character', id: 0 },
          r: 'next',
        },
      },
    ],
  },
  {
    scope: {
      suspects: [0, 2, 3],
      places: [1, 2, 3],
      activities: [4, 8, 15],
      scene: 1,
    },
    solution: [
      { character: 0, location: 2, activity: 8 },
      { character: 2, location: 3, activity: 4 },
      { character: 3, location: 1, activity: 15 },
    ],
    clues: [
      {
        text: 'Whoever was at the House was neither the Librarian nor the Detective.',
        pattern: 'neither-nor',
        logic: {
          t: 'none',
          a: { cat: 'location', id: 2 },
          bs: [
            { cat: 'character', id: 2 },
            { cat: 'character', id: 3 },
          ],
        },
      },
      {
        text: 'The Detective stayed away from the Market.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'location', id: 3 },
          b: { cat: 'character', id: 3 },
        },
      },
      {
        text: 'The person who was asleep was right next door to the Watchman.',
        pattern: 'relational',
        logic: {
          t: 'rel',
          a: { cat: 'activity', id: 4 },
          b: { cat: 'character', id: 0 },
          r: 'next',
        },
      },
    ],
  },
  {
    scope: {
      suspects: [0, 3, 4],
      places: [0, 1, 2],
      activities: [12, 14, 15],
      scene: 0,
    },
    solution: [
      { character: 0, location: 2, activity: 14 },
      { character: 3, location: 1, activity: 12 },
      { character: 4, location: 0, activity: 15 },
    ],
    clues: [
      {
        text: 'The person who was drinking tea was right next door to the Garden.',
        pattern: 'relational',
        logic: {
          t: 'rel',
          a: { cat: 'activity', id: 14 },
          b: { cat: 'location', id: 1 },
          r: 'next',
        },
      },
      {
        text: 'The Watchman was either the killer or drinking tea.',
        pattern: 'either-or',
        logic: {
          t: 'oneOf',
          a: { cat: 'character', id: 0 },
          bs: [
            { cat: 'activity', id: 14 },
            { cat: 'activity', id: 15 },
          ],
        },
      },
      {
        text: 'Neither the Detective nor the Watchman spent the night in the Library.',
        pattern: 'neither-nor',
        logic: {
          t: 'none',
          a: { cat: 'location', id: 0 },
          bs: [
            { cat: 'character', id: 3 },
            { cat: 'character', id: 0 },
          ],
        },
      },
    ],
  },
  {
    scope: {
      suspects: [1, 2, 4],
      places: [1, 2, 3],
      activities: [6, 11, 15],
      scene: 2,
    },
    solution: [
      { character: 1, location: 3, activity: 11 },
      { character: 2, location: 1, activity: 6 },
      { character: 4, location: 2, activity: 15 },
    ],
    clues: [
      {
        text: 'The Librarian wasn’t the stargazer.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'character', id: 2 },
          b: { cat: 'activity', id: 11 },
        },
      },
      {
        text: 'The Mortician and the Librarian were next-door neighbours.',
        pattern: 'relational',
        logic: {
          t: 'rel',
          a: { cat: 'character', id: 4 },
          b: { cat: 'character', id: 2 },
          r: 'next',
        },
      },
      {
        text: 'Nobody in the Garden was stargazing.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'location', id: 1 },
          b: { cat: 'activity', id: 11 },
        },
      },
      {
        text: 'The Librarian and whoever did the killing were next-door neighbours.',
        pattern: 'relational',
        logic: {
          t: 'rel',
          a: { cat: 'character', id: 2 },
          b: { cat: 'activity', id: 15 },
          r: 'next',
        },
      },
    ],
  },
  {
    scope: {
      suspects: [0, 1, 2],
      places: [0, 1, 2],
      activities: [5, 9, 15],
      scene: 0,
    },
    solution: [
      { character: 0, location: 2, activity: 9 },
      { character: 1, location: 1, activity: 5 },
      { character: 2, location: 0, activity: 15 },
    ],
    clues: [
      {
        text: 'The Doctor spent the night next door to the Librarian.',
        pattern: 'relational',
        logic: {
          t: 'rel',
          a: { cat: 'character', id: 2 },
          b: { cat: 'character', id: 1 },
          r: 'next',
        },
      },
      {
        text: 'Whoever was in the Library was either the Librarian or the Doctor.',
        pattern: 'either-or',
        logic: {
          t: 'oneOf',
          a: { cat: 'location', id: 0 },
          bs: [
            { cat: 'character', id: 2 },
            { cat: 'character', id: 1 },
          ],
        },
      },
      {
        text: 'The Doctor didn’t do the killing.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'character', id: 1 },
          b: { cat: 'activity', id: 15 },
        },
      },
      {
        text: 'The person who was writing was neither in the Garden nor in the Library.',
        pattern: 'neither-nor',
        logic: {
          t: 'none',
          a: { cat: 'activity', id: 9 },
          bs: [
            { cat: 'location', id: 1 },
            { cat: 'location', id: 0 },
          ],
        },
      },
    ],
  },
  {
    scope: {
      suspects: [0, 2, 3],
      places: [2, 3, 4],
      activities: [0, 1, 15],
      scene: 2,
    },
    solution: [
      { character: 0, location: 2, activity: 15 },
      { character: 2, location: 4, activity: 0 },
      { character: 3, location: 3, activity: 1 },
    ],
    clues: [
      {
        text: 'Neither the Graveyard nor the House was where the one eating spent the night.',
        pattern: 'neither-nor',
        logic: {
          t: 'none',
          a: { cat: 'activity', id: 1 },
          bs: [
            { cat: 'location', id: 4 },
            { cat: 'location', id: 2 },
          ],
        },
      },
      {
        text: 'The Librarian stayed away from the Market.',
        pattern: 'negative',
        logic: {
          t: 'not',
          a: { cat: 'location', id: 3 },
          b: { cat: 'character', id: 2 },
        },
      },
      {
        text: 'The Librarian was in the Graveyard or else at the Market.',
        pattern: 'either-or',
        logic: {
          t: 'oneOf',
          a: { cat: 'character', id: 2 },
          bs: [
            { cat: 'location', id: 4 },
            { cat: 'location', id: 3 },
          ],
        },
      },
      {
        text: 'The Detective spent the night next door to the Librarian.',
        pattern: 'relational',
        logic: {
          t: 'rel',
          a: { cat: 'character', id: 2 },
          b: { cat: 'character', id: 3 },
          r: 'next',
        },
      },
    ],
  },
];
