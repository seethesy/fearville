// The sentences the parser knows, as patterns over tokens (words.ts): `@seat`
// is a player, `#role` a role and every other word is itself. Each pattern
// has to cover its whole clause, so a word it does not expect ("nobody thinks
// that…") leaves the clause unread instead of misread. What an ability
// showed is in results.ts, and taking something back in retractions.ts.
import {
  ADV,
  BAD,
  bare,
  both,
  EVIL,
  GOOD,
  HORROR,
  IS,
  LEAD,
  MAYBE,
  N,
  one,
  OWN_LEAD,
  ROLE,
  rule,
  type GrammarFacts,
  type Rule,
} from './phrases.ts';
import { RESULTS } from './results.ts';
import { RETRACTIONS } from './retractions.ts';
import type { Statement } from './types.ts';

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

/** "I'm good", "Detective" said alone: used only where the message bears it out. */
export const ASIDE = 0.7;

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
  rule(`${LEAD}${N} ${IS} ${ADV}evil and so is ${N}`, (m, facts) =>
    both(
      accuse(m[2], ['evil'], facts),
      accuse(m[3], ['evil'], facts),
      0.92,
      !!m[1],
    ),
  ),
  rule(`${LEAD}(${HORROR}) ${IS} ${ADV}(${MAYBE})?${N}`, (m) =>
    one(
      { kind: 'accusation', about: m[4], of: 'horror' },
      0.93,
      !!(m[1] || m[3]),
    ),
  ),
  // "Bo is the Horror, not me".
  rule(`${N} ${IS} ${ADV}(?:(${HORROR})|${EVIL}) (?:and )?not me`, (m, facts) =>
    both(
      accuse(m[1], m[2] ? [undefined, m[2]] : ['evil'], facts),
      clear(facts.speaker, m[2]),
      0.9,
    ),
  ),
  // "It's Bo that's the Horror".
  rule(
    `${LEAD}it is ${ADV}${N} (?:that|who) (?:is|'s) (?:${BAD})`,
    (m, facts) => one(accuse(m[2], m.slice(3, 6), facts), 0.9, !!m[1]),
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
    `i (?:${ADV}(?:have|read|see|got|find|mark|will mark)|am ${ADV}(?:reading|calling|marking)) ${N} (?:as |to be |down as )?${BAD}`,
    (m, facts) => one(accuse(m[1], m.slice(2, 5), facts), 0.88),
  ),
  rule(`${N} you are ${ADV}${BAD}`, (m, facts) =>
    one(accuse(m[1], m.slice(2, 5), facts), 0.9),
  ),
];

