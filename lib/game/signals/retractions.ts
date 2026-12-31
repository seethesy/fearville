// The ways to take back what one said. A take-back names what it is about
// only where the words do; whose it is otherwise is worked out from the rest
// of the message (refer.ts).
import { BAD, EVIL, GOOD, HORROR, N, one, rule, type Rule } from './phrases.ts';

const take = (about: string | undefined, confidence: number) =>
  one({ kind: 'retraction', ...(about && { about }) }, confidence);
/** Taking back what was said of the one player a match names. */
const takeNamed = (m: RegExpMatchArray, confidence: number) => {
  const [about, second] = new Set(m[0].match(/(?<=@)\S+/g) ?? []);
  return second ? null : take(about, confidence);
};

/** Something the speaker said earlier, as people call it. */
const THING =
  '(?:thing|things|one|claim|read|take|takes|accusation|comment|comments|statement|suspicion|suspicions|bit|part|stuff|line|verdict|vote|yes|no|message|post|reading|call|callout|defense|defence|nomination talk|words)';
const KIND = `(?:(?:last|earlier|first|own|whole|silly|previous|old|evil|good|horror|haunt|bad|early|day (?:\\d|one|two|three)|#\\S+|yes|no) )*`;
const BEING = `(?: (?:being|is|was) (?:.+ )?(?:${EVIL}|${HORROR}|good|goodside|innocent|town|#\\S+))?`;
const ABOUT = `(?: (?:about|on|against|for|of) ${N}${BEING})?`;
const MINE = `(?:what i (?:just )?said(?: earlier| before| yesterday)?|everything(?: i (?:just )?said)?|it all|my ${KIND}(?:claim|claims|words|statement|accusation|message|vote|post|comment|suspicion|read|reading|take|line|verdict|defense|defence|yes|no))`;
const IT = '(?:it|that|this|that one|all of (?:it|that))';
const WANT =
  '(?:(?:want|have|need|would like|wish|ought|like) to |must |will |shall |hereby |just |now |gotta |am going to |should )*';
