import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseWinner,
  travelerSuffix,
  winnerSentence,
  winnerVerdict,
} from '../lib/game/winner.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';

// One sentence for the popup title, phase header and Session Recap.
const label = (team: string, won: { name: string; role: string }[] | null) =>
  team + (won ? travelerSuffix(won) : '');

void test('no Travelers in the game reads "<Team> wins"', () => {
  assert.equal(winnerSentence(label('Good', null)), 'Good wins');
  assert.equal(winnerSentence(label('Evil', null)), 'Evil wins');
});

void test('one Traveler also winning is named once with a singular verb', () => {
  assert.equal(
    winnerSentence(label('Good', [{ name: 'Player 7', role: 'Guardian' }])),
    'Good wins and the Traveler Player 7 (Guardian) also wins',
  );
});

void test('several Travelers also winning are joined with "and"', () => {
  const two = [
    { name: 'P1', role: 'Researcher' },
    { name: 'P2', role: 'Executioner' },
  ];
  assert.equal(
    winnerSentence(label('Good', two)),
    'Good wins and the Travelers P1 (Researcher) and P2 (Executioner) also win',
  );
  assert.equal(
    winnerSentence(
      label('Evil', [...two, { name: 'Smith, Jo', role: 'Guardian' }]),
    ),
    'Evil wins and the Travelers P1 (Researcher), P2 (Executioner) and Smith, Jo (Guardian) also win',
  );
});

void test('Travelers in the game with none winning', () => {
  assert.equal(
    winnerSentence(label('Evil', [])),
    'Evil wins and no Traveler wins',
  );
});

void test('legacy combined recap strings show no doubled verb', () => {
  for (const [legacy, sentence] of [
    [
      'Good · Travelers: Player 7 (Guardian) also win',
      'Good wins and the Traveler Player 7 (Guardian) also wins',
    ],
    [
      'Good · Travelers: P1 (Researcher), P2 (Executioner) also win',
      'Good wins and the Travelers P1 (Researcher) and P2 (Executioner) also win',
    ],
    ['Evil · Travelers: none won', 'Evil wins and no Traveler wins'],
    ['Good', 'Good wins'],
  ]) {
    const text = winnerSentence(legacy);
    assert.equal(text, sentence);
    assert.doesNotMatch(text, /wins? wins|win wins|won wins/);
  }
  assert.deepEqual(parseWinner('Good · Travelers: none won'), {
    team: 'Good',
    travelers: [],
  });
});

void test('other labels stay readable', () => {
  assert.equal(
    winnerSentence('Good · The Storyteller was executed'),
    'Good wins · The Storyteller was executed',
  );
  assert.equal(
    winnerSentence('Canceled by administration'),
    'Canceled by administration',
  );
});

void test('the QAENDT fixture reads as one sentence', () => {
  const g = buildFixture('ended-traveler', Date.UTC(2026, 0, 1));
  assert.match(
    winnerSentence(g.winner),
    /^Good wins and the Traveler .+ \(Guardian\) also wins$/,
  );
});

// The game-end popup: a short headline, then the Traveler result on its own
// line.
void test('the verdict is a short headline with the Traveler result under it', () => {
  assert.deepEqual(winnerVerdict(label('Good', null)), {
    side: 'good',
    headline: 'Good wins.',
    detail: null,
  });
  assert.deepEqual(
    winnerVerdict(label('Evil', [{ name: 'Player 7', role: 'Guardian' }])),
    {
      side: 'evil',
      headline: 'Evil wins.',
      detail: 'The Traveler Player 7 (Guardian) also wins.',
    },
  );
  assert.equal(
    winnerVerdict(
      label('Good', [
        { name: 'P1', role: 'Researcher' },
        { name: 'Smith, Jo', role: 'Executioner' },
      ]),
    ).detail,
    'The Travelers P1 (Researcher) and Smith, Jo (Executioner) also win.',
  );
  assert.equal(winnerVerdict(label('Good', [])).detail, 'No Traveler wins.');
  assert.equal(
    winnerVerdict('Good · Travelers: Sam also win').detail,
    'Also winning: Sam.',
  );
});

void test('the verdict keeps other notes and endings readable', () => {
  assert.deepEqual(winnerVerdict('Good · The Storyteller was executed'), {
    side: 'good',
    headline: 'Good wins.',
    detail: 'The Storyteller was executed.',
  });
  assert.deepEqual(winnerVerdict('Canceled by administration'), {
    side: null,
    headline: 'Canceled by administration.',
    detail: null,
  });
  assert.equal(winnerVerdict('').headline, 'The game is over.');
  // The one-sentence form used elsewhere is unchanged.
  assert.equal(
    winnerSentence(label('Good', [{ name: 'Player 7', role: 'Guardian' }])),
    'Good wins and the Traveler Player 7 (Guardian) also wins',
  );
});
