// Words into tokens for the parser: how a message is cleaned, and which words
// are a player's name or a role's. A name is taken only where it can mean one
// player and nothing else; every other word that could be a name becomes
// `~`, which no rule in parse.ts accepts.
import type { ReadContext } from './types.ts';

/** Lower case, plain quotes and spaces, no accents, emoji or hidden marks. */
export const plain = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/[‘’‛′`´]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\p{Extended_Pictographic}|\p{Cf}|\p{Emoji_Modifier}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The words of a name as they would be typed. */
const nameWords = (name: string) =>
  plain(name)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const set = (words: string) => new Set(words.trim().split(/\s+/));

/**
 * The words the grammar itself uses. A player whose name is one of them is
 * meant only when the name is written with an @.
 */
const GRAMMAR = set(`
  a about actually all also always am an and are as at bad back be because been
  being believe bet but by can cannot claim claimed claiming claims day demon
  did different do dont either else ever everybody everyone evil false first
  followed for forget from get go going good got guess guilty has haunt have he
  her here him his hopefully horror how i if ignore in innocent into is it its
  join joking just kill know last let lied like lying me meant minion mind my
  nah neither never nice night no nobody nope nor not nothing now of off ok okay
  on once one only or other our out people plan player players probably real
  really right role said same saw say saying says scum she should side sir so
  someone still sure suspect take team tell than that the their them then there
  they think this though to today told tomorrow tonight too town true trust two
  uh um us village villager visited vote voted voting wait was we well were what
  when who why will with would wrong yeah yep yes you your
`);

/**
 * Everyday words that are not a shortened name, whatever a player at the
 * table is called.
 */
const EVERYDAY = set(`
  able ago air any ask art away bar bed best big bit black blue bob box boy bro
  bus came can car case cat cause come con cool cut dad damn dark date dead deal
  den dog done door down due each ear early eat edge end even eye face fact fair
  far fast fell few find fire five folks food four free fun game gave gen girl
  give glad gone gonna guy guys had half hand hang hard has head hear heard help
  hen hey high hit hold home hope hour house huh idea inn jam jan job jon joy
  keep kept key kid kind king knew large late later leave left less lie life
  light line list live long look lost lot loud love low luck mad made main make
  man many map mar mark mat max may maybe mean men met might mine miss mom moon
  more most move much must name near need new next nick nine none note odd oh old
  open own pal part pass past pat pay pen per pet pick play point pop power put
  quick quiet quit ran rat rather ray read red rest rich ring rob room rose
  round rule run sad safe sake sal sam save seat see seem seen self send set
  seven shame shot shut sick sign sin sit six small smart son song soon sorry
  sort spot star start stay step stop story such sun sus swear ted ten thank
  thanks thing third three tie till time tin tip tired top toward town trap tree
  trick turn under until use used very via view wanna want war warm watch way
  weird went wet while white whole wife wild win wise wish within word work world
  worst year yet young zero
`);

export type Lexicon = {
  /** Every way to write each player's name, longest first. */
  names: { words: string[]; seat: string; sure: number }[];
  /** Words that could mean more than one player. */
  unclear: ReadonlySet<string>;
  /** Words that are a player's name only after an @. */
  marked: ReadonlyMap<string, string>;
  roles: { words: string[]; id: string; sure: number }[];
};

/** Common short forms of roles, used while the role is in the game. */
const SHORT_ROLES: Record<string, string> = {
  doc: 'doctor',
  det: 'detective',
  lib: 'librarian',
  exec: 'executioner',
};

export function lexicon(context: ReadContext): Lexicon {
  const roles: Lexicon['roles'] = context.roles.map((r) => ({
    words: nameWords(r.name),
    id: r.id,
    sure: 0,
  }));
  for (const [short, name] of Object.entries(SHORT_ROLES)) {
    const found = roles.filter((r) => r.words.join(' ') === name);
    if (found.length === 1)
      roles.push({ words: [short], id: found[0].id, sure: -0.05 });
  }
  const roleWords = new Set(roles.map((r) => r.words.join(' ')));
  const players = context.players.map((p) => ({
    seat: p.id,
    words: nameWords(p.name),
  }));
  // Every word somebody's name starts with or holds, and whose it could be.
  const owners = new Map<string, Set<string>>();
  const own = (word: string, seat: string) =>
    owners.set(word, (owners.get(word) ?? new Set()).add(seat));
  for (const { seat, words } of players) {
    if (words.length) own(words.join(' '), seat);
    if (words.length > 1) for (const word of words) own(word, seat);
  }
  const names: Lexicon['names'] = [];
  const unclear = new Set<string>();
  const marked = new Map<string, string>();
  const add = (words: string[], seat: string, sure: number) => {
    const key = words.join(' ');
    // Sharing the name of a whole other player, or a word of two names.
    if ((owners.get(key)?.size ?? 0) > 1) return void unclear.add(key);
    if (words.length === 1 && (GRAMMAR.has(key) || roleWords.has(key)))
      return void marked.set(key, seat);
    names.push({ words, seat, sure });
  };
  for (const { seat, words } of players) {
    if (!words.length) continue;
    const everyday = words.length === 1 && EVERYDAY.has(words[0]);
    add(words, seat, everyday ? -0.05 : 0);
    if (words.length > 1)
      for (const word of words)
        if (word.length > 2 && !EVERYDAY.has(word)) add([word], seat, -0.05);
        else if ((owners.get(word)?.size ?? 0) > 1) unclear.add(word);
  }
  names.sort((a, b) => b.words.length - a.words.length);
  roles.sort((a, b) => b.words.length - a.words.length);
  return { names, unclear, marked, roles };
}

/**
 * One letter wrong, missing, added or swapped with its neighbor, between the
 * first and the last: "hunted" and "trackers" are words of their own.
 */
function slip(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  if (a[0] !== b[0] || a.at(-1) !== b.at(-1)) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: string, n: number) => x.slice(i + n);
  return (
    rest(a, 1) === rest(b, 1) ||
    rest(a, 1) === rest(b, 0) ||
    rest(a, 0) === rest(b, 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, 2) === rest(b, 2))
  );
}

/** The one player whose name this word shortens, `~` for several, or none. */
function shortened(word: string, lex: Lexicon): string | null {
  if (word.length < 3 || GRAMMAR.has(word) || EVERYDAY.has(word)) return null;
  const seats = new Set(
    lex.names.filter((n) => n.words[0].startsWith(word)).map((n) => n.seat),
  );
  return seats.size > 1 ? '~' : ([...seats][0] ?? null);
}

/** Next to these "will" is somebody's name, never the verb. */
const AFTER_A_NAME = set(
  "is 's are was and or says said claims claimed thinks told came",
);
const BEFORE_A_NAME = set('on about suspect of for against accuse than');

/** A sentence as the grammar reads it, and what its words cost in certainty. */
export type Encoded = { text: string; cost: Map<string, number> };

/**
 * The words of one sentence with each name as `@<seat>` and each role as
 * `#<role>`. `cost` holds what a doubtful spelling takes off, by token.
 */
export function encode(words: readonly string[], lex: Lexicon): Encoded {
  const out: string[] = [];
  const cost = new Map<string, number>();
  const put = (token: string, sure: number) => {
    out.push(token);
    cost.set(token, Math.min(cost.get(token) ?? 0, sure));
  };
  const at = (i: number, entry: { words: string[] }) =>
    entry.words.every((w, k) => words[i + k] === w);
  for (let i = 0; i < words.length;) {
    const word = words[i];
    if (word === '@') {
      const next = words[i + 1];
      const named = lex.names.find((n) => at(i + 1, n));
      const seat = named?.seat ?? lex.marked.get(next);
      if (seat && !lex.unclear.has(next)) put('@' + seat, 0);
      else out.push('~');
      i += 1 + (named?.words.length ?? 1);
      continue;
    }
    const article = ['the', 'a', 'an'].includes(words[i - 1]);
    // "Will" is a verb almost everywhere: only where no verb can stand is it
    // the player.
    if (
      word === 'will' &&
      lex.marked.has(word) &&
      (AFTER_A_NAME.has(words[i + 1]) || BEFORE_A_NAME.has(words[i - 1]))
    ) {
      put('@' + lex.marked.get(word), -0.05);
      i++;
      continue;
    }
    const role = lex.roles.find((r) => at(i, r));
    // "Hunter is evil" where Hunter also plays: the role needs its article.
    if (role && lex.marked.has(word) && !article) {
      out.push('~');
      i += role.words.length;
      continue;
    }
    if (role) {
      put('#' + role.id, role.sure);
      i += role.words.length;
      continue;
    }
    const name = lex.names.find((n) => at(i, n));
    if (name) {
      put('@' + name.seat, name.sure);
      i += name.words.length;
      continue;
    }
    i++;
    if (lex.unclear.has(word)) {
      out.push('~');
      continue;
    }
    const short = shortened(word, lex);
    if (short) {
      if (short === '~') out.push('~');
      else put('@' + short, -0.08);
      continue;
    }
    const near =
      word.length > 5 && !GRAMMAR.has(word) && !EVERYDAY.has(word)
        ? lex.roles.filter(
            (r) => r.words.length === 1 && slip(word, r.words[0]),
          )
        : [];
    if (near.length === 1) put('#' + near[0].id, -0.06);
    else out.push(word);
  }
  return { text: out.join(' '), cost };
}
