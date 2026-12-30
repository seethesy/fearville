import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignLength, campaignPuzzle } from '../lib/puzzles/campaign.ts';
import type { SpellPuzzle } from '../lib/puzzles/room-deals.ts';
import {
  cellKey,
  gridSize,
  slotCells,
  type SpellBoard,
} from '../lib/puzzles/spell/board.ts';
import { wordTiers } from '../lib/puzzles/spell/words/words.ts';

const STAGES = Array.from(
  { length: campaignLength('spell') },
  (_, i) => campaignPuzzle('spell', i + 1) as SpellPuzzle,
);
/** The crossword with its answers, a given letter in capitals. */
function picture({ slots, given }: SpellBoard, words: readonly string[]) {
  const { columns, rows } = gridSize(slots);
  const grid = Array.from({ length: rows }, () => Array(columns).fill('.'));
  slots.forEach((slot, at) =>
    slotCells(slot).forEach(({ x, y }, i) => {
      assert.ok(['.', words[at][i]].includes(grid[y][x]), words[at]);
      grid[y][x] = words[at][i];
    }),
  );
  for (const { x, y, letter } of given) {
    assert.equal(grid[y][x], letter);
    grid[y][x] = letter.toUpperCase();
  }
  return grid.map((row) => row.join('')).join('/');
}
const text = ({ board, answer }: SpellPuzzle) =>
  board.verse
    .map((line) =>
      line
        .map((part) => (typeof part === 'string' ? part : answer.words[part]))
        .join(''),
    )
    .join(' / ');

void test('the ten stages stand in their order, with their squares and their given letters', () => {
  assert.deepEqual(
    STAGES.map(({ level, board, answer }) => [
      answer.words.find((word) => word.length === 6),
      level,
      picture(board, answer.words),
    ]),
    [
      ['candle', 1, '.....l/end..a/..A..N/canDle/..c.../.leAd.'],
      ['forest', 1, '.reSt./.o..../.soFt./.e..o./....E./forEst'],
      ['potion', 1, '.piN.p/..N..I/potIon/o.o..t/t.....'],
      ['hunter', 2, 'net.t./..u.u./..R.N./hunTer/U....u/t....n'],
      ['breath', 2, '..e.../b.a.../eArth./a...E./t.hEar/....r./breAth'],
      ['master', 2, '..stAr./..e..../.masTer/.e....a/maTe..T/.t....s'],
      ['garden', 2, '.red../.e..../gardEn/.d.a.e/...R.A/..deAr'],
      ['throne', 3, '....ten/hoRn..o/...O..t/.thrOne/.o.t.../.r.hero/.n.....'],
      ['shadow', 3, 'shadOw/h..A../o..saw/waSh.h/.s...o/.h....'],
      ['thread', 3, '....h../...tear/red.A../..eArth/..a.t.e/..t...a/.thrEad'],
    ],
  );
});

void test('a stage keeps its verse', () => {
  assert.deepEqual(STAGES.map(text), [
    'Jack, light a candle and lead the way, / the dead dance only until it is day. / Down the lane and round the well, / the end of the song is the morning bell.',
    'Hush now, little one, rest your head, / the forest has come to lie by your bed. / soft is the moss that covers your toes, / and over your heart it will plant a rose.',
    'One pint of rain and one crooked pin: / into the pot let them both fall in. / Stir till it whispers, and never sip: / the potion remembers each curious lip.',
    'A hunter chased a tune in the trees / to a hut and a net full of teeth and keys. / “Too late to turn,” hissed one by the fire, / “but run if you like. I never tire.”',
    'Tom Grimm lies here in earth so deep. / His last breath was a curse, said in sleep. / Put your ear to the stone and hear it yet, / the beat of a heart that will not forget.',
    'Heave! The master went down in May. / Heave! The rats and the mate ran away. / No star to steer by, no meat to eat, / and over the sea comes the sound of feet.',
    'My dear, shun the garden tonight. / The roses turn red in the lantern light. / dare you come near? read this first: / it drank all of me, and it still has thirst.',
    'A horn in the north will blow one note, / the hero will wake, a key in his throat. / A crown is torn and ten kings groan, / and a child of frost will take the throne.',
    'who walks behind you, leaving no track? / Rain can’t wash me nor ash turn me black. / You saw me at dusk. I dash from the light. / show me a candle, I dance all the night. / What am I? Only your shadow.',
    'Cold earth below, red moon ahead, / I bind thee by a silver thread. / One heart, one tear, one lowered head: / wake now, and walk away from death.',
  ]);
});

void test('every stage holds together', () => {
  const tiers = wordTiers();
  STAGES.forEach(({ board, answer, level, seed, campaignStage }, i) => {
    const { words, extras } = answer;
    assert.deepEqual([seed, campaignStage], [`campaign-spell-${i + 1}`, i + 1]);
    assert.equal(level, i < 3 ? 1 : i < 7 ? 2 : 3);
    assert.equal(board.given.length, level === 3 ? 3 : 4);
    assert.ok(!words.includes(board.letters));
    // Every word of the crossword stands in the verse once.
    assert.deepEqual(
      board.verse
        .flat()
        .filter((part) => typeof part === 'number')
        .toSorted((a, b) => a - b),
      [...words.keys()],
    );
    for (const word of [...words, ...extras]) {
      assert.ok(tiers.has(word), word);
      const letters = board.letters.split('');
      for (const letter of word) {
        const at = letters.indexOf(letter);
        assert.ok(at >= 0, `${word} of ${board.letters}`);
        letters.splice(at, 1);
      }
    }
    assert.ok(!extras.some((word) => words.includes(word)));
    assert.equal(new Set(extras).size, extras.length);
    assert.ok(!extras.includes('poo'));
    // No other word shows up between two that stand side by side.
    const own = new Set(board.slots.flatMap(slotCells).map(cellKey));
    for (const { x, y, down, length } of board.slots)
      for (const end of [-1, length])
        assert.ok(
          !own.has(
            cellKey({ x: x + (down ? 0 : end), y: y + (down ? end : 0) }),
          ),
        );
  });
  assert.throws(() => campaignPuzzle('spell', 11), /no such level/);
});
