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
  neither nor maybe perhaps possibly first initially originally anymore longer
  until till otherwise false untrue incorrect fake myth rumou?rs? irl
  hypothe\\w+ scenario meant screamed voice
`)}|(?:^| )(?:${[
  // "Not once did I", "not anymore", and not "not a Haunt" or "not Bo".
  'not (?!(?:the|an?|as|evil|good|me|to|@\\S+|#\\S+)(?: |$))\\S+',
  'not (?:true|so|right|sure|buying|convinced|really|correct)',
  'no (?:one|sense|longer|chance|way)',
  '(?:to|only|want|let us|we) (?:say|think|believe)',
  '(?:say|think|believe)(?: it| that| so)?$',
  '(?:all|too|so|pretty) easy|easy to',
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
    'meant thought believed assumed figured convinced felt first initially originally anymore longer until doubt\\w* disagree refuse irl',
  )}|(?:^| )(?:not (?!(?:the|an?|evil|good|@\\S+|#\\S+)(?: |$))|never |real life|at work)`,
);
/** Before a statement: what they said, heard or held then. */
const OWN_LEAD = new RegExp(
  `${word('said say heard asked was were')}|(?:^| )told(?! (?:you|y|everyone|everybody|people|them)(?: |$))`,
);
/** "Let me say it plainly": what follows is what they say now. */
const SAYING =
  /^(?:(?:so|ok|okay|well|and|now) )*(?:let me|i will|i am (?:just )?(?:going to|gonna)|i am here to|i (?:just )?(?:want|have|need) to|i must|allow me to) .*(?:say|clear|honest|blunt|tell|share|plain\w*|direct|put it)(?!.* you want)/;

/** Standing by it. */
const FIRM =
  /^(?:(?:and|i have|there is) )*no (?:doubt|question)(?: (?:about it|at all))?$|^(?:and )?i am not (?:joking|kidding)$/;

/** What may stand before a colon and leave what follows the speaker's own. */
const LABEL = new RegExp(
  `^(?: ?(?:${`
  my the a an and so ok okay well right yes yeah look listen now here fine
  honest honestly quick final full hard soft big hot unpopular official public
  update reminder correction edit psa fyi note confession claim claims
  role result results info information check checks vote votes ballot clue
  theory thought thoughts take prediction truth fact facts read guess answer
  suspicion day night last first second third today tonight for from on of it
  is record round \\d+ one two three four five
`
    .trim()
    .split(/\s+/)
    .join('|')}))+$`,
);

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
  if (/^[-–—]$/.test(before.trim()) && /^(?:@\S+|~)$/.test(bare)) return true;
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
    '(?:oh |yeah |yes |well |but |hell )*(?:no|nope|nah|not|wrong|false|incorrect|untrue|lies|nonsense|rubbish)',
    `(?:oh |yeah |yes |well |but )*(?:not|no longer) (?:any ?more|any more|now|really|true|so|buying it|me|today)`,
    // "- said Dana"
    `[-–—,] ?(?:(?:said|says|quote|by|from) )?(?:@\\S+|~).*`,
    `(?:said|says|quoting|quote|source|credit) .*`,
    `(?:or )?so (?:${THEM}|i) .*`,
    '(?:or )?(?:at least )?i (?:thought|believed|assumed|figured) (?:so|that|it)(?: .*)?',
    'now i (?:trust|believe|think|know better).*',
    '(?:that|this|it) (?:is|was) (?:one|another|a possible) (?:option|theory|possibility|idea|story).*',
    `(?:that|this|it|which) (?:is|was) (?:what|how|not|wrong|false|a lie|nonsense|only|just)(?! (?:i (?:think|believe|say|know)|my)(?: |$)).*`,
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
/** Putting another name or word in the place of what was just said. */
export const corrects = (sentence: string): boolean =>
  /^\W*(?:(?:sorry|wait|oops|oopsie|no|ugh|argh|actually|my bad|uh|um|well)\W+)*(?:correction|typo|i meant|make that|i mean @\S+\W*$)/.test(
    sentence.trim(),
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
  /(?:^| )(?:really|very|so|pretty|actually|just|too|super|quite|genuinely|literally|honestly|you are) good(?= |$)|(?:^| )good (?:(?:player|person|people|guys|one|ones|at|to|for|with|together|enough|though|now|right now|again|today|tonight|tomorrow|later|here|thanks|thank|mate|buddy)(?= |$)|[,;:()\-–—] (?:thanks|thank|for now|now))|(?:^| )(?:thanks|thank you) .*good(?= |$)/;
/** Asked after, or only just back: "good" is how they are doing. */
const WELL =
  /(?:^| )(?:how (?:is|are|'s)|asking|text(?:ed|ing)|online|offline|wifi|connection|reconnect\w*|on (?:his|her|their|my) way|ready|afk|brb|lag\w*|phone)(?= |$)/;
export const praise = (clause: string, message: string): boolean => {
  const said = clause
    .trim()
    .replace(/(?:the|one of the) good (?:guys|ones)/g, '');
  return PRAISE.test(said) || (/(?:^| )good$/.test(said) && WELL.test(message));
};

/**
 * Whether the speaker says that what they state of two players came from
 * their own ability: a night, a check, what they were told or their role.
 */
export const informed = (message: string): boolean =>
  /(?:^| )(?:night (?:\d|one|two|three|four|five)|(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|last) night)(?= |$)|(?:^| )(?:my|i|we) (?:\S+ ){0,4}(?:check\w*|results?|info\w*|clues?|learn\w*|investigat\w*|looked|saw|peeked|tested|scanned|examined|visited|picked|chose|ability|power|told|shown)(?= |$)|(?:^| )(?:i am|claiming|as|my role is) (?:\S+ ){0,2}#|(?:^| )#\S+ (?:here|results?|info|checks?|claim)(?= |$)|^\W*(?:results?|info|checks?) /.test(
    message,
  );
