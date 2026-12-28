// The sentences the parser knows, as patterns over tokens (words.ts): `@seat`
// is a player, `#role` a role and every other word is itself. Each pattern
// has to cover its whole clause, so a word it does not expect ("nobody thinks
// that…") leaves the clause unread instead of misread.
import type { Statement } from './types.ts';

type Found = {
  statements: Statement[];
  confidence: number;
  hedged?: boolean;
};
export type Rule = {
  pattern: RegExp;
  read: (m: RegExpMatchArray, facts: GrammarFacts) => Found | null;
  /**
   * The clause names no subject ("claiming Doctor"), so it is the speaker's
   * only where nobody else was talked about just before.
   */
  bare?: boolean;
};
export type GrammarFacts = {
  speaker: string;
  /** Whether a role is on the Evil side, as the public role list says. */
  evil: (role: string) => boolean;
  /** The message says that the speaker's own ability told them something. */
  informed: boolean;
};

const N = '@(\\S+)';
const PAIR = `${N} (?:(?:and|or|with|&|/|\\+|vs) )?${N}`;
const ADV =
  '(?:(?:definitely|clearly|obviously|surely|certainly|really|actually|just|totally|absolutely|completely|100(?: percent)?|so|very|still|for sure|genuinely|literally|also|both|now|honestly) )*';
const MAYBE =
  '(?:(?:probably|likely|most likely|very likely|almost certainly|prob|probs|prolly) )';
/** "I think", "I am pretty sure that", and how firm that is. */
const SURE = `i (?:(?:do|just|now|already|still) )*(?:know|am ${ADV}(?:certain|sure|positive|convinced)|swear|promise)(?: that)? `;
const THINK = `(?:i (?:(?:do|just|now|really|honestly|still|also|personally|strongly|genuinely|kinda|actually|definitely) )*(?:think|believe|suspect|reckon|feel|feel like|guess|bet|say)|(?:i am )?(?:pretty|fairly|quite|almost|mostly) (?:sure|certain|positive|convinced|confident)|my (?:guess|read|bet|feeling|theory) is)(?: that)? `;
const LEAD = `(?:(${THINK})|${SURE})?`;
const EVIL =
  '(?:(?:an? |the |one of the )?evil(?: (?:one|ones|player|person|guy|role))?|(?:on|with|for) (?:the |team )?evil(?: (?:team|side))?|team evil|(?:a|the|one of the) haunts?)';
const HORROR = '(?:(?:the|our) (?:real |actual )?horror)';
const ROLE = '(?:(?:the|a|an|our) )?#(\\S+)';
/** The same, except what is only an insult: "a monster". */
const BAD_ROLE = '(?!an? #monster)' + ROLE;
const BAD = `(?:(${EVIL})|(${HORROR})|${BAD_ROLE})`;
const GOOD =
  '(?:(?:a |one of the )?good(?: (?:guy|guys|one|ones|person|player|role))?|(?:on|with|for) (?:the |team )?good(?: (?:team|side))?|innocent|on (?:our|your|the village) (?:side|team)|(?:a |just a |with the )?(?:villager|village|town|townie))';
const IS = "(?:is|'s|has to be|(?:has |'s )?got to be|must be|have to be)";
const VOTE_LEAD =
  'i (?:will|shall|am (?:going to|gonna|planning to|about to)|plan to|intend to|am)';

const rule = (pattern: string, read: Rule['read']): Rule => ({
  pattern: new RegExp(`^${pattern}$`),
  read,
});
const bare = (pattern: string, read: Rule['read']): Rule => ({
  ...rule(pattern, read),
  bare: true,
});
const one = (
  statement: Statement | null,
  confidence: number,
  hedged = false,
): Found | null =>
  statement && {
    statements: [statement],
    confidence,
    ...(hedged && { hedged }),
  };
