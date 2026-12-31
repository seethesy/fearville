// What stands around a statement can make it somebody else's, or take it
// back: "Dana goes: Bo is evil", "nobody buys it, Bo is evil", "Bo is evil.
// Not anymore." The rules in grammar.ts read one clause at a time; these say
// when the words beside it leave it standing. In doubt it does not: a missed
// statement costs little, and one put in a player's mouth is wrong.

const word = (words: string) =>
  `(?:^| )(?:${words.trim().split(/\s+/).join('|')})(?= |$)`;
/** Everybody but the speaker, as a clause names them. */
const THEM =
  '(?:@\\S+|~|he|she|they|you|it|people|someone|somebody|everyone|everybody)';

/**
 * Words that report, doubt, deny or date what is said beside them. One of
 * them in a clause nobody could read is enough to leave its neighbors alone.
 */
const TELLS = `${word(`
  says said saying tells told telling keeps repeats repeated wrote writes
  written typed whisper\\w* shouted yelled mentioned claims claimed claiming
  accus\\w+ quot\\w+ asks asked asking answered replied thinks thought thinking
  believes believed believing buys buying assumed figured convinced feels felt
  guessed wants? wanted agrees? disagrees? doubt\\w* sense nonsense nobody none
  neither nor maybe perhaps possibly (?:at\\sfirst) initially originally anymore longer
  until till otherwise false untrue incorrect fake(?!\\s\\S) myth rumou?rs? irl
  hypothe\\w+ scenario meant screamed voice worse
`)}|(?:^| )(?:${[
  // "Not once did I", "not anymore", and not "not a Haunt" or "not Bo".
  'not (?!(?:the|an?|as|evil|good|me|to|@\\S+|#\\S+)(?: |$))\\S+',
  'not (?:true|so|right|sure|buying|convinced|really|correct)',
  'no (?:one|sense|longer|chance|way)',
  '(?:to|only|want|let us|we) (?:say|think|believe)',
  '(?:say|think|believe)(?: it| that| so)?$',
  '(?:all|too|so|pretty) easy|easy to',
  // "He isn't", "it can't be", "he never was".
  '(?:he|she|they|it|that) (?:is|are|was|were|can|could|does|did|do) (?:so |really |actually |just )?not(?: be| so| him| her| it)?$',
  '(?:he|she|they|it) never (?:is|was|were|did)$',
  '^(?:kind of|kinda|sort of|sorta|ish|sometimes|at times|in a (?:way|sense)|partly|a bit|a little)$',
  'good at|only (?:on|when|if|at|in|to|because)|that is (?:just|only) (?:@\\S+|~|him|her|them|you|what .+)|except',
  'best (?:\\S+ )?(?:player|dressed|friend)|mvp',
  '(?:that|this|it) is (?:so |a |very |pretty )?(?:rich|funny|crazy|cute|hilarious|wild|nuts|insane|ridiculous|stupid|silly|dumb|new|news|take)',
  'a lie|lies',
].join(
  '|',
)})(?= |$)|^(?:oh |yeah |yes |well |hell )*(?:no|nope|nah|not|wrong|sure|me neither|example)$`;
/** Somebody's words or thoughts, by whose they are. */
const OWNED = `(?:^| )(?:${THEM}(?: 's)?|his|her|their|your|whose)(?: (?!my )\\S+){0,2} (?:words?|argument|theory|theories|read|reads|reading|mind|opinion|opinions|point|logic|claims?|story|version|take|views?|case|reasoning|reason|excuse|pitch|messages?|post|reply|answer|response|stance|position|guess|idea|suspicion|eyes|book|head|world|motto|line|defense|defence|plan|list|notes?|chat|side)(?: (?:is|was|are|were|be|again|today|yesterday|here|now|earlier|then|basically|so|far))*$`;
/** A clause that ends as one does before somebody's words are given. */
const LEADS_IN = `(?:^| )(?:${[
  'goes|went',
  "(?:is|'s|was|are|were|be|been|being|all|just|and|am) like",
  'as follows|this|the following|in real life|at work|at school',
  '(?:the|a|their|his|her|your) (?:story|case|idea|theory|plan|narrative|claim|accusation|line|argument|verdict|question|joke) (?:is|was)',
  '(?:option|world|case|scenario|theory) (?:\\d+|[a-d]|one|two|three)',
].join('|')})$`;
const RISKY = new RegExp(`${TELLS}|${OWNED}|${LEADS_IN}`);

