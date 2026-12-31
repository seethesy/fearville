// What players say their ability showed them about two players: whether one
// of them is the Horror, or that one of them holds a role.
import {
  bare,
  HORROR,
  N,
  one,
  ROLE,
  rule,
  type GrammarFacts,
  type Rule,
} from './phrases.ts';

const PAIR = `${N} (?:(?:and|or|with|&|/|\\+|vs) )?${N}`;
/** "And it came back a clear": what may stand before the answer itself. */
const SAID =
  '(?:(?:and|so|then|both|together|this time|again|still|but) )*(?:(?:i|it|they|that|this|we|which|that one|this one|the result|result|the answer|my answer|answer) )?(?:(?:got|get|was|were|is|said|says|came back|came up|came out|comes back|showed|returned|gave me|as|=|:) )*(?:(?:still|again|just|also) )*(?:(?:a|an|the) )?(?:(?:big|clear|hard|solid|firm|loud) )?';
const MEANS = `(?:(?:so|meaning|which means|that means|and) )?(?:(one of them (?:is|has to be|must be) ${HORROR})|(neither(?: of them| one)? is ${HORROR}))`;
const ANSWER = `${SAID}(?:(yes|no|positive|negative)(?: horror| on (?:them|both|that one|those two))?)?(?: ?${MEANS})?`;
function answered(word?: string, one?: string, none?: string) {
  const says = word
    ? word === 'yes' || word === 'positive'
      ? 'yes'
      : 'no'
    : undefined;
  const means = one ? 'yes' : none ? 'no' : undefined;
  // "Yes, neither is the Horror" is not an answer anybody can use.
  if (says && means && says !== means) return undefined;
  return says ?? means;
}
const checked = (
  a: string,
  b: string,
  answer: 'yes' | 'no' | undefined,
  confidence: number,
) =>
  answer && a !== b
    ? one({ kind: 'result', targets: [a, b], answer }, confidence)
    : null;
const oneOf = (a: string, b: string, role: string, confidence: number) =>
  a === b ? null : one({ kind: 'result', targets: [a, b], role }, confidence);

const CHECK =
  '(?:investigated|checked|check|looked at|looked into|peeked at|tested|examined|scanned|visited|did|picked|chose|asked about)';
/** Verbs that say it was a check only beside a night, a role or an ability. */
const TOOK = '(?:got|had|took|was|were|is|it was|that was)';
/** Where a clue came from: the speaker, or what their role is shown by. */
const SHOWN = `(?:(?:and |so )?(?:${[
  '(?:i )?(?:was|got|have been) (?:shown|told|given)',
  'i (?:learned|learnt|know|saw|got|have|had|found out)',
  '(?:got|had|learned|saw)',
  '(?:the|my) (?:pair|two|names) (?:is|was|were|are)',
  '(?:my )?gave me',
  'what my (?:card|book|info|sheet) (?:(?:really|actually) )?(?:says|said) is',
  '(?:(?:the|my(?: own)?) (?:game|book|card|cards|info|information|result|clue|clues|sheet|role|ability)|mine|it|they|the night) (?:showed|shows|gave|told|tells|says|said|is|was|gives)(?: me)?',
  'what (?:i was (?:told|shown|given)|(?:they|it) (?:showed|told|gave) me)(?: on night)? (?:is|was)',
].join('|')})(?: (?:that|about))? )`;
const ONE = '(?:one(?: of them)?)';
/** "Is the Judge": what one of the two is. Groups: the Horror, or a role. */
const HOLDS = `(?:is|'s|=|has to be|must be) (?:(${HORROR})|${ROLE})`;

/** One of two players named just before holds something. */
const holding = (
  [, a, b, horror, role]: RegExpMatchArray,
  { informed }: GrammarFacts,
  confidence: number,
) =>
  horror
    ? // Of the Horror it is a deduction unless their own ability said so.
      informed
      ? checked(a, b, 'yes', confidence)
      : null
    : oneOf(a, b, role, confidence);

