// The game-end winner label and the sentence shown for it.
// `g.winner` (and each stored recap's `winner`) holds a label: the team
// ("Good"), optionally followed by " · " and a note. Horrors of Fearville
// appends the Traveler result ("Good · Travelers: Sam (Executioner) also win"
// or "Good · Travelers: none won"). A Jester wins alone, on no team:
// "Jester · Sam". Every screen that shows the winner
// renders `winnerSentence(label)`, so saved recaps read the same way; the
// game-end popup splits it into a short verdict and a line under it
// (`winnerVerdict`).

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
const JESTER = 'Jester';

/** Who a finished game went to: a team, or a Jester alone. */
export type WinningSide = 'good' | 'evil' | 'jester';
/** The side a winner label starts with; null when nobody won. */
export function winningSide(label: string): WinningSide | null {
  const side = /^(good|evil|jester)\b/i.exec(label.trim())?.[1];
  return (side?.toLowerCase() as WinningSide | undefined) ?? null;
}
/** The label of a game the Jester `name` won. */
export const jesterLabel = (name: string) => `${JESTER}${SEPARATOR}${name}`;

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
 * "Good wins and the Traveler Sam (Guardian) also wins",
 * "Evil wins and no Traveler wins" or "The Jester Sam wins alone". Labels
 * that name no winner (e.g. "Canceled by administration") are returned
 * unchanged.
 */
export function winnerSentence(label: string) {
  const { team, travelers, note } = parseWinner(label);
  const side = winningSide(label);
  if (!side) return label.trim();
  if (side === 'jester')
    return `The Jester${note ? ` ${note}` : ''} wins alone`;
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

/** The game-end popup's verdict: a short headline and the line under it. */
export type WinnerVerdict = {
  /** The winning side when the label names one; null for other endings. */
  side: WinningSide | null;
  /** "Good Wins", "Evil Wins", "Jester Wins", or the label as a sentence
   * for other endings. */
  headline: string;
  /** The Traveler result or another note, as a sentence; null when none. */
  detail: string | null;
};

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

function travelerLine(travelers: TravelerWinner[] | null) {
  if (!travelers) return null;
  if (!travelers.length) return 'No Traveler wins.';
  if (travelers.length === 1 && !travelers[0].role)
    return `Also winning: ${travelers[0].name}.`;
  const names = joinNames(travelers.map((t) => `${t.name} (${t.role})`));
  return travelers.length === 1
    ? `The Traveler ${names} also wins.`
    : `The Travelers ${names} also win.`;
}

/**
 * The winner label as a short headline ("Good Wins") and, on its own line,
 * any Traveler result ("The Traveler Sam (Guardian) also wins."), the
 * Jester's name or other note. Labels that name no winner (e.g. "Canceled by
 * administration") become the headline unchanged, with a full stop.
 */
export function winnerVerdict(label: string): WinnerVerdict {
  const { travelers, note } = parseWinner(label);
  const side = winningSide(label);
  if (!side)
    return {
      side,
      headline: label.trim() ? sentence(label.trim()) : 'The game is over.',
      detail: null,
    };
  if (side === 'jester')
    return {
      side,
      headline: 'Jester Wins',
      detail: note ? `${note} is the only winner.` : null,
    };
  return {
    side,
    headline: `${side === 'good' ? 'Good' : 'Evil'} Wins`,
    detail: note ? sentence(note) : travelerLine(travelers),
  };
}
