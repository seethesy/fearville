// The pieces the sentence patterns are made of (grammar.ts, results.ts,
// retractions.ts), over tokens (words.ts): `@seat` is a player, `#role` a
// role and every other word is itself.
import type { Statement } from './types.ts';

export type Found = {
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

export const N = '@(\\S+)';
/** Words that make a statement firmer or say nothing. */
export const ADV =
  '(?:(?:definitely|clearly|confirmed|obviously|surely|certainly|really|actually|just|totally|absolutely|completely|100(?: percent)?|so|very|still|for sure|genuinely|literally|also|both|now|honestly|in fact|indeed|straight up|simply|pure|100 percent|hereby) )*';
export const MAYBE =
  '(?:(?:probably|likely|most likely|very likely|almost certainly|prob|probs|prolly) )';
const OWN_ADV =
  '(?:(?:do|just|now|already|still|really|honestly|also|personally|strongly|genuinely|kinda|kind of|actually|definitely|truly|firmly|have to) )*';
const DEGREE =
  '(?:(?:pretty|fairly|quite|almost|mostly|rather|very|so|more and more|increasingly|absolutely|completely|totally|100|still|now|also|really) )*';
/** "I am pretty sure that", "I think", "my gut says", and how firm it is. */
const SURE = `i ${OWN_ADV}(?:know(?: (?:for a fact|perfectly well|very well|full well))?|am ${ADV}(?:certain|sure|positive|convinced)|swear|promise|can tell you(?: now)?)(?: that)? `;
const THINK = `(?:${[
  `i ${OWN_ADV}(?:think|believe|suspect|reckon|feel|feel like|guess|bet|say|figure|fear)`,
  `(?:i (?:am|remain) )?(?:(?:pretty|fairly|quite|almost|mostly|rather) )${DEGREE}(?:sure|certain|positive|convinced|confident)`,
  `i (?:am|remain) ${DEGREE}(?:confident|convinced|certain)`,
  'the more (?:convinced|certain|sure) i am',
  `i am ${DEGREE}(?:inclined|starting|beginning|ready|going) to (?:think|believe|suspect|say)`,
  'i am (?:now )?(?:of the|coming to the|coming round to the) (?:view|opinion|conclusion)',
  'i have (?:now )?(?:decided|concluded)',
  'i (?:have|get|got) (?:a |the )?(?:(?:strong|bad|gut|nasty|real|very|big|weird) )*(?:feeling|hunch|sense|suspicion)',
  'my (?:(?:honest|gut|final|current|best|main|strong|only) )*(?:guess|read|bet|feeling|theory|view|opinion|verdict|gut|hunch|suspicion|conclusion|answer|thoughts?|pick) (?:is|are|says|tells me)',
  '(?:in my (?:opinion|book|view|eyes)|for my money|to me|to my mind)',
].join('|')})(?: that)? `;
/** The same without a group, for what the speaker says of themselves. */
export const OWN_LEAD = `(?:${THINK}|${SURE})?`;
/** Its group holds the words that leave some doubt. */
export const LEAD = `(?:(${THINK})|${SURE}|(?:it is (?:clear|obvious) (?:to me )?that|clearly|obviously) )?`;

const SIDE = '(?: (?:team|side))?';
export const EVIL = `(?:(?:an? |the |one of the )?(?:evil|evils)(?: (?:one|ones|player|person|guy|guys|role|soul)(?: (?:here|of them|of (?:that|the|this) (?:pair|two|bunch)))?)?|(?:on|with|for|playing for|working for|part of) (?:the |team )?evil${SIDE}|team evil|(?:a|the|one of the|another) haunts?|a haunt|(?:a|the|one of the|another) (?:bad guys?|baddies|baddie|bad ones?))`;
export const HORROR = '(?:(?:the |our |a )?(?:(?:real|actual|true) )?horror)';
export const ROLE = '(?:(?:the|a|an|our) )?#(\\S+)';
/** The same, except what is only an insult: "a monster". */
const BAD_ROLE = '(?!an? #monster)' + ROLE;
/** Three groups: evil, the Horror, or an Evil role. */
export const BAD = `(?:(${EVIL})|(${HORROR})|${BAD_ROLE})`;
export const GOOD = `(?:(?:a |one of the )?good(?:side)?(?: (?:guy|guys|one|ones|person|player|role|people|soul))?|(?:on|with|for|among|on the side of) (?:the |team )?good(?:side)?${SIDE}|innocent|on (?:our|your|the (?:village|town)|the village 's|the villagers|the town 's) (?:side|team)|(?:a |just a |with the )?(?:villager|village|town|townie)(?: all the way)?)`;
export const IS =
  "(?:is|'s|=|be|has to be|(?:has |'s )?got to be|must be|have to be|gotta be)";

export const rule = (pattern: string, read: Rule['read']): Rule => ({
  pattern: new RegExp(`^${pattern}$`),
  read,
});
export const bare = (pattern: string, read: Rule['read']): Rule => ({
  ...rule(pattern, read),
  bare: true,
});
export const one = (
  statement: Statement | null,
  confidence: number,
  hedged = false,
): Found | null =>
  statement && {
    statements: [statement],
    confidence,
    ...(hedged && { hedged }),
  };
export const both = (
  a: Statement | null,
  b: Statement | null,
  confidence: number,
  hedged = false,
): Found | null => (a && b ? { statements: [a, b], confidence, hedged } : null);
