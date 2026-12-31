// The same thing said in other words, put the way the grammar says it: what
// opens and ends a sentence without changing it, asides, and two sentences
// run together. Nothing here may change what a sentence says: a phrase that
// could mean more than one thing is left for the grammar not to know.

const words = (list: string) => list.trim().replaceAll(/\s*\n\s*/g, ' ');
/** Said before a statement without changing it. */
const OPENERS = new RegExp(
  `^(?:(?:${[
    'no(?! (?:#|one|way|chance|doubt))',
    'y all|you guys|hello all|hi all|hey all|good (?:morning|evening|afternoon|day)',
    'hear me out|(?:i )?can confirm(?: that)?|trust me|believe me|for real|real talk|no cap|no joke',
    'to be (?:honest|clear|fair|frank|blunt|safe)|for the record|for clarity',
    'i (?:told|keep telling|have been telling) (?:you|y all)(?: all| guys)?(?: that)?(?! (?:about|not|what|to|so|this|it)(?: |$))|the way i see it|for the last time',
    'for what it is worth|for whatever it is worth',
    'just so you know|just so everyone knows|so you know|heads up',
    'in my (?:opinion|humble opinion)|if you ask me',
    'i swear|i promise|i swear to god|honest to god',
    'i am telling you|i tell you|i can tell you(?: now)?|i will say it|i will say this',
    'i (?:just )?(?:want|have|need|would like|should like) to (?:admit|say|state|share|announce|declare|confess|begin by saying|begin by declaring|make clear)(?: that)?',
    'i must (?:admit|say|confess|object)(?: that)?|i admit(?: that)?|i confess(?: that)?',
    'let me (?:just )?(?:say|be clear|be honest)(?: that)?',
    'the? ?truth is|the thing is|fact is|not going to lie|not going to hide it',
    'confession time|time to (?:claim|come clean|talk)|coming clean|coming out',
    '(?:just )?putting it out there|coming forward|here goes|here it is|out with it',
    'since (?:we are|everybody is|everyone is|you are)(?: all)? (?:sharing|claiming|asking)',
    'like i said|as i said|i repeat|listen up|by the way|on that note',
    '(?:full|hard|soft) claim|my (?:claim|role)(?! is)|cards on the table|let us be clear',
    'it pains me to say(?: it| this)?|i hate to say(?: it| this)?|i am sorry(?: to (?:do|say) this)?',
    'final answer|calling it(?: now)?|i am calling it(?: now)?|breaking news|plot twist',
    'at this point|as of now|first of all|for now',
    // Last: a word by itself comes after the phrases it begins.
    ...words(`ok okay k kk well so yeah yea ya yes yep yup nah nope look listen
      guys hey hi hello hiii hiya everyone everybody all folks people team town
      yo bro man dude mate bestie babe hun darling darlings dear dears lads
      fam friends ladies gentlemen honestly tbh ngl fwiw imo imho actually
      anyway anyways btw fyi psa alright aight right now oh um uh uhh umm hmm
      hm wait sorry please fr again still also and but then plus because since
      however though update reminder correction edit fine welp ugh omg wow jeez
      oops oopsie whoops just basically obviously clearly frankly seriously personally confession
      claim morning arr`).split(' '),
  ].join('|')})(?: |$))+`,
);
/** Said after one. */
const ENDINGS = new RegExp(
  `(?:(?:^| )(?:${[
    ...words(`imo imho tbh ngl guys everyone everybody all folks people town fr
      ok okay k btw definitely 100 too also today now again though period final
      honestly obviously obv obvs clearly man bro dude lads mate buddy anyway
      sorry here thanks tomorrow tonight later chat gang fam bestie babe dear
      dears darling love hun boss jeez geez smh ffs ugh cmon omg wow yo
      literally already seriously frankly easy ez gg next done ha hi hello
      peeps loves boys girls ladies happy please yourself then`).split(' '),
    'for sure|i swear|i promise|i swear to god|by the way|trust me|believe me',
    'no doubt|no question|as well|right now|just saying|just so you know',
    'full stop|for real|to be honest|in my (?:opinion|book|view)|this time|this round',
    'at all|and that is (?:final|that|it|my final (?:word|answer))|my bad|end of story|thank you',
    'this evening|this morning|y all|you guys|you all|you (?:absolute )?(?:muppets?|idiots?|fools?|donuts?|walnuts?|clowns?|goofs?)',
    'from the record|ez game|easy game',
    'no cap|not joking|not kidding|not even joking|and i mean it|come on',
    'calling it(?: now)?|i am calling it(?: now)?|i called it|i said it|final answer|my final answer',
    'ask anyone|simple as|mark my words|once and for all|no hard feelings|nothing personal',
    'oh my god|for god s sake|with a heavy heart|like it or not|believe it or not',
    'and you know it|as you know|hands down|by far|any day|every time i look',
    'i can feel it(?: in my bones)?|i would bet (?:my \\S+|money|anything) on it|i would stake my \\S+ on it',
    'after all|for that matter|as it happens|at this point|if you ask me|out loud',
    'as far as i (?:know|can tell|can see)|as (?:hell|expected|i expected)|by elimination|no doubt about it',
    'over here|as a matter of fact|in fact|to be clear|to be fair',
    '(?:ask|help|save|protect|do not kill|do not vote|do not hang|leave) me(?: alone)?',
  ].join('|')}))+$`,
);

