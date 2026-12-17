// Pictures for the Night Rite pattern guides. Each id names a small static
// scene that components/tutorials/rite-scenes.tsx draws with the live Night
// Rite art, so a guide always shows the pieces, vials, places, altar and
// grimoire exactly as the puzzle does.

export type RiteDiagram =
  | 'escape-goal'
  | 'escape-turns'
  | 'lab-pour'
  | 'lab-turns'
  | 'riddle-map'
  | 'riddle-cards'
  | 'riddle-terms'
  | 'ritual-roles'
  | 'ritual-book';

// Text alternative for each scene. Describe what the scene shows; tutorial
// rules apply, so never name a character or a team.
export const DIAGRAM_ALT: Record<RiteDiagram, string> = {
  'escape-goal':
    'The painted six by six board. The red carriage sits in the third row, and a dashed arrow leads it right, out through the gap in the fence. A log marked with an up-and-down arrow and a heap of rubble marked with a side-to-side arrow show that each piece slides only along its length.',
  'escape-turns':
    'Four seats in a ring around the red carriage: you, then players 2, 3 and 4. Arrows run from seat to seat, and you pass to the next player when your slides are done.',
  'lab-pour':
    'Two painted vials before and after a pour. The first holds blue under two red layers; the second holds purple under one red layer, with room for two more. After the pour the first holds only blue and the second holds purple under three red layers.',
  'lab-turns':
    'Four seats in a ring around a painted vial: you, then players 2, 3 and 4. Arrows run from seat to seat, and you pass to the next player when your pours are done.',
  'riddle-map':
    'The painted street with its five places from west to east: Library, Garden, House, Market, Graveyard. Under each place is an empty spot for a person and one for an activity.',
  'riddle-cards':
    'Four numbered clue cards. Cards 1 and 2 are open on the Rite’s first night and show example clues. Card 3 stays locked until the Rite’s second night and card 4 until its third.',
  'riddle-terms':
    'Four rows of the five places, west to east. Next door: A at the Garden and B at the House. Directly west of: A at the House and B at the Market. Somewhere west of: A at the Library and B at the Market. One end of the street: the Library and the Graveyard.',
  'ritual-roles':
    'Three parts of one ritual, left to right: the omens tablet with three sets of symbols, read aloud; the closed grimoire that turns them into settings; and the altar’s candles, set by the performer.',
  'ritual-book':
    'A grimoire entry on parchment: a skull, a waxing crescent and a flying crow point to the chalice filled to Full. Beside it, a skull and a skull and crossbones are crossed out, because look-alike symbols never share a set.',
};

// Every guide picture id, in guide order.
export const RITE_DIAGRAMS = Object.keys(DIAGRAM_ALT) as RiteDiagram[];