/** What `about` is accused of, from the three groups of `BAD`. */
const accuse = (
  about: string,
  [evil, horror, role]: (string | undefined)[],
  facts: GrammarFacts,
): Statement | null =>
  // Nobody accuses themselves in earnest.
  about === facts.speaker
    ? null
    : evil
      ? { kind: 'accusation', about, of: 'evil' }
      : horror
        ? { kind: 'accusation', about, of: 'horror' }
        : role && facts.evil(role)
          ? { kind: 'accusation', about, of: role }
          : null;
const clear = (about: string, horror?: string): Statement => ({
  kind: 'defense',
  about,
  of: horror ? 'horror' : 'evil',
});
const both = (
  a: Statement | null,
  b: Statement | null,
  confidence: number,
  hedged: boolean,
): Found | null => (a && b ? { statements: [a, b], confidence, hedged } : null);

const ACCUSATIONS: Rule[] = [
  rule(`${LEAD}${N} ${IS} ${ADV}(${MAYBE})?${ADV}${BAD}`, (m, facts) =>
    one(accuse(m[2], m.slice(4, 7), facts), 0.95, !!(m[1] || m[3])),
  ),
  rule(
    `${LEAD}(?:both )?${N} and ${N} are ${ADV}(${MAYBE})?${ADV}(evil)`,
    (m, facts) =>
      both(
        accuse(m[2], [m[5]], facts),
        accuse(m[3], [m[5]], facts),
        0.92,
        !!(m[1] || m[4]),
      ),
  ),
  rule(`${LEAD}(${HORROR}) ${IS} ${ADV}(${MAYBE})?${N}`, (m) =>
    one(
      { kind: 'accusation', about: m[4], of: 'horror' },
      0.93,
      !!(m[1] || m[3]),
    ),
  ),
  rule(`${LEAD}${ROLE} ${IS} ${ADV}(${MAYBE})?${N}`, (m, facts) =>
    one(
      accuse(m[4], [undefined, undefined, m[2]], facts),
      0.9,
      !!(m[1] || m[3]),
    ),
  ),
  rule(`i ${ADV}suspect ${N}(?: of being ${BAD})?`, (m, facts) =>
    one(
      m[2] || m[3] || m[4]
        ? accuse(m[1], m.slice(2, 5), facts)
        : { kind: 'accusation', about: m[1], of: 'evil' },
      0.9,
      true,
    ),
  ),
  rule(`i ${ADV}suspect (?:both )?${N} and ${N}`, (m, facts) =>
    both(
      accuse(m[1], ['evil'], facts),
      accuse(m[2], ['evil'], facts),
      0.9,
      true,
    ),
  ),
  rule(`i ${ADV}(?:accuse|am accusing) ${N} of being ${BAD}`, (m, facts) =>
    one(accuse(m[1], m.slice(2, 5), facts), 0.95),
  ),
  rule(
    `i (?:${ADV}(?:have|read|see|got)|am ${ADV}(?:reading|calling)) ${N} (?:as |to be )?${BAD}`,
    (m, facts) => one(accuse(m[1], m.slice(2, 5), facts), 0.88),
  ),
  rule(`${N} you are ${ADV}${BAD}`, (m, facts) =>
    one(accuse(m[1], m.slice(2, 5), facts), 0.9),
  ),
];

