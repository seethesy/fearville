// Key game terms, shared by the web rules reference and role descriptions.
// Browsers and mobile shells consume these definitions through the shared web UI.
export type GlossaryTerm = {
  id: string;
  term: string;
  definition: string;
  example?: string;
};

export const GLOSSARY: GlossaryTerm[] = [
  {
    id: 'fear',
    term: 'Fear',
    definition:
      "A *feared* player's ability fails to work correctly, and they do not know. They may try to use their ability like normal, but either nothing will happen or information they learn may be false.",
  },
  {
    id: 'visit',
    term: 'Visit',
    definition:
      'Choosing a player with a nighttime ability may sometime *visit* them. A feared player still visits. If a visit is redirected, it lands on the new player instead.',
  },
  {
    id: 'save',
    term: 'Save',
    definition:
      "A *saved* player can't die that night, however many times they are attacked. Players can't save themselves.",
  },
  {
    id: 'revive',
    term: 'Revive',
    definition:
      'A *revived* player comes back to life at the next dawn after they die, or after the ability that revives them. They keep their role, their curse and what they have already used.',
  },
  {
    id: 'learn',
    term: 'Learn',
    definition:
      'The Storyteller privately tells you information that players cannot normally access. If you are feared or Drunk, what you learned may be false.',
  },
  {
    id: 'curse',
    term: 'Curse',
    definition:
      'A permanent effect on a Villager that hinders the Good team. A known curse is told to the player who has it; only the Storyteller knows about a hidden one.',
  },
  {
    id: 'break',
    term: 'Break',
    definition:
      'To *break* a curse is to remove it from the Villager who has it.',
  },
  {
    id: 'declare',
    term: 'Declare',
    definition:
      'Tell everyone during the day with the declaration button. Anyone can declare any of its roles, so it may be a lie.',
    example: '“I am the Vigilante, and I kill Player A.”',
  },
  {
    id: 'neighbor',
    term: 'Neighbor',
    definition:
      'The two players sitting next to you. Neighbors include both living and dead players unless an ability says otherwise, for example “living neighbors”.',
  },
  {
    id: 'mask',
    term: 'Horror mask',
    definition:
      'An out-of-play Villager role the Storyteller gives the Horror to *mask*-erade as.',
  },
];

export const glossaryTerm = (id: string) => GLOSSARY.find((t) => t.id === id);

// Word forms that link to a glossary entry inside role descriptions.
export const GLOSSARY_FORMS: Record<string, string> = {
  fear: 'fear',
  feared: 'fear',
  fears: 'fear',
  visit: 'visit',
  visits: 'visit',
  visited: 'visit',
  visiting: 'visit',
  save: 'save',
  saved: 'save',
  saves: 'save',
  revive: 'revive',
  revives: 'revive',
  revived: 'revive',
  learn: 'learn',
  learns: 'learn',
  curse: 'curse',
  curses: 'curse',
  cursed: 'curse',
  break: 'break',
  breaks: 'break',
  broken: 'break',
  declare: 'declare',
  declares: 'declare',
  declared: 'declare',
  declaration: 'declare',
  neighbor: 'neighbor',
  neighbors: 'neighbor',
  mask: 'mask',
  masks: 'mask',
  'horror mask': 'mask',
  'horror masks': 'mask',
};

// Terms whose words also have an everyday meaning, such as a vote that breaks a
// tie: they link only in a sentence that also has this word.
const LINKS_WITH: Record<string, RegExp> = { break: /\bcurse/i };

/** The sentence of a text that holds a place in it. */
function sentenceAt(text: string, at: number) {
  const before = text.slice(0, at).search(/[^.!?]*$/);
  const after = text.slice(at).search(/[.!?]/);
  return text.slice(before, after < 0 ? undefined : at + after);
}

// Splits text into plain strings and glossary links, so role descriptions can
// point at the definition of each key term.
export function glossarySegments(
  text: string,
  excludeId?: string,
): (string | { text: string; id: string })[] {
  const out: (string | { text: string; id: string })[] = [];
  const seen = new Set(excludeId ? [excludeId] : []);
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])(${Object.keys(GLOSSARY_FORMS)
      .sort((a, b) => b.length - a.length)
      .map((form) => form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|')})(?![\\p{L}\\p{N}_])`,
    'giu',
  );
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const id = GLOSSARY_FORMS[match[0].toLowerCase()];
    if (seen.has(id) || !glossaryTerm(id)) continue;
    const at = match.index ?? 0;
    if (LINKS_WITH[id] && !LINKS_WITH[id].test(sentenceAt(text, at))) continue;
    seen.add(id);
    if (at > last) out.push(text.slice(last, at));
    out.push({ text: match[0], id });
    last = at + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