/**
 * The speaker's own doings beside a statement: only what they held or said
 * at another time, or do not hold, touches it.
 */
const OWN =
  /^(?:(?:and|because|since|so|as|well|that|then|guess) )*(?:i|my|me|we) /;
const OWN_DOUBT = new RegExp(
  `${word(
    'meant thought joke kid wish hear heard believed assumed figured felt initially originally anymore longer until doubt\\w* disagree refuse irl',
  )}|^(?:(?:and|because|so|but) )*my (?!(?:card|book|notes?|sheet|info|result|results|gut|check|role|ability|clue) )(?:\\S+ ){1,2}(?:told|says|said|thinks|believes|claims|heard)(?: |$)|(?:^| )(?:(?:am|was|were|been) told|(?:can|could|will|do|did|am) not$|at first|first thought|was convinced|not (?:\\S+ )?(?:buy|buying|believe|think|agree|mean|sure|convinced|certain|so|true|know|trust|really|serious|claim|claiming|saying|say (?:so|that|it|this|bo)|exactly|necessarily)(?= |$)|never |real life|at work)`,
);
/** Before a statement: what they said, heard or held then. */
const OWN_LEAD = new RegExp(
  `${word('said say heard asked was were')}|(?:^| )told(?! (?:you|y|everyone|everybody|people|them)(?: |$))`,
);
/** "Let me say it plainly": what follows is what they say now. */
const SAYING =
  /^(?:(?:so|ok|okay|well|and|now) )*(?:let me|i will|i am (?:just )?(?:going to|gonna)|i am here to|i (?:just )?(?:want|have|need) to|i must|i would rather|allow me to) .*(?:say|clear|honest|blunt|tell|share|plain\w*|direct|put it)(?!.* you want)/;

/** Standing by it. */
const FIRM =
  /^(?:(?:and|i have|there is) )*no (?:doubt|question)(?: (?:about it|at all))?$|(?:can|could) not (?:\S+ )?(?:see it|be) any other way$|^(?:and )?i am not (?:joking|kidding)$/;

/** What may stand before a colon and leave what follows the speaker's own. */
const LABEL = new RegExp(
  `^(?: ?(?:${`
  my the a an and so ok okay well right yes yeah look listen now here fine
  honest honestly quick final full hard soft big hot unpopular official public
  update reminder correction edit psa fyi note confession claim claims
  role result results info information check checks vote votes ballot clue
  theory thought thoughts take prediction truth fact facts read guess answer
  suspicion day night last first second third today tonight for from on of it
  is record round no joke this time here goes hear me out \\d+ one two three four five
`
    .trim()
    .split(/\s+/)
    .join('|')}))+$`,
);

/** What people say of a claim that is not their own. */
const REACTS =
  '(?:that|this|it) is (?:(?:so|very|a|an|just|really|pretty|quite|too) )*(?:rich|funny|crazy|cute|hilarious|wild|nuts|insane|ridiculous|stupid|silly|dumb|new|news|take|stretch|reach|bold|big claim|bold claim|good one)(?: .*)?';
/** Short questions that throw a claim back at whoever made it. */
const ECHOES =
  /^(?:(?:oh|wait|like|ok|but|and|um) )*(?:really|seriously|huh|what|proof|source|evidence|reason|reasons|based on .*|since when|says who|how|why|how so|why so|right|no|yes|for real|are you .*|you (?:sure|serious).*)$/;
/** Whether a question leaves nothing of what stands before it. */
export const throwsBack = (asked: string): boolean =>
  ECHOES.test(asked) || takesBack(asked);

/**
 * Whether an unread clause leaves the statements beside it to somebody else,
 * or takes them back. `before` and `after` are the marks around it, and
 * `leads` whether the statement follows it.
 */