const BACK = `(?:take|am taking)`;
/** "The Bo thing", "my Horror read on Bo", "calling Bo the Horror". */
const NAMED = `(?:${[
  `(?:the|that|my|this) ${KIND}${N} ${THING}`,
  `(?:the|that|my|this) ${KIND}${THING} (?:about|on|against|of|with|for) ${N}`,
  `calling ${N} ${BAD}`,
  `calling ${N} ${GOOD}`,
  `that ${N} (?:is|'s) (?:not )?(?:${BAD}|${GOOD})`,
].join('|')})`;
/** The verbs that undo a thing said, without "back". */
const UNDO =
  '(?:retract|withdraw|am retracting|am withdrawing|scratch|strike|scrap|cancel|unsay|disregard|drop|undo)';

export const RETRACTIONS: Rule[] = [
  rule(
    `i ${WANT}${BACK} (?:${IT}|${MINE})${ABOUT} back(?: now)?${ABOUT}`,
    (m) => take(m[1] ?? m[2], 0.95),
  ),
  rule(`i ${WANT}${BACK} back (?:${IT}|${MINE})${ABOUT}`, (m) =>
    take(m[1], 0.95),
  ),
  rule(`(?:i ${WANT}${BACK}|(?:i )?taking) back ${NAMED}`, (m) =>
    takeNamed(m, 0.93),
  ),
  rule(`(?:i ${WANT}${BACK}|(?:i )?taking) ${NAMED} back`, (m) =>
    takeNamed(m, 0.93),
  ),
  // "The Bo thing, I take that back".
  rule(
    `${NAMED} (?:is something )?i (?:${WANT}${BACK} (?:that|it|this)? ?back|retract(?: that| it)?|withdraw(?: that| it)?)`,
    (m) => takeNamed(m, 0.92),
  ),
  rule(`(?:i )?taking (?:it|that) back${ABOUT}`, (m) => take(m[1], 0.92)),
  // "Taking back the evil thing": about whom, the rest of the message says.
  rule(
    `(?:i ${WANT}${BACK}|(?:i )?taking) back (?:the|that|my) ${KIND}(?:thing|claim|accusation|comment|statement|suspicion|line|verdict|reading)`,
    () => take(undefined, 0.9),
  ),
  rule(`i ${WANT}${UNDO} (?:${IT}|${MINE})${ABOUT}`, (m) => take(m[1], 0.95)),
  rule(`(?:i ${WANT})?(?:please )?${UNDO} ${NAMED}`, (m) => takeNamed(m, 0.92)),
  rule(
    `(?:please )?(?:scratch|strike|scrap) (?:that|it|${MINE})${ABOUT}`,
    (m) => take(m[1], 0.92),
  ),
  rule(
    `(?:please )?(?:ignore|forget|disregard|never mind|nevermind) ${MINE}${ABOUT}`,
    (m) => take(m[1], 0.94),
  ),
  rule(
    '(?:please )?(?:ignore|forget|disregard|never mind|nevermind) (?:that|my) (?:last|previous) (?:message|msg|one|post|text|claim)(?: of mine)?',
    () => take(undefined, 0.92),
  ),
  rule(
    `(?:please )?(?:forget|ignore|pretend)(?: that)? i (?:ever )?said (?:anything|that|it|something|haunt|horror|evil|#\\S+)${ABOUT}`,
    (m) => take(m[1], 0.92),
  ),
  rule(`(?:take|taking) back ${MINE}${ABOUT}`, (m) => take(m[1], 0.92)),
  rule(
    `consider (?:${NAMED}|(?:that|it|${MINE})${ABOUT}) (?:unsaid|withdrawn|dropped|retracted|cancelled|canceled)`,
    (m) => takeNamed(m, 0.92),
  ),
  rule(
    `i (?:misspoke|was bluffing|made (?:it|that|this|it all|that one) up|was not telling the truth)(?: (?:about being|to|for|because) .+|${ABOUT})`,
    (m) => take(m[1], 0.88),
  ),
  rule(
    `i (?:was mistaken|made (?:a )?mistake|messed up|got (?:it|that|that one) wrong) (?:about|on|with) ${N}(?: .+)?`,
    (m) => take(m[1], 0.88),
  ),
  rule('i got (?:it|that|that one|this one) (?:all |so |totally )?wrong', () =>
    take(undefined, 0.88),
  ),
  rule(
    "i (?:(?:have|done|totally|just) )*(?:misread|mixed up|mixd up|read) (?:(?:my|the|those|last) )?(?:night 's |last night 's )?(?:pair|pairs|names|nights|days|card|cards|notes|answer|answers|result|results|sheet|book)(?: wrong)?(?: for .+)?",
    (m) =>
      / read /.test(m[0]) && !/ wrong/.test(m[0])
        ? null
        : take(undefined, 0.88),
  ),
  rule(
    `i (?:told|said to|claimed to) .+ (?:that|it|this) was (?:not true|a lie|false|a bluff|made up)`,
    () => take(undefined, 0.9),
  ),
  rule(`i got ${N} (?:all |so |totally )?wrong`, (m) => take(m[1], 0.9)),
  rule(
    `(?:i ${WANT}(?:think|guess|admit)(?: that)? )?(?:i|we) (?:was|were) (?:(?:so|totally|completely|just|dead) )*wrong(?: before| earlier)?${ABOUT}`,
    (m) =>
      // "We were wrong" takes back what somebody else said as much.
      / we were /.test(` ${m[0]}`) && !m[1] ? null : take(m[1], 0.88),
  ),
  rule(`i was wrong to (?:accuse|suspect|blame|doubt|defend|trust) ${N}`, (m) =>
    take(m[1], 0.9),
  ),
  rule(
    `i (?:lied|was lying)(?: (?:earlier|before))?(?: (?:about|when i said) (?!.* (?:take|taking) .*)(?:.*(?:@\\S+|#\\S+|horror|evil).*|(?:it|that|everything|all of it|my (?:role|claim|check|result|info|night|vote|card)|who i am|what i am)))?`,
    (m) => takeNamed(m, 0.88),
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
  rule(
    `i (?:no longer|do not) stand by (?:${MINE}${ABOUT}|${NAMED})(?: anymore| any more)?`,
    (m) => takeNamed(m, 0.92),
  ),
  rule(`(?:i (?:have )?)?changed my mind (?:about|on) ${N}`, (m) =>
    take(m[1], 0.9),
  ),
  // "I meant Bo, not Dana": Dana is what is taken back.
  rule(`i (?:meant|mean) ${N} not ${N}`, (m) =>
    m[1] === m[2] ? null : take(m[2], 0.9),
  ),
];