/** After "not", where "really" or "completely" would leave a little of it. */
const EVEN = '(?:(?:actually|even|also|at all) )*';
const DEFENSES: Rule[] = [
  rule(`${LEAD}${N} (?:is|'s) ${ADV}not ${EVEN}(?:${EVIL}|(${HORROR}))`, (m) =>
    one(clear(m[2], m[3]), 0.95, !!m[1]),
  ),
  rule(
    `(?:i (?:(?:really|honestly|still|just|also|personally) )*do not (?:(?:really|actually|honestly|even|think) )*(?:think|believe)|i (?:highly |really |seriously )?doubt|there is no way|no way|no chance|there is no chance|theres no way|theres no chance)(?: that)? ${N} (?:is|'s) ${ADV}(?:${EVIL}|(${HORROR}))`,
    (m) => one(clear(m[1], m[2]), 0.93, true),
  ),
  rule(`${LEAD}${N} can not (?:possibly )?be (?:${EVIL}|(${HORROR}))`, (m) =>
    one(clear(m[2], m[3]), 0.92, !!m[1]),
  ),
  rule(`${LEAD}${N} ${IS} ${ADV}(${MAYBE})?${ADV}${GOOD}`, (m) =>
    one(clear(m[2]), 0.92, !!(m[1] || m[3])),
  ),
  rule(
    `${LEAD}(?:both )?${N} and ${N} are ${ADV}(${MAYBE})?${ADV}(?:not evil|${GOOD})`,
    (m) => both(clear(m[2]), clear(m[3]), 0.9, !!(m[1] || m[4])),
  ),
  rule(`${LEAD}neither ${N} nor ${N} is ${EVIL}`, (m) =>
    both(clear(m[2]), clear(m[3]), 0.9, !!m[1]),
  ),
  rule(`${N} you are ${ADV}(?:not evil|${GOOD})`, (m) =>
    one(clear(m[1]), 0.88),
  ),
  rule(`i am ${ADV}not ${EVEN}(?:${EVIL}|(${HORROR}))`, (m, facts) =>
    one(clear(facts.speaker, m[1]), 0.95),
  ),
  // "I'm good" is also how people decline, so alone it is not enough.
  rule(
    '(?:i am good (?:i swear|i promise|trust me|believe me)|(?:i swear|i promise|trust me|believe me) i am good)',
    (_, facts) => one(clear(facts.speaker), 0.9),
  ),
  rule('i am good', (_, facts) => one(clear(facts.speaker), 0.7)),
  rule(`i am ${ADV}${GOOD}`, (_, facts) => one(clear(facts.speaker), 0.92)),
];

const claim = (role: string, confidence: number) =>
  one({ kind: 'self-claim', role }, confidence);
const SELF: Rule[] = [
  rule(
    `i am ${ADV}(?:playing (?:as )?)?(?:(?:the|a|an|your|our) )?(?:(?:real|actual|true|only|one and only|village|friendly neighborhood) )*#(\\S+)`,
    (m) => claim(m[1], 0.96),
  ),
  rule(`my (?:role|character|card) is ${ADV}(?:(?:the|a|an) )?#(\\S+)`, (m) =>
    claim(m[1], 0.96),
  ),
  rule(
    `i (?:${ADV}claim|am ${ADV}claiming|hard claim|am hard claiming)(?: to be)?(?: (?:the|a|an))? #(\\S+)`,
    (m) => claim(m[1], 0.95),
  ),
  bare(`(?:hard )?claiming(?: the| a| an)? #(\\S+)`, (m) => claim(m[1], 0.92)),
  rule(
    `i (?:(?:got|drew|was dealt|was given|got dealt|pulled) (?:(?:the|a) )?#(\\S+)(?: (?:role|card))?|have (?:#(\\S+)|the #(\\S+) (?:role|card)))`,
    (m) => claim(m[1] ?? m[2] ?? m[3], 0.9),
  ),
  bare(`#(\\S+) here`, (m) => claim(m[1], 0.92)),
  rule(`as (?:the|a|an|your) #(\\S+) i .+`, (m) => claim(m[1], 0.88)),
];

/** What a check said. Groups: the word, then what it means for the Horror. */
const ANSWER =
  '(?:(?:and|so|then|both|together) )*(?:(?:i|it|they|that|this|we|the result|result|the answer|answer) )?(?:(?:got|get|was|were|is|said|says|came back|came up|came out|comes back|showed|returned|as) )*(?:(?:a|an) )?(?:(?:big|clear|hard|solid|firm) )?(?:(yes|no|positive|negative)(?: horror)?)?(?: ?(?:(?:so|meaning|which means|that means) )?(?:(one of them (?:is|has to be|must be) the horror)|(neither(?: of them| one)? is the horror)))?';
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
const CHECK =
  '(?:investigated|checked|check|looked at|looked into|peeked at|tested|examined|scanned|visited|did|picked|chose|asked about)';