export const RESULTS: Rule[] = [
  rule(`i (?:have )?${CHECK} ${PAIR} ${ANSWER}`, (m) =>
    checked(m[1], m[2], answered(m[3], m[4], m[5]), 0.95),
  ),
  bare(`(?!check )${CHECK} ${PAIR} ${ANSWER}`, (m) =>
    checked(m[1], m[2], answered(m[3], m[4], m[5]), 0.92),
  ),
  rule(`i (?:have )?${TOOK} ${PAIR} ${ANSWER}`, (m, { informed }) =>
    informed ? checked(m[1], m[2], answered(m[3], m[4], m[5]), 0.92) : null,
  ),
  bare(`${TOOK} ${PAIR} ${ANSWER}`, (m, { informed }) =>
    informed ? checked(m[1], m[2], answered(m[3], m[4], m[5]), 0.9) : null,
  ),
  rule(
    `my (?:first |second |third |last |other )?(?:check|checks|result|results|info|investigation|reading) (?:on|for|of|about|with|is|was|were) ${PAIR} ${ANSWER}`,
    (m) => checked(m[1], m[2], answered(m[3], m[4], m[5]), 0.94),
  ),
  rule(
    `(?:i )?(?:got|have|had|received) (?:a )?(yes|no) (?:on|for|about) ${PAIR}`,
    (m) => checked(m[2], m[3], answered(m[1]), 0.94),
  ),
  rule(
    `it was ${PAIR} that (?:got|gave me|came back|was|were) (?:a |the )?(yes|no)`,
    (m) => checked(m[1], m[2], answered(m[3]), 0.92),
  ),
  // "Bo and Dana, no": two names and an answer need the speaker's own check.
  rule(
    `${PAIR} (?:(?:(was|were|(came back|came up|gave me|got me|=|it was|that was|the answer was|answer was)) )?(?:a )?(?:(?:big|clear|hard|solid|firm) )?(yes|no)(?: ${MEANS})?)`,
    (m, facts) =>
      facts.informed || m[4]
        ? checked(m[1], m[2], answered(m[5], m[6], m[7]), 0.9)
        : null,
  ),
  rule(`${PAIR} ${ANSWER}`, (m, { informed }) =>
    informed && !/ (?:said|says|as) /.test(m[0])
      ? checked(m[1], m[2], answered(m[3], m[4], m[5]), 0.88)
      : null,
  ),
  // Said of themselves, "one of them is the Judge" is what a Librarian says.
  rule(
    `${SHOWN}?(?:one of|either|one of either|between)(?: my neighbors| my neighbours)? ${PAIR} (?:there )?(is|has to be|must be) (?:(${HORROR})|${ROLE})`,
    (m, facts) =>
      m[1] === m[2] || !(facts.informed || (m[3] === 'is' && m[5]))
        ? null
        : holding([m[0], m[1], m[2], m[4], m[5]], facts, 0.94),
  ),
  rule(`${SHOWN}${PAIR} (?:is|'s|=) (?:(${HORROR})|${ROLE})`, (m, facts) =>
    m[0].includes(` or @${m[2]} `)
      ? holding(m, { ...facts, informed: true }, 0.92)
      : null,
  ),
  rule(
    `${SHOWN}?(?:(?:it )?was |i was with )?${PAIR} (?:and )?(?:(?:it|they|he|she|the game|the book|i was told|was told) )?(?:(?:says?|said|told me|saying) )?(?:that )?${ONE} ${HOLDS}`,
    (m, facts) => holding(m, facts, 0.92),
  ),
  rule(
    `${SHOWN}?(?:(${HORROR})|${ROLE}) (?:is|has to be|must be) (?:either|one of|between) ${PAIR}`,
    (m, facts) =>
      facts.informed
        ? holding([m[0], m[3], m[4], m[1], m[2]], facts, 0.9)
        : null,
  ),
];
