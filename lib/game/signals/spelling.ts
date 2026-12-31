// One sentence's words and marks as the grammar spells them: contractions
// written out, chat shorthand and slips of the finger put right. A word is
// put right only where it can be no other word, and never when it is a
// player's name at this table.
import type { Lexicon } from './words.ts';

const CONTRACTIONS: Record<string, string> = {
  im: 'i am',
  "i'm": 'i am',
  ive: 'i have',
  "i've": 'i have',
  "i'd": 'i would',
  "i'll": 'i will',
  dont: 'do not',
  doesnt: 'does not',
  didnt: 'did not',
  isnt: 'is not',
  aint: 'is not',
  "ain't": 'is not',
  arent: 'are not',
  wasnt: 'was not',
  werent: 'were not',
  cant: 'can not',
  "can't": 'can not',
  cannot: 'can not',
  wont: 'will not',
  "won't": 'will not',
  wouldnt: 'would not',
  couldnt: 'could not',
  shouldnt: 'should not',
  hes: 'he is',
  shes: 'she is',
  theyre: 'they are',
  youre: 'you are',
  ur: 'you are',
  thats: 'that is',
  its: 'it is',
  "let's": 'let us',
  gotta: 'got to',
  gonna: 'going to',
  gunna: 'going to',
  wanna: 'want to',
  imma: 'i am going to',
  "i'ma": 'i am going to',
  yall: 'y all',
  "y'all": 'y all',
  def: 'definitely',
  defo: 'definitely',
  deffo: 'definitely',
  cuz: 'because',
  coz: 'because',
  cus: 'because',
  bc: 'because',
  cause: 'because',
  tho: 'though',
  u: 'you',
  r: 'are',
  n: 'and',
  '&': 'and',
  n8: 'night',
  every1: 'everyone',
  some1: 'someone',
};
/** Slips that are no word of their own. */
const SLIPS: Record<string, string> = {
  teh: 'the',
  hte: 'the',
  th: 'the',
  adn: 'and',
  nad: 'and',
  evill: 'evil',
  evel: 'evil',
  evli: 'evil',
  eivl: 'evil',
  evl: 'evil',
  gud: 'good',
  horro: 'horror',
  horrer: 'horror',
  thnk: 'think',
  thikn: 'think',
  thik: 'think',
  belive: 'believe',
  beleive: 'believe',
  siad: 'said',
  bak: 'back',
  bakc: 'back',
  tak: 'take',
  abt: 'about',
  abot: 'about',
  abotu: 'about',
  wat: 'what',
  wut: 'what',
  votin: 'voting',
  sry: 'sorry',
  srry: 'sorry',
  sory: 'sorry',
  jus: 'just',
  jsut: 'just',
  frm: 'from',
  ppl: 'people',
  getin: 'getting',
  rly: 'really',
  wiat: 'wait',
  waht: 'what',
  votign: 'voting',
  cmon: 'come on',
};
/** Long words of the grammar, known with one letter missing, twice or swapped. */
const LONG = [
  'horror',
  'voting',
  'checked',
  'innocent',
  'villager',
  'believe',
  'definitely',
  'probably',
  'investigated',
  'claiming',
  'nobody',
  'swear',
  'night',
  'joking',
];
/** Short words of any sentence, known with two neighbors swapped. */
const SHORT =
  'like much back just about wait what they that with evil this then have said know think good vote'.split(
    ' ',
  );
/** Letters held down: "eviiil", "nooo", "yesss". */
const HELD: readonly [RegExp, string][] = [
  [/^e+v+i+l+$/, 'evil'],
  [/^y+e+s+$/, 'yes'],
  [/^n+o+$/, 'no'],
  [/^go{2,}d+$/, 'good'],
  [/^h+o+r+o+r+$/, 'horror'],
];

/**
 * One letter missing, added or swapped with its neighbor, between the first
 * and the last. Another letter in its place makes another word too easily.
 */
export function slipped(a: string, b: string) {
  if (a[0] !== b[0] || a.at(-1) !== b.at(-1)) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: string, n: number) => x.slice(i + n);
  return (
    (a.length + 1 === b.length && rest(a, 0) === rest(b, 1)) ||
    (a.length === b.length + 1 && rest(a, 1) === rest(b, 0)) ||
    (a.length === b.length &&
      a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      rest(a, 2) === rest(b, 2))
  );
}
/** Two neighbors the other way around and every other letter in its place. */
function swapped(a: string, b: string) {
  const i = a.split('').findIndex((c, at) => c !== b[at]);
  return (
    i >= 0 &&
    a[i] === b[i + 1] &&
    a[i + 1] === b[i] &&
    a.slice(i + 2) === b.slice(i + 2)
  );
}
function spelled(word: string): string {
  if (Object.hasOwn(SLIPS, word)) return SLIPS[word];
  // "1000%" is as sure as "100%"; "30%" is not.
  if (/^\d{3,}%$/.test(word)) return '100';
  if (word.length < 3) return word;
  const held = HELD.find(([pattern]) => pattern.test(word));
  if (held) return held[1];
  if (word.length > 4) {
    // "jokign": the last two the other way around.
    const ends = word.slice(0, -2) + word.at(-1) + word.at(-2);
    const long = LONG.find((l) => slipped(word, l) || ends === l);
    if (long) return long;
  }
  return (
    SHORT.find((s) => s.length === word.length && swapped(word, s)) ?? word
  );
}

const SHORT_NIGHT = /^(?:n|night)(\d{1,2})$/;
/** Before these "'s" is "is"; anywhere else it may be an owner's. */
const IS_AFTER = new Set('he she it that who what there here this'.split(' '));

/** Sounds between words, which part "I think, um, I think" and nothing else. */
const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'er', 'erm']);

/** The words and marks of one sentence. `Good` for the side keeps its mark. */
export function wordsOf(sentence: string, lex: Lexicon): string[] {
  const out: string[] = [];
  const names = new Set(lex.names.flatMap((n) => n.words));
  const loud = !/\p{Ll}/u.test(sentence);
  for (const token of sentence
    .replace(/(?<=\p{L})-(?=\p{L})/gu, ' ')
    .match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*%?|[@,;:()\-–—/&+=¦]/gu) ?? []) {
    const word = token.toLowerCase();
    if (names.has(word)) {
      out.push(word);
      continue;
    }
    if (FILLERS.has(word)) continue;
    // "I am Good": written as the name of the side, not as praise.
    if (token === 'Good' && out.length && !loud) {
      out.push('goodside');
      continue;
    }
    const night = word.match(SHORT_NIGHT);
    if (night) {
      out.push('night', night[1]);
      continue;
    }
    if (Object.hasOwn(CONTRACTIONS, word)) {
      out.push(...CONTRACTIONS[word].split(' '));
      continue;
    }
    const [stem, tail] = word.split("'");
    if (tail === undefined) {
      // "annas evil": the name with its apostrophe left out.
      const bare = word.endsWith('s') ? word.slice(0, -1) : '';
      if (bare.length > 2 && names.has(bare)) out.push(bare, "'s");
      else out.push(spelled(word));
    } else if (tail === 's') out.push(stem, IS_AFTER.has(stem) ? 'is' : "'s");
    else if (tail === 't' && stem.endsWith('n'))
      out.push(stem.slice(0, -1), 'not');
    else if (tail === 're') out.push(stem, 'are');
    else if (tail === 've') out.push(stem, 'have');
    else if (tail === 'll') out.push(stem, 'will');
    else if (tail === 'd') out.push(stem, 'would');
    else out.push(word);
  }
  return out;
}