export function risky(
  clause: string,
  {
    before = '',
    after = '',
    leads,
  }: { before?: string; after?: string; leads: boolean },
): boolean {
  const bare = clause.trim();
  if (!bare || FIRM.test(bare) || (leads && SAYING.test(bare))) return false;
  if (leads && after.trim() === ':' && !LABEL.test(bare)) return true;
  // "Bo is evil - Dana": signed with a name.
  if (/^[-–—(]$/.test(before.trim()) && /^(?:@\S+|~)$/.test(bare)) return true;
  if (OWN.test(bare + ' '))
    return OWN_DOUBT.test(bare) || (leads && OWN_LEAD.test(bare));
  return RISKY.test(bare);
}

/**
 * Whether an unread sentence is about the statement before it and leaves it
 * to somebody else or takes it back: "Dana said that", "I don't believe it",
 * "Not anymore", "Wrong".
 */
const TAKES_BACK = new RegExp(
  `^(?:${[
    // Short enough to be about nothing else.
    '(?:oh |ok |okay |ah |well )*(?:nvm|never mind|nevermind)(?: .*)?',
    '(?:(?:oh|ok|ah|so|but) )*(?:sorry )?(?:my bad|my mistake|oops|oopsie|whoops)(?: sorry)?',
    '(?:i )?(?:think|guess|suppose|believe|hope) not',
    '(?:well )?i (?:wish|doubt (?:it|that)|joke|kid)(?: .*)?',
    '(?:well |oh )?if only(?: .*)?',
    "in (?:your|his|her|their|my|@\\S+ 's) dreams?",
    "(?:not )?(?:(?:my|your|his|her|their|those|these)|@\\S+ 's) (?:exact )?words(?: .*)?",
    `${THEM} (?:told|asked|made|makes|wants?|wanted|paid) (?:me|us)(?: to)? (?:say|post|type|write|claim).*`,
    'at least .*',
    // "Not in this game", "my cat typed that", "that was my brother".
    'not (?!(?:joking|kidding|sorry|even close|a doubt|that it|that i|going to lie|much|my problem)(?: |$)).*',
    '.*(?:typed|wrote|posted|sent|texted) (?:that|this|it|the last one)(?: .*)?',
    '(?:that|this|it) was my (?!(?:\\S+ )?(?:check|checks|role|read|card|vote|guess|night|result|pair|answer|claim|info)(?: |$)).*',
    '(?:true or false|yes or no|fact or fiction|evil or good|good or evil)(?: .*)?',
    '(?:no )?@\\S+ (?:is|was)',
    '.* i (?:mean|meant)',
    '(?:\\S+ )?not',
    // Said of what somebody else said: "that's rich", "tell me another one".
    REACTS,
    'tell me .*',
    `(?:${THEM} )?(?:said|says|goes|went|wrote)(?: \\S+){0,2}`,
    '(?:end|un)? ?(?:quote|unquote)(?: .*)?',
    '(?:@\\S+|~) (?:last|day|night|yesterday|today|earlier|this|\\d+)(?: .*)?',
    '(?:or )?(?:is|are|was|were|am|does|do|did) (?:he|she|they|it|i|you|we)(?: not)?(?: really)?',
    '(?:i )?(?:was|used to be) (?:the |a |an )?(?:#\\S+|evil|good|horror|once|last|before|yesterday)(?: .*)?',
    'do (?:you|we|they|people) .*',
    'sounds? (?:so |very |really |pretty |kinda |a bit )*(?:silly|wrong|fake|dumb|stupid|off|crazy|weird|made up|unlikely|odd|funny|mad|insane)',
    'what (?:an? .*|nonsense|rubbish|garbage|bull)',
    '(?:but |well |ok |oh |no |yeah )*(?:he|she|they|it) (?:is|are|was|were|can|could) (?:so |really |actually |just )?not(?: be)?(?: .{1,12})?',
    '(?:but |well |ok |oh |no |yeah )*(?:he|she|they|it) never (?:is|was|were)',
    '(?:oh |yeah |yes |well |but |hell )*(?:no|nope|nah|not|wrong|false|incorrect|untrue|lies|nonsense|rubbish)',
    `(?:oh |yeah |yes |well |but )*(?:not|no longer) (?:any ?more|any more|now|really|true|so|buying it|me|today)`,
    // "- said Dana"
    `[-–—,] ?(?:(?:said|says|quote|by|from) )?(?:@\\S+|~).*`,
    `(?:said|says|quoting|quote|source|credit) .*`,
    `(?:or )?so (?:${THEM}|i) .*`,
    '(?:or )?(?:at least )?i (?:thought|believed|assumed|figured) (?:so|that|it)(?: .*)?',
    'now i (?:trust|believe|think|know better).*',
    '(?:that|this|it) (?:is|was) (?:one|another|a possible|a|the) (?:option|theory|possibility|idea|story|rumou?r|gossip|word|claim|talk|joke|lie|bluff|plan|trap|test|bait).*',
    `(?:that|this|it|which) (?:is|was) (?:what|how|not|wrong|false|a lie|nonsense|only|just)(?! (?:i (?:think|believe|say|know)|my|complicated|hard|difficult|rocket science|a secret|close|even close|up for debate)(?: |$)).*`,
    `(?:that|this|it) (?:is|was) (?:${THEM} 's|his|her|their|your|before|yesterday|then|day \\d).*`,
    `.*(?:^| )${THEM}(?: \\S+)? (?:says?|said|thinks?|thought|claims?|claimed|believes?|wants?|wrote) (?:that|so|it|this|us)(?: .*)?`,
    `.*(?:^| )(?:do|did|can|could|will|would) not (?:\\S+ )?(?:believe|buy|think|mean|agree|trust|say)(?: \\S+)? (?:it|that|so|this)(?: .*)?`,
    `(?:now )?i am not (?:\\S+ )?(?:sure|convinced|certain|buying).*`,
    `.*(?:^| )(?:not me|anymore|any more|no longer|changed my mind)(?: .*)?`,
  ].join('|')})$`,
);
export const takesBack = (sentence: string): boolean =>
  TAKES_BACK.test(
    sentence
      .replace(/^\s*\(/, '')
      .replace(/(?<=\S.*) ?[,;:()\-–—] ?/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
/** How a few words after a statement can begin and leave it as it is. */
const CLOSERS = new RegExp(
  `^(?:${`
  ok okay k next done noted easy simple period facts sorry thanks cheers yep yes
  yeah yup sigh ugh wow damn trust believe vote kill hang execute look listen
  watch think change fight sue bye hi hello calling happy end boom bam
  please checks gut leave let pick choose ask case since been always sadly
  obviously clearly seriously honestly definitely absolutely certainly aye oh
  i he she they we you there that this it my his her their one all both who
  `
    .trim()
    .split(/\s+/)
    .join(
      '|',
    )}|prove me|just (?:a |my )?(?:gut|vibes?|feeling|guess|hunch|read|opinion|instinct)|no (?:reason|doubt|question|hard|offense|offence|joke|cap|lie|mercy|regrets))(?: |$)`,
);
/**
 * A few words by themselves after a statement, naming nobody: "Irl.",
 * "Testing.", "60 40.", "Gotcha." What they do to it is anybody's guess, so
 * only the ones known to leave it alone do.
 */
export const trails = (sentence: string): boolean => {
  const bare = flat(sentence);
  return (
    bare.split(' ').length <= 3 && !/[@~#]/.test(bare) && !CLOSERS.test(bare)
  );
};
/** Words that say the one just said was a slip. */
const SLIP =
  '(?:no wait|wait(?: wait)?(?: no)?|i mean|i meant|meant|make that|or rather|correction|typo|autocorrect|(?:that|this|it) was (?:a |my )?(?:typo|autocorrect|mistake|slip)|scratch that)';
const HESITATION =
  '(?:sorry|oops|oopsie|no|nah|ugh|argh|ahh?|actually|my bad|uh|um|well|crap|damn|shoot|ok|okay|and|so)';
/** Nothing but what could stand in the place of a word said before. */
const INSTEAD =
  "(?:(?:@\\S+|~|#\\S+|yes|no|good|goodside|evil|innocent|the|a|an|and|or|not|horror|night|\\d+|one|two|three|first|second|it|that|was|were|is|'s|he|she) ?)";
const SLIPPED = new RegExp(
  `^(?:${HESITATION} )*(?:${SLIP}(?: .*)?|(?:${HESITATION} )*(?:sorry|oops|actually|my bad)(?: no)? ${INSTEAD}+|(?:edit|correction|update|fix) ${INSTEAD}+|(?:@\\S+|~|#\\S+|good|goodside|evil) i (?:mean|meant))$`,
);
/** "No, Dana": what follows stands in the place of what came before. */
const RATHER = /^ ?(?:oh |ah |wait |ok )?no ?, .*(?:@|~|#|evil|good|horror)/;
const MEANT = new RegExp(`^(?:${HESITATION} )*i mean (?!${INSTEAD}+$)`);
const flat = (words: string) =>
  words
    .replace(/[,;:()\-–—¦]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** Putting another name or word in the place of what was just said. */
export const corrects = (sentence: string): boolean => {
  if (RATHER.test(sentence)) return true;
  const bare = flat(sentence);
  // "I mean, look at Bo" is only a way to go on; "sorry, Bo is evil" too.
  return (
    SLIPPED.test(bare) &&
    !MEANT.test(bare) &&
    !/^(?:(?:sorry|oops|actually|my bad|no|well|ok|okay|and|so) )+@\S+ (?:is|'s) /.test(
      bare,
    )
  );
};
/** The same inside a sentence: "Bo is evil, I mean Dana", "scratch the last". */
export const undoes = (clause: string): boolean =>
  corrects(clause) ||
  /^(?:(?:please|just|wait|actually|so|and|but|i) )*(?:scratch|strike|scrap|unsay|take back|taking back|retract|withdraw)(?: |$)/.test(
    flat(clause),
  );
/** A sentence after which somebody else's words follow. */
export const handsOver = (sentence: string): boolean =>
  /:$|(?:@\S+|~).*,$|(?:says?|said|goes|went|wrote|typed|claimed|is|was) (?:this|the following|like this|as follows)$/.test(
    sentence.trim(),
  );

/** Somebody who is not the speaker, in a clause without a verb of its own. */
export const others = (clause: string): boolean =>
  /(?:^| )(?:@\S+|~|he|she|they|you|someone|somebody|everyone|everybody|people|who)(?= |$)/.test(
    clause,
  );

/**
 * "Good" as praise or thanks, which says nothing of a side: "Bo is really
 * good", "I'm good now", "you're good".
 */
const PRAISE =
  /(?:^| )good and (?!@|evil|innocent|i |he |she |they )\S+$|(?:^| )(?:really|very|so|pretty|actually|just|too|super|quite|genuinely|literally|honestly|you are) good(?= |$)|(?:^| )good (?:(?:player|person|people|guys|one|ones|at|to|for|with|together|enough|though|now|right now|again|today|tonight|tomorrow|later|here|thanks|thank|mate|buddy)(?= |$)|[,;:()\-–—] (?:thanks|thank|for now|now))|(?:^| )(?:thanks|thank you) .*good(?= |$)/;
/** Asked after, or only just back: "good" is how they are doing. */
const WELL =
  /(?:^| )(?:how (?:is|are|'s)|asking|text(?:ed|ing)|online|offline|wifi|connection|reconnect\w*|on (?:his|her|their|my) way|ready|afk|brb|lag\w*|phone|back in|be right back|bathroom|toilet|a drink|kettle|ok|okay|all right|hurt|sick|tired)(?= |$)/;
export const praise = (clause: string, message: string): boolean => {
  const said = clause
    .trim()
    .replace(/(?:the|one of the) good (?:guys|ones)/g, '');
  if (PRAISE.test(said)) return true;
  // "Bo is good and tired", "good and dead": how they are.
  const how =
    / good and (?!@|~|#|i |my |he |she |they |we |it |so |the |that )\S+(?= (?:[.,]|$)|$)/;
  return /(?:^| )good$/.test(said) && (WELL.test(message) || how.test(message));
};

/**
 * Whether the speaker says that what they state of two players came from
 * their own ability: a night, a check, what they were told or their role.
 */
export const informed = (message: string): boolean =>
  /(?:^| )(?:night (?:\d|one|two|three|four|five)|(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|last) night)(?= |$)|(?:^| )(?:my|i|we) (?:\S+ ){0,4}(?:check\w*|results?|info\w*|clues?|learn\w*|investigat\w*|looked|saw|peeked|tested|scanned|examined|visited|picked|chose|ability|power|told|shown|asked|cards?|book|sheet)(?= |$)|(?:^| )(?:the (?:game|book|card)|they|it) (?:showed|told|gave|says|said)(?= |$)|(?:^|\. ?)#\S+ (?:btw|obv|obviously|speaking|[.,:]|$)|(?:^| )(?:i am|claiming|as|my role is) (?:\S+ ){0,2}#|(?:^| )#\S+ (?:here|results?|info|checks?|claim)(?= |$)|^\W*(?:results?|info|checks?) /.test(
    message,
  );
