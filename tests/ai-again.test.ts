// Settings used once more: at a table of another size, from an older build,
// from one game of a set, and on the deals that were played before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dealWords, type Kept } from '../lib/ai-games/again.ts';
import {
  draftIssue,
  newDraft,
  orderOf,
  redraft,
  roleNote,
  runOf,
  type Draft,
} from '../lib/ai-games/draft.ts';
import { againDraft, reopened } from '../lib/ai-games/reopen.ts';
import { presetsOf, randomSet } from '../lib/ai-games/role-sets.ts';
import { readRun, seedOf } from '../lib/ai-games/settings.ts';
import { styleOf } from '../lib/game/storyteller/styles.ts';
import { drawsFor } from '../lib/game/cpu/draw.ts';
import { settledSeat } from './ai-table.ts';

/** Ten players of Plus with these roles among the ones that were picked. */
function ten(keep: string[]): Draft {
  const draw = drawsFor('ten', 'roles');
  let n = 0;
  const picked = randomSet('horrorsPlus', 10, () => draw(String(n++)), keep)!;
  return redraft(newDraft(), {
    script: 'horrorsPlus',
    players: 10,
    from: 'picked',
    picked,
  });
}

void test('a whole set of roles fits a smaller or larger table, and says what became of it', () => {
  const plus = ten(['mayor', 'doctor']);
  assert.equal(draftIssue(plus), '');
  assert.equal(roleNote(plus), '');

  // Seven players are a table of Standard, which has no Mayor.
  const seven = redraft(plus, { script: 'horrors', players: 7 });
  assert.equal(draftIssue(seven), '');
  assert.match(roleNote(seven), /^Dropped: .*Mayor/);
  assert.ok(seven.picked.roles.includes('doctor'));
  assert.equal(seven.picked.roles.length, 7);
  // The same table, however it was come to.
  assert.deepEqual(
    redraft(redraft(plus, { players: 9 }), { script: 'horrors', players: 7 })
      .picked,
    seven.picked,
  );

  const twelve = redraft(plus, { players: 12 });
  assert.equal(draftIssue(twelve), '');
  for (const id of plus.picked.roles)
    assert.ok(twelve.picked.roles.includes(id), id);
  assert.match(roleNote(twelve), /^Drawn to fill the table: /);

  // Back at the size they were picked for, nothing is lost.
  const back = redraft(seven, { script: 'horrorsPlus', players: 10 });
  assert.deepEqual(back.picked, plus.picked);
  assert.equal(roleNote(back), '');

  // Picks of one's own are the new start.
  const own = redraft(twelve, { picked: twelve.picked });
  assert.equal(roleNote(own), '');
});

void test('a preset at another size goes on with its roles, one by one', () => {
  const [preset] = presetsOf('horrors', 9);
  const nine = redraft(redraft(newDraft(), { players: 9 }), {
    from: 'preset',
    preset: preset.id,
  });
  const six = redraft(nine, { players: 6 });
  assert.equal(draftIssue(six), '');
  assert.equal(six.from, 'picked');
  assert.match(roleNote(six), /^The preset is for 9 players.*Dropped: /);
  const back = redraft(six, { players: 9 });
  assert.deepEqual([back.from, back.preset], ['preset', preset.id]);
});

void test('a role that cannot stay on its seat is named', () => {
  const plus = redraft(newDraft(), { script: 'horrorsPlus', players: 10 });
  const seated = redraft(plus, {
    seats: plus.seats.with(1, { ...plus.seats[1], role: 'mayor' }),
  });
  const seven = redraft(seated, { script: 'horrors', players: 7 });
  assert.equal(seven.seats[1].role, '');
  assert.equal(roleNote(seven), 'Dropped: Mayor.');
  assert.equal(draftIssue(seven), '');
});

void test('settings that are opened again are what they were', () => {
  const d = redraft(ten(['mayor']), {
    games: 25,
    speed: 4,
    mix: { archetype: { Leader: 2 }, skill: { Expert: 'in' } },
  });
  d.seats = d.seats.with(3, {
    ...d.seats[3],
    cpu: { archetype: 'Quiet', skill: '', hunches: 45, randomness: 0 },
  });
  const kept = JSON.parse(JSON.stringify(runOf(d))) as unknown;
  const { draft, notes } = reopened(kept);
  assert.deepEqual(notes, []);
  assert.deepEqual(runOf(draft), kept);
  const [preset] = presetsOf('horrors', 6);
  const six = redraft(redraft(newDraft(), { players: 6 }), {
    from: 'preset',
    preset: preset.id,
  });
  assert.deepEqual(runOf(reopened(runOf(six)).draft), runOf(six));
});

void test('a game saved by an older build is opened as it was played', () => {
  // As the first build kept them: every player settled, no mix.
  const kept = {
    script: 'horrors',
    seats: Array.from({ length: 6 }, (_, i) => settledSeat(i)),
    roles: { from: 'random' },
    storyteller: {
      style: 'custom',
      weights: styleOf('dramatic').weights,
    },
    speed: 8,
    games: 50,
  };
  const { draft, notes } = reopened(JSON.parse(JSON.stringify(kept)));
  assert.deepEqual(notes, []);
  assert.deepEqual(runOf(draft), kept);
});