const KNOW =
  '(?:(?:my (?:info|information|result|clue) (?:is|was|says|said)|i (?:learned|learnt|know|was told|got told|got|have|found out)|i was shown)(?: that)? )?';
const RESULTS: Rule[] = [
  rule(`i (?:have )?${CHECK} ${PAIR} ${ANSWER}`, (m) =>
    checked(m[1], m[2], answered(m[3], m[4], m[5]), 0.95),
  ),
  bare(`(?!check )${CHECK} ${PAIR} ${ANSWER}`, (m) =>
    checked(m[1], m[2], answered(m[3], m[4], m[5]), 0.92),
  ),
  rule(
    `my (?:check|checks|result|results|info|investigation|reading) (?:on|for|of|about|with|is|was) ${PAIR} ${ANSWER}`,
    (m) => checked(m[1], m[2], answered(m[3], m[4], m[5]), 0.94),
  ),
  rule(
    `(?:i )?(?:got|have|had|received) (?:a )?(yes|no) (?:on|for|about) ${PAIR}`,
    (m) => checked(m[2], m[3], answered(m[1]), 0.94),
  ),
  rule(
    `${PAIR} (?:(?:(was|were|(came back|came up|gave me|got me|=)) )?(?:a )?(?:(?:big|clear|hard|solid|firm) )?(yes|no)(?: (?:(one of them is the horror)|(neither(?: of them)? is the horror)))?)`,
    (m, facts) =>
      facts.informed || m[4]
        ? checked(m[1], m[2], answered(m[5], m[6], m[7]), 0.9)
        : null,
  ),
  rule(
    `${KNOW}(?:one of|either|one of either)(?: my neighbors| my neighbours)? ${PAIR} (?:(is)|has to be|must be) (?:(${HORROR})|${ROLE})`,
    (m, facts) =>
      // Without a word of where it is from, "one of them is the Judge" is
      // what a Librarian says, and anything about the Horror a deduction.
      m[1] === m[2] || !(facts.informed || (m[3] && m[5]))
        ? null
        : m[4]
          ? checked(m[1], m[2], 'yes', 0.93)
          : one({ kind: 'result', targets: [m[1], m[2]], role: m[5] }, 0.94),
  ),
  rule(
    `${KNOW}(?:(${HORROR})|${ROLE}) (?:is|has to be|must be) (?:either|one of|between) ${PAIR}`,
    (m, facts) =>
      m[3] === m[4] || !facts.informed
        ? null
        : m[1]
          ? checked(m[3], m[4], 'yes', 0.9)
          : one({ kind: 'result', targets: [m[3], m[4]], role: m[2] }, 0.9),
  ),
];

const vote = (about: string, yes: boolean, confidence: number) =>
  one({ kind: 'vote-intent', about, vote: yes ? 'yes' : 'no' }, confidence);