/** After "not", where "really" or "completely" would leave a little of it. */
const EVEN = '(?:(?:actually|even|also|at all) )*';
const DEFENSES: Rule[] = [
  rule(
    `${LEAD}${N} (?:is|'s|=) ${ADV}not ${EVEN}(?:${EVIL}|(${HORROR}))`,
    (m) => one(clear(m[2], m[3]), 0.95, !!m[1]),
  ),
  rule(`${LEAD}(${HORROR}) (?:is|'s) ${ADV}(${MAYBE})?not ${N}`, (m) =>
    one(clear(m[4], m[2]), 0.92, !!(m[1] || m[3])),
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
  rule(
    `${OWN_LEAD}i (?:am|be) ${ADV}not ${EVEN}(?:${EVIL}|(${HORROR}))`,
    (m, facts) => one(clear(facts.speaker, m[1]), 0.95),
  ),
  // "I'm good" is also how people decline, so alone it is not enough.
  rule(
    '(?:i am good (?:i swear|i promise|trust me|believe me)|(?:i swear|i promise|trust me|believe me|(?:i )?told you|you know|i swear on (?:\\S+ ){1,3}|swear on (?:\\S+ ){1,3})(?: that)? ?i am (?:good|innocent))',
    (_, facts) => one(clear(facts.speaker), 0.9),
  ),
  rule(
    'i am good(?: @\\S+)? (?:come on|and you know it|you know it|ask anyone|ask my \\S+|jeez|please believe me)|@\\S+ (?:come on|what|please) i am good(?: .{1,24})?',
    (_, facts) => one(clear(facts.speaker), 0.88),
  ),
  rule('i am good', (_, facts) => one(clear(facts.speaker), ASIDE)),
  rule(`i (?:am|be) ${ADV}${GOOD}(?: to the bone)?`, (_, facts) =>
    one(clear(facts.speaker), 0.92),
  ),
  rule(
    '(?:you (?:may|can) )?count me among (?:the )?(?:good(?:side)?|villagers)',
    (_, facts) => one(clear(facts.speaker), 0.92),
  ),
];
const claim = (role: string, confidence: number) =>
  one({ kind: 'self-claim', role }, confidence);
const KINDS =
  '(?:(?:real|actual|true|only|one and only|village|friendly neighborhood|little|lil|humble|poor|good|goodside) )*';
const SELF: Rule[] = [
  rule(
    `i (?:am|be) ${ADV}(?:playing (?:as )?)?(?:(?:the|a|an|your|our) )?${KINDS}#(\\S+)`,
    (m) => claim(m[1], 0.96),
  ),
  rule(
    `my (?:role|character|card|claim) is ${ADV}(?:(?:the|a|an) )?#(\\S+)`,
    (m) => claim(m[1], 0.96),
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
  rule(
    'i hold the (?:role|card|office|part|position|post|title) of (?:the )?#(\\S+)',
    (m) => claim(m[1], 0.94),
  ),
  bare(`#(\\S+) (?:here|speaking|reporting|reporting in|checking in)`, (m) =>
    claim(m[1], 0.92),
  ),
  rule('the #(\\S+) is me', (m) => claim(m[1], 0.92)),
  // "Hunter. That's my role.", "carpenter, that's me".
  rule(
    '(?:the )?#(\\S+) that is (?:me|my (?:role|card|claim))(?: (?:right )?(?:here|there))?',
    (m) => claim(m[1], 0.92),
  ),
  rule('that is me #(\\S+)(?: here)?', (m) => claim(m[1], 0.92)),
  bare('am (?:the |a )?#(\\S+)', (m) => claim(m[1], 0.9)),
  rule('(?:which|that|this) (?:i \\S+ )?makes me (?:the |a )?#(\\S+)', (m) =>
    claim(m[1], 0.9),
  ),
  // A role by itself is a claim only where the rest of the message is one.
  bare('#(\\S+) btw', (m) => claim(m[1], 0.88)),
  bare('#(\\S+)', (m) => claim(m[1], ASIDE)),
  // Their own name in place of "I": "bo = watchman", "Bo here, watchman".
  rule(
    `(?:this is )?${N} (?:is|=|here|speaking|here and i am) (?:(?:the|a|an) )?#(\\S+)`,
    (m, facts) => (m[1] === facts.speaker ? claim(m[2], 0.92) : null),
  ),
  rule(`as (?:the|a|an|your) #(\\S+) i (?!would|could|might|should).+`, (m) =>
    claim(m[1], 0.88),
  ),
];

const vote = (about: string, yes: boolean, confidence: number) =>
  one({ kind: 'vote-intent', about, vote: yes ? 'yes' : 'no' }, confidence);
const WILL =
  '(?:will|shall|am (?:going to|planning to|about to|ready to)|plan to|intend to|am|want to|have to|must)';
const VOTE_LEAD = `i (?:${ADV})?${WILL}`;
const BIG = '(?:(?:hard|firm|solid|strong|big|fat|clear|definite|huge|easy) )*';
const PUT_OUT =
  '(?:executing|killing|hanging|eliminating|(?:the )?execution of)';
const KILL = '(?:kill|execute|hang|eliminate)';
const KEEP = '(?:keep|save|spare|protect|free)';
const VOTES: Rule[] = [
  rule(
    `(?:${VOTE_LEAD} ${ADV}(?:be )?voting|i vote) (yes|no) (?:on|for|to) ${N}`,
    (m) => vote(m[2], m[1] === 'yes', 0.95),
  ),
  bare(`${ADV}voting (yes|no|y) (?:on|for|to) ${N}`, (m) =>
    vote(m[2], m[1] !== 'no', 0.95),
  ),
  rule(
    `(?:${VOTE_LEAD}|i) ${ADV}(?:vote|say) (?:a )?(yes|no) (?:on|for|to) ${N}`,
    (m) => vote(m[2], m[1] === 'yes', 0.95),
  ),
  bare(`going to ${ADV}vote (?:a )?(yes|no) (?:on|for) ${N}`, (m) =>
    vote(m[2], m[1] === 'yes', 0.93),
  ),
  rule(
    `i (?:am|will be) ${ADV}(?:(?:hitting|pressing|smashing|clicking|going) )?(?:a )?${BIG}(yes|no) (?:so hard )?(?:on|for) ${N}`,
    (m) => vote(m[2], m[1] === 'yes', 0.92),
  ),
  rule(`i am ${ADV}pressing (yes|no) so hard on ${N}`, (m) =>
    vote(m[2], m[1] === 'yes', 0.92),
  ),
  bare(`(?:a )?${BIG}(yes|no) on ${N}(?: (?:for|from) me)?`, (m) =>
    vote(m[2], m[1] === 'yes', 0.9),
  ),
  rule(
    `my vote (?:(?:on|for) ${N} (?:is|will be) (?:a )?${BIG}(yes|no)|(?:is|will be) (?:a )?${BIG}(yes|no) (?:on|for) ${N})`,
    (m) => vote(m[1] ?? m[4], (m[2] ?? m[3]) === 'yes', 0.94),
  ),
  rule(`(?:on|for) ${N} my vote (?:is|will be) (?:a )?${BIG}(yes|no)`, (m) =>
    vote(m[1], m[2] === 'yes', 0.93),
  ),
  rule(
    `${N} (?:gets|is getting|get|will get) (?:a|my) ${BIG}(yes|no)(?: vote)?(?: from me)?`,
    (m) => vote(m[1], m[2] === 'yes', 0.92),
  ),
  rule(
    `(?:you can )?(?:count me|put me|put me down|mark me)(?: down)? (?:as|for) (?:a )?(yes|no) (?:on|for) ${N}`,
    (m) => vote(m[2], m[1] === 'yes', 0.92),
  ),
  rule(
    `(?:for my part )?(?:its |(?:so )?it (?:is|will be|is going to be) )?(?:a )?${BIG}(yes|no) (?:vote )?(?:from me (?:on|for) ${N}|(?:on|for) ${N} (?:from|for) me)`,
    (m) => vote(m[2] ?? m[3], m[1] === 'yes', 0.92),
  ),
  rule(
    `for my part it (?:is|will be|is going to be) (?:a )?${BIG}(yes|no) (?:on|for) ${N}`,
    (m) => vote(m[2], m[1] === 'yes', 0.92),
  ),
  rule(
    `(?:i am ${ADV}voting|${VOTE_LEAD} ${ADV}(?:be voting|vote)|i vote) (?:(?:for|out|to ${KILL}|(?:for|in (?:favor|favour) of) ${PUT_OUT}) )?${N}(?: (?:out|'s execution))?`,
    (m) => vote(m[1], true, 0.88),
  ),
  rule(
    `(?:i am ${ADV}voting|${VOTE_LEAD} ${ADV}(?:be voting|vote)|i vote) (?:against ${PUT_OUT} ${N}|against ${N} 's execution|to ${KEEP} ${N}|(?:for|in (?:favor|favour) of) keeping ${N}|for ${N} to (?:stay|live))`,
    (m) => vote(m.slice(1).find(Boolean)!, false, 0.92),
  ),
  rule(`i can not bring myself to vote (?:(?:yes )?(?:on|for) )?${N}`, (m) =>
    vote(m[1], false, 0.9),
  ),
  rule(
    `(?:i am ${ADV}not ${ADV}voting|i will not ${ADV}(?:be voting|vote)|i am not (?:going to|gonna) vote) (?:(?:yes on|yes for|for|out|to ${KILL}) )?${N}(?: out)?`,
    (m) => vote(m[1], false, 0.88),
  ),
];

const SPEECH =
  "(?:says|said|claims|claimed|thinks|thought|believes|believed|swears|swore|insists|insisted|reckons|announced|admitted(?: to)?|wrote|suspects|suspected|accused|accuses|maintains|maintained|tells|stated|(?:did|does) (?:say|claim|tell (?:me|us))|told (?:me|us|everyone|everybody|people|the table|(?!(?:them|him|her) )\\S+)|(?:is|was|'s) (?:saying|claiming|accusing|telling (?:me|us|everyone|people)|(?:sure|convinced|certain))|(?:keeps|kept) (?:saying|claiming|insisting|telling (?:me|us|everyone|everybody|people)(?: who will listen)?)|has (?:said|claimed|stated))";
/**
 * Somebody else's words: the whole clause is theirs. The report has to have
 * something of the game in it: a player, a role, a side or a vote. "Bo said
 * hi to Dana" reports nothing.
 */
const REPORTED =
  "(?!to |hi |hello |hey |bye|thanks|thank |sorry|nothing|something|anything|(?:yes|no) to |good (?:morning|night|evening|luck|game|job)|(?:(?:some|a|the|very|really|such|so|many) )*(?:nice|mean|weird|funny|odd|strange|bad|random|dumb|stupid|stuff|things?|lots?|enough|more|less|plenty) )(?=.*(?:@|#|quoted|evil|innocent|horror|haunt|goodside|(?:is|are|am|was|were|be|being|'s) (?:\\S+ )?good|\\bvot(?:e|es|ing|ed)\\b|\\bcheck(?:s|ed)?\\b|came (?:up|back) (?:yes|no))).+";
export const HEARSAY: Rule[] = [
  rule(
    `(?:(?:the way|like|as) )?${N} (?:(?:also|already|just|literally|even|now|still|clearly|earlier|privately) )*${SPEECH} (?:(?:earlier|yesterday|privately|today|before) )*${REPORTED}`,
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
