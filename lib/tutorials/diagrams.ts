// Pictures for the Night Rite pattern guides. Each id names a small static
// scene that components/tutorials/rite-scenes.tsx draws with the live Night
// Rite art, so a guide always shows the pieces, vials, places, altar and
// grimoire exactly as the puzzle does.

export type RiteDiagram =
  | 'escape-goal'
  | 'escape-turns'
  | 'lab-pour'
  | 'lab-turns'
  | 'case-street'
  | 'case-clues'
  | 'case-terms'
  | 'ritual-roles'
  | 'ritual-book';

// Text alternative for each scene. Describe what the scene shows; tutorial
// rules apply, so never name a character or a team.
export const DIAGRAM_ALT: Record<RiteDiagram, string> = {
  'escape-goal':
    'The painted six by six board. The red carriage sits in the third row, and a dashed line leads it right, out through the gap in the fence. A log marked up and down and a heap of rubble marked side to side show that each block slides only along its line.',
  'escape-turns':
    'Four seats in a ring around the red carriage: you, then players 2, 3 and 4. Arrows run from seat to seat, and you pass to the next player when your slides are done.',
  'lab-pour':
    'Two painted vials before and after a pour. The first holds blue under two red layers; the second holds purple under one red layer, with room for two more. After the pour the first holds only blue and the second holds purple under three red layers.',
  'lab-turns':
    'Four seats in a ring around a painted vial: you, then players 2, 3 and 4. Arrows run from seat to seat, and you pass to the next player when your pours are done.',
  'case-street':
    'The painted street with its five places from west to east: Library, Garden, House, Market, Graveyard. Under each place is a round spot for a suspect and a square one for an activity. The Market’s square spot already holds the killing.',
  'case-clues':
    'Four clues. One is open, one is crossed out with a red line, the third stays locked until the Rite’s second night and the fourth until its third.',
  'case-terms':
    'Four rows of the five places, west to east. Next door: A at the Garden and B at the House. Directly west of: A at the House and B at the Market. Somewhere west of: A at the Library and B at the Market. One end of the street: the Library and the Graveyard.',
  'ritual-roles':
    'Three parts of one ritual, left to right: the omens tablet with three sets of symbols, read aloud; the closed grimoire that turns them into settings; and the altar’s candles, set by the performer.',
  'ritual-book':
    'A grimoire entry on parchment: a skull, a waxing crescent and a flying crow point to the chalice filled to Full. Beside it, a skull and a skull and crossbones are crossed out, because look-alike symbols never share a set.',
};

// Every guide picture id, in guide order.
export const RITE_DIAGRAMS = Object.keys(DIAGRAM_ALT) as RiteDiagram[];