const VOTES: Rule[] = [
  rule(`${VOTE_LEAD} ${ADV}(?:be )?voting (yes|no) (?:on|for|to) ${N}`, (m) =>
    vote(m[2], m[1] === 'yes', 0.95),
  ),
  bare(`${ADV}voting (yes|no) (?:on|for|to) ${N}`, (m) =>
    vote(m[2], m[1] === 'yes', 0.95),
  ),
  rule(
    `(?:${VOTE_LEAD}|i) ${ADV}vote (?:a )?(yes|no) (?:on|for|to) ${N}`,
    (m) => vote(m[2], m[1] === 'yes', 0.95),
  ),
  rule(
    `i (?:am|will be) ${ADV}(?:a )?(?:(?:hard|firm|solid|strong|big) )?(yes|no) on ${N}`,
    (m) => vote(m[2], m[1] === 'yes', 0.92),
  ),
  bare(`(?:a )?(?:(?:hard|firm|solid|strong|big) )?(yes|no) on ${N}`, (m) =>
    vote(m[2], m[1] === 'yes', 0.88),
  ),
  rule(
    `my vote (?:(?:on|for) ${N} (?:is|will be) (?:a )?(yes|no)|(?:is|will be) (?:a )?(yes|no) (?:on|for) ${N})`,
    (m) => vote(m[1] ?? m[4], (m[2] ?? m[3]) === 'yes', 0.94),
  ),
  rule(
    `${N} (?:gets|is getting) (?:a|my) (yes|no)(?: vote)?(?: from me)?`,
    (m) => vote(m[1], m[2] === 'yes', 0.92),
  ),
  rule(
    `(?:you can )?(?:count me|put me|put me down|mark me)(?: down)? (?:as|for) (?:a )?(yes|no) (?:on|for) ${N}`,
    (m) => vote(m[2], m[1] === 'yes', 0.92),
  ),
  rule(
    `(?:its |it is )?(?:a )?(yes|no) (?:vote )?(?:from me (?:on|for) ${N}|(?:on|for) ${N} from me)`,
    (m) => vote(m[2] ?? m[3], m[1] === 'yes', 0.92),
  ),
  rule(
    `(?:i am ${ADV}voting|${VOTE_LEAD} ${ADV}vote) (?:(?:for|out|against|to (?:kill|execute|hang|eliminate)) )?${N}(?: out)?`,
    (m) => (m[0].includes(' against ') ? null : vote(m[1], true, 0.88)),
  ),
  rule(
    `(?:i am ${ADV}not ${ADV}voting|i will not ${ADV}(?:be voting|vote)|i am not (?:going to|gonna) vote) (?:(?:yes on|yes for|for|out|to (?:kill|execute|hang|eliminate)) )?${N}(?: out)?`,
    (m) => vote(m[1], false, 0.88),
  ),
];

const take = (about: string | undefined, confidence: number) =>
  one({ kind: 'retraction', ...(about && { about }) }, confidence);
const ABOUT = `(?: (?:about|on|against|for) ${N}(?: being (?:.+ )?(?:${EVIL}|${HORROR}|good|innocent|town|#\\S+))?)?`;
const MINE =
  '(?:what i (?:just )?said(?: earlier| before)?|everything(?: i said)?|it all|my (?:last |earlier )?(?:claim|words|statement|accusation|message|vote))';
export const RETRACTIONS: Rule[] = [
  rule(
    `i (?:(?:want|have|need) to )?(?:take|am taking|gotta take) (?:it|that|this|that one|${MINE}|all of (?:it|that))${ABOUT} back(?: now)?${ABOUT}`,
    (m) => take(m[1] ?? m[2], 0.95),
  ),
  rule(
    `i (?:(?:want|have|need) to )?(?:take|am taking) back (?:that|it|${MINE})${ABOUT}`,
    (m) => take(m[1], 0.95),
  ),
  rule(`(?:i )?taking (?:it|that) back${ABOUT}`, (m) => take(m[1], 0.92)),
  rule(
    `i (?:retract|withdraw|am retracting|am withdrawing) (?:that|it|${MINE})${ABOUT}`,
    (m) => take(m[1], 0.95),
  ),
  rule(`(?:scratch|strike) (?:that|${MINE})${ABOUT}`, (m) => take(m[1], 0.92)),
  rule(
    `(?:ignore|forget|disregard|never mind|nevermind) ${MINE}${ABOUT}`,
    (m) => take(m[1], 0.94),
  ),
  rule(
    `(?:forget|ignore|pretend)(?: that)? i (?:ever )?said (?:anything|that|it|something)${ABOUT}`,
    (m) => take(m[1], 0.92),
  ),
  rule(
    `i (?:take|am taking) back (?:the|that) ${N} (?:thing|claim|one|accusation)`,
    (m) => take(m[1], 0.92),
  ),
  rule(`(?:take|taking) back ${MINE}${ABOUT}`, (m) => take(m[1], 0.92)),
  rule(
    `i (?:misspoke|was bluffing|made (?:it|that|this|it all|that one) up|was not telling the truth)(?: about being .+|${ABOUT})`,
    (m) => take(m[1], 0.88),
  ),
  rule(`i (?:was mistaken|made a mistake) (?:about|on) ${N}(?: .+)?`, (m) =>
    take(m[1], 0.88),
  ),
  rule(
    `i was (?:(?:so|totally|completely|just|dead) )*wrong(?: before| earlier)?${ABOUT}`,
    (m) => take(m[1], 0.88),
  ),
  rule(
    `i (?:lied|was lying)(?: (?:earlier|before))?(?: (?:about|when i said) .+)?`,
    (m) => take(m[0].match(/@(\S+)/)?.[1], 0.88),
  ),
  rule(
    `i (?:no longer|do not) (?:think|believe) ${N} (?:is|'s) (?:${EVIL}|${HORROR})(?: (?:anymore|any more|any longer|now))?`,
    (m) =>
      // Without a word for "any more" it is a plain defense, read above.
      /no longer|any ?more|any longer/.test(m[0]) ? take(m[1], 0.92) : null,
  ),
  rule(
    `i (?:no longer suspect|do not suspect) ${N}(?: anymore| any more)?`,
    (m) => (/no longer|any ?more/.test(m[0]) ? take(m[1], 0.92) : null),
  ),
  rule(`(?:i (?:have )?)?changed my mind (?:about|on) ${N}`, (m) =>
    take(m[1], 0.9),
  ),
];

