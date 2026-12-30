import type { Level } from '../../rite/levels.ts';
import {
  cellKey,
  slotCells,
  type Slot,
  type SpellBoard,
  type VerseLine,
} from './board.ts';
import { spelledBy, type SpellDeal } from './deal.ts';

export type SpellStage = {
  /** What it is scored as; the board names the stage and not this. */
  level: Level;
  board: SpellBoard;
  /** The word of each slot. */
  words: string[];
};

/**
 * A stage by its answer: `{candle}` in the verse is a blank, and a word says
 * the square it starts on and its way. `shown` are the squares whose letters
 * are given.
 */
function stage(
  level: Level,
  letters: string,
  shown: string,
  text: { verse: string[]; words: Record<string, string> },
): SpellStage {
  const words = Object.keys(text.words);
  const slots = words.map((word): Slot => {
    const [at, way] = text.words[word].split(' ');
    const [x, y] = at.split(',').map(Number);
    return { x, y, down: way === 'down', length: word.length };
  });
  const letterAt = new Map(
    slots.flatMap((slot, i) =>
      slotCells(slot).map((cell, j) => [cellKey(cell), words[i][j]] as const),
    ),
  );
  const given = shown.split(' ').map((key) => {
    const [x, y] = key.split(',').map(Number);
    return { x, y, letter: letterAt.get(key)! };
  });
  const verse = text.verse.map((line): VerseLine =>
    line
      .split(/\{(\w+)\}/)
      .map((part, i) => (i % 2 ? words.indexOf(part) : part))
      .filter((part) => part !== ''),
  );
  return {
    level,
    board: { game: 'spell', letters, slots, given, verse },
    words,
  };
}

/** The ten stages of the campaign, each a kind of verse of its own. */
export const SPELL_STAGES: readonly SpellStage[] = [
  // Nursery rhyme.
  stage(1, 'nclaed', '2,2 3,3 3,5 5,2', {
    verse: [
      'Jack, light a {candle} and {lead} the way,',
      'the dead {dance} only until it is day.',
      'Down the {lane} and round the well,',
      'the {end} of the song is the morning bell.',
    ],
    words: {
      candle: '0,3 across',
      lead: '1,5 across',
      dance: '2,1 down',
      lane: '5,0 down',
      end: '0,1 across',
    },
  }),
  // Lullaby.
  stage(1, 'rfsote', '3,0 3,2 3,5 4,4', {
    verse: [
      'Hush now, little one, {rest} your head,',
      'the {forest} has come to lie by your bed.',
      '{soft} is the moss that covers your {toes},',
      'and over your heart it will plant a {rose}.',
    ],
    words: {
      rest: '1,0 across',
      forest: '0,5 across',
      soft: '1,2 across',
      toes: '4,2 down',
      rose: '1,0 down',
    },
  }),
  // Recipe.
  stage(1, 'tpooni', '2,1 3,0 3,2 5,1', {
    verse: [
      'One {pint} of rain and one crooked {pin}:',
      '{into} the {pot} let them both fall in.',
      'Stir till it whispers, and never sip:',
      'the {potion} remembers each curious lip.',
    ],
    words: {
      pint: '5,0 down',
      pin: '1,0 across',
      into: '2,0 down',
      pot: '0,2 down',
      potion: '0,2 across',
    },
  }),
  // Ghost story.
  stage(2, 'nheurt', '0,4 2,2 3,3 4,2', {
    verse: [
      'A {hunter} chased a {tune} in the trees',
      'to a {hut} and a {net} full of teeth and keys.',
      '“Too late to {turn},” hissed one by the fire,',
      '“but {run} if you like. I never tire.”',
    ],
    words: {
      hunter: '0,3 across',
      tune: '4,0 down',
      hut: '0,3 down',
      net: '0,0 across',
      turn: '2,0 down',
      run: '5,3 down',
    },
  }),
  // Epitaph.
  stage(2, 'ebtrha', '1,2 3,4 3,6 4,3', {
    verse: [
      'Tom Grimm lies here in {earth} so deep.',
      'His last {breath} was a curse, said in sleep.',
      'Put your {ear} to the stone and {hear} it yet,',
      'the {beat} of a {heart} that will not forget.',
    ],
    words: {
      earth: '0,2 across',
      breath: '0,6 across',
      ear: '2,0 down',
      hear: '2,4 across',
      beat: '0,1 down',
      heart: '4,2 down',
    },
  }),
  // Sea shanty.
  stage(2, 'smeart', '2,4 4,0 4,2 6,4', {
    verse: [
      'Heave! The {master} went down in May.',
      'Heave! The {rats} and the {mate} ran away.',
      'No {star} to steer by, no {meat} to eat,',
      'and over the {sea} comes the sound of feet.',
    ],
    words: {
      master: '1,2 across',
      rats: '6,2 down',
      mate: '0,4 across',
      star: '2,0 across',
      meat: '1,2 down',
      sea: '2,0 down',
    },
  }),
  // Letter.
  stage(2, 'rgeand', '3,4 4,2 4,5 5,4', {
    verse: [
      'My {dear}, shun the {garden} tonight.',
      'The roses turn {red} in the lantern light.',
      '{dare} you come {near}? {read} this first:',
      'it drank all of me, and it still has thirst.',
    ],
    words: {
      dear: '2,5 across',
      garden: '0,2 across',
      red: '1,0 across',
      dare: '3,2 down',
      near: '5,2 down',
      read: '1,0 down',
    },
  }),
  // Prophecy.
  stage(3, 'rtnheo', '2,1 3,2 4,3', {
    verse: [
      'A {horn} in the {north} will blow one {note},',
      'the {hero} will wake, a key in his throat.',
      'A crown is {torn} and {ten} kings groan,',
      'and a child of frost will take the {throne}.',
    ],
    words: {
      horn: '0,1 across',
      north: '3,1 down',
      note: '6,0 down',
      hero: '3,5 across',
      torn: '1,3 down',
      ten: '4,0 across',
      throne: '1,3 across',
    },
  }),
  // Riddle.
  stage(3, 'asohwd', '2,3 3,1 4,0', {
    verse: [
      '{who} walks behind you, leaving no track?',
      'Rain can’t {wash} me nor {ash} turn me black.',
      'You {saw} me at dusk. I {dash} from the light.',
      '{show} me a candle, I dance all the night.',
      'What am I? Only your {shadow}.',
    ],
    words: {
      who: '5,2 down',
      wash: '0,3 across',
      ash: '1,3 down',
      saw: '3,2 across',
      dash: '3,0 down',
      show: '0,0 down',
      shadow: '0,0 across',
    },
  }),
  // Binding spell.
  stage(3, 'rtahde', '3,3 4,2 4,6', {
    verse: [
      'Cold {earth} below, {red} moon ahead,',
      'I bind thee by a silver {thread}.',
      'One {heart}, one {tear}, one lowered {head}:',
      'wake now, and walk away from {death}.',
    ],
    words: {
      earth: '2,3 across',
      red: '0,2 across',
      thread: '1,6 across',
      heart: '4,0 down',
      tear: '3,1 across',
      head: '6,3 down',
      death: '2,2 down',
    },
  }),
];

/** A stage with every other word its letters spell. */
export function stageDeal({ board, words, level }: SpellStage): SpellDeal {
  const { all } = spelledBy(board.letters, level);
  return {
    board,
    answer: {
      words,
      extras: all.filter((word) => !words.includes(word)).toSorted(),
    },
  };
}