void test('settings with Randomness open with Hunches at the same figures, and the page says so', () => {
  const kept = JSON.parse(JSON.stringify(runOf(newDraft()))) as {
    seats: { cpu: Record<string, unknown> }[];
  };
  for (const [i, { cpu }] of kept.seats.entries()) {
    delete cpu.hunches;
    cpu.randomness = i * 5;
  }
  const { draft, notes } = reopened(kept);
  assert.deepEqual(notes, [
    'Randomness is gone. Hunches start at the same figures.',
  ]);
  const { seats } = readRun(runOf(draft));
  assert.deepEqual(
    seats.map((s) => [s.cpu.hunches, s.cpu.randomness]),
    seats.map((_, i) => [i * 5, 0]),
  );
});

void test('what can no longer be chosen becomes the closest thing, and is named', () => {
  const settings = runOf(ten(['mayor']));
  type Loose = {
    seats: { cpu: Record<string, unknown> }[];
    roles: { roles: string[] };
    mix: unknown;
    storyteller: unknown;
    speed: number;
  };
  const old = JSON.parse(JSON.stringify(settings)) as Loose;
  old.seats[0].cpu.archetype = 'Oracle';
  old.seats[1].cpu.skill = 'Master';
  old.seats[2].cpu.hunches = 'often';
  old.mix = { archetype: { Oracle: 2 }, skill: { Expert: 2 } };
  old.storyteller = { style: 'cruel', weights: null };
  old.speed = 16;
  old.roles.roles[0] = 'ferryman';
  const { draft, notes } = reopened(old);
  assert.deepEqual(notes, [
    'Oracle is gone from the table mix.',
    'Its speed is gone: 8x.',
    'The style Cruel is gone: Balanced.',
    'Mara was Oracle, which is gone: Random.',
    'Bram was Master, which is gone: Random.',
  ]);
  assert.match(roleNote(draft), /^Dropped: Ferryman\. Drawn to fill/);
  assert.equal(draftIssue(draft), '');
  assert.deepEqual(draft.mix, { archetype: {}, skill: { Expert: 2 } });
  assert.equal(draft.seats[2].cpu.hunches, 20);
  assert.doesNotThrow(() => readRun(runOf(draft)));
  // Even nothing at all opens as something that can be started.
  for (const nothing of [null, {}, { seats: 'x', roles: { from: 'preset' } }])
    assert.equal(draftIssue(reopened(nothing).draft), '');
  // Sizes that are no longer a table's.
  const large = reopened({ ...settings, script: 'horrors', games: 4000 });
  assert.equal(large.draft.players, 10);
  assert.match(large.notes.join(' '), /4000 games/);
  assert.equal(draftIssue(large.draft), '');
});

const run = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
void test('one game of a set opens with the players it had, and the set with its own', () => {
  const settings = runOf(
    redraft(newDraft(), {
      players: 5,
      games: 20,
      mix: { archetype: { Leader: 1 }, skill: {} },
    }),
  );
  const players = Array.from({ length: 5 }, (_, i) => {
    const { archetype, skill } = settledSeat(i).cpu;
    return { archetype, skill };
  });
  const kept: Kept = {
    run,
    games: 20,
    settings,
    game: { id: 7, players },
  };
  const one = againDraft(kept);
  assert.equal(one.games, 1);
  assert.deepEqual(
    runOf(one).seats.map(({ cpu }) => [cpu.archetype, cpu.skill]),
    players.map((p) => [p.archetype, p.skill]),
  );
  assert.ok(!('mix' in runOf(one)));
  assert.ok(!('deals' in orderOf(one)));
  const same = againDraft(kept, 'game', true);
  assert.deepEqual(orderOf(same).deals, { run, game: 7 });

  const set = againDraft(kept, 'set', true);
  assert.deepEqual(runOf(set), settings);
  assert.deepEqual(orderOf(set).deals, { run });
  const words = (d: Draft) => dealWords(d.again!, runOf(d));
  assert.match(words(set), /^The old deals in the same order/);
  assert.match(
    words(redraft(set, { games: 30 })),
    /The first 20 games have the old deals, the rest new ones\.$/,
  );
  // Another speed or style plays the same table; other players do not.
  assert.match(words(redraft(set, { speed: 1 })), /^The old deals/);
  for (const change of [
    { players: 6 },
    { mix: { archetype: { Leader: 2 }, skill: {} } },
    { seats: set.seats.with(0, { ...set.seats[0], role: 'doctor' }) },
  ] satisfies Partial<Draft>[])
    assert.match(words(redraft(set, change)), /no longer match/);
});

void test('a game has a seed of its own, or the one of the deal it plays again', () => {
  assert.equal(seedOf(run, 3, {}), 'aaaaaaaabb-3');
  const seeds = ['old-1', 'old-2'];
  assert.equal(seedOf(run, 2, { seeds }), 'old-2');
  assert.equal(seedOf(run, 3, { seeds }), 'aaaaaaaabb-3');
  // They come from the server, never from what a page sends.
  assert.ok(!('seeds' in readRun({ ...runOf(newDraft()), seeds })));
});