const SPEECH =
  "(?:says|said|claims|claimed|thinks|thought|believes|believed|swears|swore|insists|insisted|reckons|announced|admitted(?: to)?|wrote|suspects|suspected|accused|accuses|told (?:me|us|everyone|everybody|people|the table)|(?:is|was|'s) (?:saying|claiming|accusing|telling (?:me|us|everyone|people))|keeps saying|kept saying|has (?:said|claimed))";
/**
 * Somebody else's words: the whole clause is theirs. The report has to have
 * something of the game in it: a player, a role, a side or a vote. "Bo said
 * hi to Dana" reports nothing.
 */
const REPORTED =
  "(?!to |hi |hello |hey |bye|thanks|thank |sorry|nothing|something|anything|(?:yes|no) to |good (?:morning|night|evening|luck|game|job)|(?:(?:some|a|the|very|really|such|so|many) )*(?:nice|mean|weird|funny|odd|strange|bad|random|dumb|stupid|stuff|things?|lots?|enough|more|less|plenty) )(?=.*(?:@|#|quoted|evil|innocent|horror|haunt|(?:is|are|am|was|were|be|being|'s) (?:\\S+ )?good|\\bvot(?:e|es|ing|ed)\\b|\\bcheck(?:s|ed)?\\b)).+";
export const HEARSAY: Rule[] = [
  rule(
    `${N} (?:(?:also|already|just|literally|even|now|still|clearly) )*${SPEECH} ${REPORTED}`,
    (m) => one({ kind: 'hearsay', by: m[1] }, 0.93),
  ),
  rule(`${N} (?:called|calls|is calling) ${N} ${BAD}`, (m) =>
    one({ kind: 'hearsay', by: m[1] }, 0.92),
  ),
  rule(`(?:.+ )?(?:according to|per) ${N}(?: (?!'s ).+)?`, (m) =>
    one({ kind: 'hearsay', by: m[1] }, 0.93),
  ),
  rule(`i heard ${N} (?:say|saying|claim|claiming) ${REPORTED}`, (m) =>
    one({ kind: 'hearsay', by: m[1] }, 0.92),
  ),
  rule(
    `${N} 's (?:claim|story|info|theory|read|words) (?:(?:is|are|was|were) )?(?:that )?(?=(?:he|she|they|i|the|one|@\\S+|#\\S+)(?: |$))${REPORTED}`,
    (m) => one({ kind: 'hearsay', by: m[1] }, 0.88),
  ),
];

/** In order: the first rule that covers a clause reads it. */
export const RULES: Rule[] = [
  ...RETRACTIONS,
  ...SELF,
  ...RESULTS,
  ...VOTES,
  ...DEFENSES,
  ...ACCUSATIONS,
];
