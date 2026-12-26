import test from 'node:test';
import assert from 'node:assert/strict';

import {
  distributionText,
  phaseClock,
  phaseHeadline,
  setupKind,
  stageTitle,
} from '../app/table/page/phase.ts';

type Headed = Parameters<typeof phaseHeadline>[0];
type Setup = Parameters<typeof distributionText>[0];

const game = (
  phase: Headed['phase'],
  phaseLabel: string,
  day = 0,
  night = 0,
): Headed => ({ phase, phaseLabel, day, night, winner: '' });

void test('the headline is the phase, with the day above it by day', () => {
  assert.deepEqual(phaseHeadline(game('lobby', 'Lobby')), {
    title: 'Lobby',
    day: null,
  });
  assert.deepEqual(phaseHeadline(game('night', 'Night', 1, 2)), {
    title: 'Night 2',
    day: null,
  });
  assert.deepEqual(phaseHeadline(game('nomination', 'Nominations', 3, 2)), {
    title: 'Nominations',
    day: 'Day 3',
  });
  assert.deepEqual(
    phaseHeadline({ ...game('ended', 'Ended', 3, 3), winner: 'Good' }),
    { title: 'Good Wins', day: null, detail: null },
  );
  assert.deepEqual(
    phaseHeadline({
      ...game('ended', 'Ended', 3, 3),
      winner: 'Evil · Travelers: none won',
    }),
    { title: 'Evil Wins', day: null, detail: 'No Traveler wins.' },
  );
});

void test('a player’s title names who is on the block and asks the question; the Storyteller’s stays the phase', () => {
  const at = (phase: Headed['phase'], me: string, host = false) => ({
    phase,
    me,
    host,
    active: { target: 'b' },
    players: [
      { id: 'a', name: 'Ann' },
      { id: 'b', name: 'Bea' },
    ],
  });
  assert.equal(stageTitle(at('defense', 'a')), 'Bea');
  assert.equal(stageTitle(at('defense', 'b')), 'You are nominated');
  assert.equal(stageTitle(at('voting', 'a')), 'Execute Bea?');
  assert.equal(stageTitle(at('voting', 'b')), 'Execute you?');
  assert.equal(stageTitle(at('voting', 'a', true)), null);
  // A closed vote keeps its question while it is read out.
  const after = { ...at('nomination', 'a'), active: null };
  assert.equal(stageTitle(after, { target: 'b' }), 'Execute Bea?');
  assert.equal(stageTitle(after), null);
});

void test('the clock shows only while a timer runs or is paused', () => {
  const idle = { running: false, nightChoices: false, seconds: 0 };
  assert.equal(phaseClock({ ...idle, remaining: 0 }), null);
  assert.deepEqual(phaseClock({ ...idle, seconds: 42, remaining: 42 }), {
    seconds: 42,
    note: 'Paused',
    urgent: false,
  });
  assert.deepEqual(
    phaseClock({
      running: true,
      nightChoices: false,
      seconds: 90,
      remaining: 90,
    }),
    { seconds: 90, note: null, urgent: false },
  );
  assert.deepEqual(
    phaseClock({
      running: true,
      nightChoices: true,
      seconds: 15,
      remaining: 0,
    }),
    { seconds: 15, note: 'Night choices', urgent: true },
  );
});

void test('the role counts leave out Fools, and Travelers on Divine Celestials', () => {
  const counts = {
    townsfolk: 8,
    outsider: 0,
    traveler: 1,
    minion: 2,
    demon: 1,
  };
  const horrors: Setup = {
    script: 'horrorsPlus',
    roleDistribution: counts,
    customRoleDistribution: false,
    cursedCount: 2,
  };
  assert.equal(
    distributionText(horrors),
    '8 Villagers (2 Cursed) · 1 Traveler · 2 Haunts · 1 Horror',
  );
  assert.equal(setupKind(horrors), 'Standard');
  const celestials: Setup = {
    ...horrors,
    script: 'celestialsPlus',
    customRoleDistribution: true,
    cursedCount: 0,
  };
  assert.equal(
    distributionText(celestials),
    '8 Villagers · 2 Haunts · 1 Horror',
  );
  assert.equal(setupKind(celestials), 'Custom');
  assert.equal(distributionText({ ...horrors, roleDistribution: null }), null);
});