/**
 * A clause without its marks, then without what opens it, what ends it and
 * who is spoken to.
 */
export function trimmed(clause: string): [string, string, string, string] {
  const bare = clause
    .replace(/[,;:()\-–—¦]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const opened = bare.replace(OPENERS, '').trim();
  const ended = opened
    .replace(ENDINGS, '')
    // "Bo is evil, I think": the doubt where the grammar has it.
    .replace(/^(?!i )(.+) i (think|guess|reckon|believe|suspect)$/, 'i $2 $1')
    .trim();
  // Somebody spoken to, before or after: "Bo, I am the Doctor."
  const called = ended
    .replace(/^@\S+ (?:come on |cmon |no |nah |look |listen )?(?=i |my )/, '')
    .replace(OPENERS, '')
    .replace(/(?<= (?!on |for |about |of |with |and |or |is |=)\S+) @\S+$/, '')
    .replace(ENDINGS, '')
    .trim();
  return [bare, opened, ended, called];
}

/** What a sentence can be over with before the next one begins unmarked. */
const DONE =
  '(?:evil|good|goodside|horror|innocent|haunt|baddies|village|#\\S+|(?:on|for|about) @\\S+)';
/** How the next one begins. Never with "I was told", "he says" or "why". */
const STARTS = `(?:${[
  'leave|look at|go|stop|quit|trust (?:me|him|her|them|this)|look how|sorry',
  'i (?:am|have|had|called|can|know|swear|feel|sat|checked|looked at|saw|took|did|need|want|will)',
  '(?:he|she|they|it) (?:is|was|are|were|has|have|had|just|never|always|even|can|will|does|did|did not|does not|is not)(?! (?:sa(?:y|id|ying)|thought|told|convinced))',
  'you (?:are|can|know|all|just|guys)|that is|this is|there is',
  'my|his|her|their|our|we (?:are|have|can|need|should)',
  'vote|voting|yes on|no on|end of|calling it|night \\d',
].join('|')})`;
const RUN_ON = new RegExp(
  `(?<= ${DONE}(?: (?:guys|y all|bro|man|dude|@\\S+))?) (?=${STARTS}(?: |$))`,
  'g',
);

const PAIR_OF =
  '(?:em|them|the two|the 2|those two|those 2|these two|these 2|the pair|that pair|this pair|whom|which|you two|the two of them|those|these)';
const SIDE_WORD =
  '(?:not |the |a |an )*(?:#\\S+|evil|good|goodside|horror|innocent|haunt)';
const REWRITES: readonly [RegExp, string][] = [
  // "bo = evil", "jay = watchman", "percival: evil".
  [new RegExp(`(@\\S+) = (?=${SIDE_WORD}(?: |$))`, 'g'), '$1 is '],
  [/(@\S+) : (?=(?:not )?(?:the )?(?:evil|horror)(?: [,;]|$| $))/g, '$1 is '],
  [
    /^( ?(?:(?:ok|okay|so|well|fine|yes|full|hard|soft|official|public|final|real|honest|quick|now|here|is|the|a) )*)(?:my )?(claim|role) : (?=(?:the )?#)/,
    '$1my $2 is ',
  ],
  [
    / , (?:in my (?:opinion|book|view)|imo|imho|honestly|obviously|clearly|frankly|for sure|sadly|sorry|like i said|as i said|of course|with respect|with all due respect|on the other hand|to be honest) , /g,
    ' ',
  ],
  [/ , i (?:think|believe|guess|suspect|reckon) , /g, ' probably '],
  [new RegExp(` (?:one|1) (?:of|o) ${PAIR_OF}(?= |$)`, 'g'), ' one of them'],
  [/ (?:one|1) o (?=@)/g, ' one of '],
  [/ 1 (?=(?:is|=|of) )/g, ' one '],
  [/ then (?=(?:the )?(?:#\S+|one))/g, ' '],
  // An "if" that is only manners.
  [
    / (?:,? ?)(?:if|in case) (?:(?:that|this|it) (?:helps|matters|was not clear|is not clear|was not obvious)|you (?:must know|missed it|care|are wondering|ask me)|(?:anyone|anybody|people|y all|you) (?:cares?|asks?(?! @)|missed (?:it|that|this)|needs? to know|(?:is|are) wondering)|ever i saw one|it (?:is of|should be of) (?:any )?(?:help|use))(?: to (?:anyone|anybody|you))?(?= |$)/g,
    '',
  ],
  [
    / (?:i )?(?:do not know|idk|not sure) if (?:i should (?:say|share) (?:this|that|it)|(?:people|anyone|you|y all) (?:missed|saw|caught|noticed) (?:it|that|this))(?: but)?(?= |$)/g,
    ' ,',
  ],
  // "I'm pressing yes when Bo comes up", "when Bo comes up, I say no".
  [
    / (yes|no)( so hard)? ,?(?: ?)(?:when|once|as soon as) (@\S+)(?: 's name)? (?:comes?|is|gets?) (?:up|called|to (?:the|a) vote)(?: for (?:a |the )?vote)?(?= |$)/g,
    ' $1$2 on $3',
  ],
  [
    /^ ?(?:when|once|as soon as) (@\S+)(?: 's name)? (?:comes?|is|gets?) (?:up|called|to (?:the|a) vote)(?: for (?:a |the )?vote)? ,? ?(i (?:\S+ ){0,3}(?:say|vote|voting)) (yes|no)(?= )/g,
    ' $2 $3 on $1',
  ],
  // When the vote comes, which it will.
  [
    / (?:,? ?)(?:when|once|as soon as|the (?:second|moment|minute)) (?:the time comes|(?:it|@\S+|he|she|they) (?:comes?|is|goes|gets?) (?:up|to (?:the|a) vote)(?: for (?:a |the )?vote)?|(?:his|her|their|@\S+ 's) name (?:is called|comes up)|(?:somebody|someone|anyone|you) (?:puts?|nominates?) (?:him|her|them|@\S+)(?: up)?)(?= |$)/g,
    '',
  ],
  // "Yes on Bo, yes yes yes".
  [/(?<=(?:on|for) @\S+)(?: ,?(?:yes|no))+(?= *$)/g, ''],
  [/ (?:4|for) me(?= |$)/g, ' for me'],
  // "I checked Bo and Dana said no": Dana said it, or both were a no.
  [/ and (@\S+) (?=(?:said|says) )/g, ' and $1 ~ '],
  [/ i (think|guess|believe)(?: i \1)+(?= )/g, ' i $1'],
  // "…yes on you, Bo".
  [/ you (?=@\S+(?: |$))/g, ' '],
];

/** A sentence in tokens, put the way the grammar puts it. */
export function rephrase(sentence: string): string {
  let out = ` ${sentence.trim()} `;
  for (const [pattern, by] of REWRITES) out = out.replace(pattern, by);
  return out
    .replace(RUN_ON, ' , ')
    .replace(/(?: ,)+(?= )/g, ' ,')
    .replace(/\s+/g, ' ');
}
