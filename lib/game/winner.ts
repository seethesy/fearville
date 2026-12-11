// FEAR-17: the game-end winner label and the sentence shown for it.
// `g.winner` (and each stored recap's `winner`) holds a label: the team
// ("Good"), optionally followed by " · " and a note. Horrors of Fearville
// appends the Traveler result ("Good · Travelers: Sam (Executioner) also win"
// or "Good · Travelers: none won"). Every screen that shows the winner
// renders `winnerSentence(label)`, so saved recaps read the same way.

export type TravelerWinner = { name: string; role: string };
export type WinnerLabel = {
  team: string;
  /** Winning Travelers; null when the game recorded no Traveler result. */
  travelers: TravelerWinner[] | null;
  /** Any other note after the team, e.g. "The Storyteller was executed". */
  note?: string;
};

const SEPARATOR = ' · ';
const TRAVELERS = 'Travelers: ';
const NONE = 'none won';
const ALSO = / also wins?$/;

/** The suffix Horrors of Fearville appends to the team when the game ends. */
export function travelerSuffix(won: TravelerWinner[]) {
  return won.length
    ? `${SEPARATOR}${TRAVELERS}${won.map((t) => `${t.name} (${t.role})`).join(', ')} also win`
    : `${SEPARATOR}${TRAVELERS}${NONE}`;
}

// "Sam (Executioner), Ana Lee (Guardian)" → name/role pairs. Names may hold
// commas; a role is the last parenthesised word group before ", " or the end.
function travelerList(text: string): TravelerWinner[] {
  const items: TravelerWinner[] = [];
  const pattern = /(.+?) \(([^()]+)\)(?:, |$)/y;
  let match: RegExpExecArray | null;
  while (pattern.lastIndex < text.length && (match = pattern.exec(text)))
    items.push({ name: match[1], role: match[2] });
  return pattern.lastIndex === text.length && items.length
    ? items
    : [{ name: text, role: '' }];
}

export function parseWinner(label: string): WinnerLabel {
  const cut = label.indexOf(SEPARATOR);
  if (cut < 0) return { team: label.trim(), travelers: null };
  const team = label.slice(0, cut).trim();
  const rest = label.slice(cut + SEPARATOR.length).trim();
  if (!rest.startsWith(TRAVELERS)) return { team, travelers: null, note: rest };
  const list = rest.slice(TRAVELERS.length).trim();
  if (list === NONE) return { team, travelers: [] };
  return { team, travelers: travelerList(list.replace(ALSO, '').trim()) };
}

function joinNames(names: string[]) {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/**
 * The winner as a sentence without a final full stop, e.g. "Good wins",
 * "Good wins and the Traveler Sam (Guardian) also wins" or
 * "Evil wins and no Traveler wins". Labels that do not start with a team
 * (e.g. "Canceled by administration") are returned unchanged.
 */
export function winnerSentence(label: string) {
  const { team, travelers, note } = parseWinner(label);
  if (!/^(good|evil)\b/i.test(team)) return label.trim();
  const base = `${team} wins`;
  if (note) return `${base}${SEPARATOR}${note}`;
  if (!travelers) return base;
  if (!travelers.length) return `${base} and no Traveler wins`;
  const names = joinNames(
    travelers.map((t) => (t.role ? `${t.name} (${t.role})` : t.name)),
  );
  const unparsed = travelers.length === 1 && !travelers[0].role;
  if (unparsed) return `${base} and ${names} also win`;
  return travelers.length === 1
    ? `${base} and the Traveler ${names} also wins`
    : `${base} and the Travelers ${names} also win`;
}
