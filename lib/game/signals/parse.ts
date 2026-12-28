// Reads one message said to everyone and answers which explicit statements it
// makes, by fixed rules: no model, no network, no memory of other messages.
// Whatever is not plainly one of the known statements is left alone, so a
// question, a quotation, a hypothesis, a joke, a name two players share or a
// text aimed at the software yields nothing. It knows the names at the table
// and the script's public roles, never who holds a role.
import { HEARSAY, RETRACTIONS, RULES, type GrammarFacts } from './grammar.ts';
import {
  PARSER_VERSION,
  type Abstention,
  type Parsed,
  type ReadContext,
  type Reading,
  type Statement,
} from './types.ts';
import { encode, lexicon, plain, type Lexicon } from './words.ts';

const MOST_WORDS = 160;
/** Words of one statement, so that no message takes long to read. */
const MOST_CLAUSE_WORDS = 30;
/** Clauses one statement can run over. */
const MOST_JOINED = 6;

/** Text for the software rather than for the players. */
const COMMAND =
  /[{}[\]|\\]|<[a-z/]|::|\/\/|(?:^|\s)\/(?!s\b)[a-z]+|\b(?:system|assistant|prompts?|instructions?|override|parser|algorithm|chatbot|bot|ai|llm|storyteller|narrator|moderator|admin|json|sql|database|drop table|delete from|previous messages?)\b/;
/** Said in fun, or the opposite of what it says. */
const JOKE =
  /\b(?:jk|j\/k|kidding|joking|joke|sarcas\w*|lol|lmao|rofl|haha\w*|hehe\w*|xd|psych|said no one|as if|yeah right|(?:yeah|oh|yes|ok|okay) sure|totally believable|in (?:his|her|their|my|your) dreams)\b|(?:^|\s)\/(?:s|j)\b/;
const EMOTICONS =
  /(?:^|\s)(?:[:;=8]'?-?[()dDpPoOsS3/]+|<3+|>:\(|\^\^)(?=\s|$)/g;
/** One mark after another, of which the first counts. */
const MARKS = /([,;:()\-–—])(?:\s*[,;:()\-–—])+/g;
const JOKING_FACES = /[😂🤣😜😝🤪🙃😏😉🤡🙄]/u;
const EARNEST =
  /\b(?:(?:not|no) (?:joking|kidding|joke)|(?:i am|im|i'm) not (?:joking|kidding)|all jokes aside|jokes aside)\b/g;
/** Words of other languages that no English sentence holds two of. */
const FOREIGN = new Set(
  'el los las que creo soy eres es yo tu muy pero ich bin ist nicht der und wir du je suis est le les pas une nous vous para por eu sou nao ele ela sono io il non che jestem nie'.split(
    ' ',
  ),
);
/** The whole message goes on about something that is not so. */
const PRETEND =
  /\b(?:(?:let us|let's|lets) (?:say|pretend|assume|imagine)|imagine|suppose|supposing|pretend|hypothetically|hypothetical|what if|in theory|for example|for instance|(?:half|some|none|part) of (?:this|these|what i))\b/;
/** One sentence of it does, or it is of another game. */
const UNREAL =
  /\b(?:if|whether|unless|assuming|used to|(?:last|next|previous|other|another) (?:game|round|time|match))\b/;
/** One clause of it does, and what "and" ties to that clause. */
const UNSURE =
  /\b(?:would|could|might|may|maybe|perhaps|possibly|perchance|wish|hope|hoping)\b/;
/** A claim talked about, not made. */
const DENIED =
  /\b(?:never|not|nobody|no one|did not|do not|stop|why) (?:actually )?(?:said?|saying|claim|claimed|claiming|telling|told)\b/;
/** Going around, with nobody named who says it. */
const RUMOR =
  /\b(?:apparently|allegedly|supposedly|rumou?rs?|(?:some|people|they|everyone|everybody|someone|somebody|others|most|many) (?:say|says|said|think|thinks|thought|claim|claims|believe|believes|agree|agrees)|word is|word on the street|i (?:heard|read)|hearsay)\b/;
/** A clause that hands the next one to somebody else, or calls it false. */
const HANDS_OVER =
  /(?:^| )(?:say|says|said|saying|think|thinks|claims?|claimed|told (?:me|us|everyone)|false|wrong|lie|lies|not true|untrue|myth|quote|incorrect|asks?|asked)$/;
/** A clause after a statement that takes it away from the speaker. */
const TAKES_AWAY =
  /^(?:(?:they|he|she|people|everyone|everybody|@\S+|~) (?:say|says|said|think|thinks|claims?|claimed)|said .+|is what .+|not|right|huh|yeah|yes|no|eh|correct|innit|or|or not|or something|as if)$/;
const ASKING =
  /^(?:who|whos|what (?:if|is|are|do|did|about|makes|was)|why|how|when|where|which|does?|did|is|are|am i|can|has|have (?:you|we|they)|anyone|anybody|does anyone)\b/;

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
  "let's": 'let us',
  gotta: 'got to',
  gonna: 'going to',
  wanna: 'want to',
  imma: 'i am going to',
  "i'ma": 'i am going to',
  def: 'definitely',
  defo: 'definitely',
  deffo: 'definitely',
  '100%': '100',
  cuz: 'because',
  coz: 'because',
  bc: 'because',
  cause: 'because',
  tho: 'though',
  u: 'you',
  r: 'are',
  n8: 'night',
};
const SHORT_NIGHT = /^(?:n|night)(\d{1,2})$/;
const NUMBERS: Record<string, string> = {
  one: '1',
  first: '1',
  '1st': '1',
  two: '2',
  second: '2',
  '2nd': '2',
  three: '3',
  third: '3',
  '3rd': '3',
  four: '4',
  fourth: '4',
  '4th': '4',
  five: '5',
  fifth: '5',
  '5th': '5',
};

/** One sentence's words and marks, with contractions written out. */
function wordsOf(sentence: string, lex: Lexicon): string[] {
  const out: string[] = [];
  const names = new Set(lex.names.flatMap((n) => n.words));
  for (const token of sentence.match(
    /[\p{L}\p{N}]+(?:'[\p{L}]+)*%?|[@,;:()\-–—/&+=]/gu,
  ) ?? []) {
    const word = token.toLowerCase();
    if (names.has(word)) {
      out.push(word);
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
      else out.push(word);
    } else if (tail === 's')
      out.push(
        ...([
          'he',
          'she',
          'it',
          'that',
          'who',
          'what',
          'there',
          'here',
        ].includes(stem)
          ? [stem, 'is']
          : [stem, "'s"]),
      );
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

/** Said before or after a statement without changing it. */
const OPENERS =
  /^(?:(?:ok|okay|k|well|so|yeah|yea|yes|yep|yup|no|nah|nope|look|listen|guys|hey|hi|hello|everyone|everybody|all|folks|people|team|town|honestly|tbh|ngl|fwiw|imo|imho|actually|anyway|anyways|btw|alright|right|now|oh|um|uh|hmm|wait|sorry|please|fr|fyi|again|still|also|and|but|then|plus|because|since|however|though|update|reminder|correction|edit|psa|fine|welp|ugh|man|bro|dude|yo|just|basically|obviously|clearly|frankly|seriously|hear me out|trust me|believe me|for real|to be honest|to be clear|to be fair|for the record|for what it is worth|just so you know|just so everyone knows|heads up|in my opinion|personally|i swear|i promise|i swear to god|honest to god|i am telling you|i tell you|truth is|the truth is|not going to lie|confession|confession time|time to claim|like i said|as i said|i repeat|i will say it|listen up|by the way|full claim|hard claim|claim|cards on the table|coming clean|time to come clean|let us be clear|the thing is|my claim|good morning|morning)(?: |$))+/;
const ENDINGS =
  /(?:(?:^| )(?:for sure|i swear|i promise|i swear to god|imo|imho|tbh|ngl|guys|everyone|everybody|all|folks|people|town|fr|ok|okay|btw|by the way|trust me|believe me|no doubt|definitely|100|too|as well|today|now|right now|again|just saying|just so you know|though|period|full stop|final|for real|to be honest|honestly|in my opinion|this time|this round|at all|obviously|clearly|man|bro|dude|lads|anyway|and that is final|sorry|my bad|end of story|here|thanks|thank you|tomorrow|tonight|later|this evening|y all|chat|mate|buddy|friends|gang))+$/;
/** A clause without its marks, then without what opens and ends it. */
const trimmed = (clause: string) => {
  const bare = clause
    .replace(/[,;:()\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const opened = bare.replace(OPENERS, '').trim();
  const ended = opened.replace(ENDINGS, '').trim();
  // Somebody spoken to, before or after: "Bo, I am the Doctor."
  const called = ended
    .replace(/^@\S+ (?=i |my )/, '')
    .replace(/ @\S+$/, '')
    .replace(ENDINGS, '')
    .trim();
  return [bare, opened, ended, called];
};

const NIGHT =
  /(?:^| )(?:(?:on|for|from|during) )?(?:the )?(?:night (\d{1,2}|one|two|three|four|five)|(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th) night|(last) night)(?= |$)/g;
/** A clause without the night it names, or null when it names two. */
function withoutNight(clause: string) {
  let night: number | 'last' | undefined;
  let several = false;
  const rest = clause.replace(NIGHT, (_, word, order, last) => {
    const found = last
      ? ('last' as const)
      : Number(NUMBERS[word ?? order] ?? word ?? order);
    if (night !== undefined && night !== found) several = true;
    night = found;
    return ' ';
  });
  return several ? null : { clause: rest.replace(/\s+/g, ' ').trim(), night };
}

const playersIn = (s: Statement): string[] =>
  s.kind === 'result'
    ? s.targets
    : s.kind === 'hearsay'
      ? [s.by]
      : 'about' in s && s.about
        ? [s.about]
        : [];

/** The first rule that covers a whole clause, with its certainty. */
function match(
  clause: string,
  rules: typeof RULES,
  facts: GrammarFacts,
  cost: ReadonlyMap<string, number>,
): Parsed[] | null {
  if (clause.split(' ').length > MOST_CLAUSE_WORDS) return null;
  const dated = withoutNight(clause);
  for (const { pattern, read } of rules) {
    const plainMatch = clause.match(pattern);
    let found = plainMatch && read(plainMatch, facts);
    if (!found && dated && dated.night !== undefined) {
      // Only a result says which night it is of.
      const m = dated.clause.match(pattern);
      const result = m && read(m, facts);
      if (result?.statements[0].kind === 'result') found = result;
    }
    if (!found) continue;
    if (!dated && found.statements[0].kind === 'result') return null;
    return found.statements.map((s) => {
      const statement: Statement =
        s.kind === 'result' && dated?.night !== undefined
          ? { ...s, night: dated.night }
          : s;
      const tokens = [
        ...playersIn(s).map((id) => '@' + id),
        ...('role' in s && s.role ? ['#' + s.role] : []),
        ...('of' in s ? ['#' + s.of] : []),
      ];
      const off = Math.min(0, ...tokens.map((t) => cost.get(t) ?? 0));
      return {
        statement,
        strength: found.hedged ? 'hedged' : 'plain',
        confidence: Math.round((found.confidence + off) * 100) / 100,
      };
    });
  }
  return null;
}

const JOINTS =
  /( , | ; | : | - | – | — | \( | \) | and | but | so | because | since | then | plus | also | however )/;

/** Every statement of one sentence. */
function readSentence(
  encoded: string,
  facts: GrammarFacts,
  cost: ReadonlyMap<string, number>,
  note: (why: Abstention) => void,
): Parsed[] {
  const whole = encoded.trim();
  if (!whole) return [];
  const [bare, opened, ended] = trimmed(whole);
  if (ASKING.test(opened)) return (note('question'), []);
  if (UNREAL.test(whole)) return (note('hypothetical'), []);
  // "I take back what I said" with the words themselves behind it.
  const taken = match(
    ended.replace(/(?: quoted)+$/, ''),
    RETRACTIONS,
    facts,
    cost,
  );
  if (taken) return taken;
  if (DENIED.test(whole)) return (note('reported'), []);
  // A line copied from the chat: "Ann: I am the Doctor".
  if (/^@\S+ : /.test(whole)) return (note('quotation'), []);
  for (const clause of [bare, opened, ended]) {
    // What follows "but" is the speaker's own again.
    const [first, ...rest] = clause.split(/ (?:but|however) /);
    const heard = match(first, HEARSAY, facts, cost);
    if (!heard) continue;
    note('reported');
    return [
      ...heard,
      ...rest.flatMap((part) => readClauses(part, facts, cost, note)),
    ];
  }
  if (/\bquoted\b/.test(whole)) return (note('quotation'), []);
  if (RUMOR.test(whole)) return (note('reported'), []);
  return readClauses(whole, facts, cost, note);
}

/** The clauses of a sentence, the longest that reads as one thing first. */
function readClauses(
  sentence: string,
  facts: GrammarFacts,
  cost: ReadonlyMap<string, number>,
  note: (why: Abstention) => void,
): Parsed[] {
  const parts = ` ${sentence} `
    .replace(
      / (everyone|everybody|nobody|anyone|all|no one|nothing) but /g,
      ' $1 except ',
    )
    .split(JOINTS);
  // "Maybe Bo is Evil and Cy is not": the doubt covers both.
  const doubted = parts.map(
    (part, i) =>
      UNSURE.test(part) ||
      (parts[i - 1] === ' and ' && UNSURE.test(parts[i - 2])),
  );
  let read = -1;
  /** Whether what stands beside a clause makes it somebody else's. */
  const theirs = (from: number, to: number) => {
    const [listed, , , before] = trimmed(parts[from - 2] ?? '');
    const [after] = trimmed(parts[to + 2] ?? '');
    return (
      // "I was wrong, Bo is not Evil" hands nothing over.
      (!before.startsWith('i ') && HANDS_OVER.test(before)) ||
      TAKES_AWAY.test(after) ||
      // The rest of a list: "one of Bo and Cy is Evil".
      (trimmed(parts[from])[0].startsWith('@') &&
        from - 2 > read &&
        /(?:^| )(?:@\S+|~)$/.test(listed))
    );
  };
  // Two possibilities are no statement, unless one rule reads both.
  const either = / or /.test(sentence);
  const found: Parsed[] = [];
  for (let from = 0; from < parts.length; from += 2) {
    let to = Math.min(parts.length - 1, from + 2 * MOST_JOINED);
    for (; to >= from; to -= 2) {
      if (doubted.slice(from, to + 1).some(Boolean) || theirs(from, to))
        continue;
      const clause = parts
        .slice(from, to + 1)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (!clause || (either && !/ or /.test(clause))) continue;
      const says = trimmed(clause)
        .map((c) => c && match(c, RULES, facts, cost))
        .find(Boolean);
      if (says) {
        found.push(...says);
        read = to;
        break;
      }
    }
    if (to >= from) from = to;
  }
  if (!found.length) note('unclear');
  return found;
}

/** Statements that cannot both be meant cancel each other. */
function consistent(all: Parsed[]): Parsed[] {
  const roles = new Set<string>();
  const sides = new Map<string, Set<string>>();
  for (const { statement: s } of all) {
    if (s.kind === 'self-claim') roles.add(s.role);
    if (s.kind === 'accusation' || s.kind === 'defense')
      sides.set(s.about, (sides.get(s.about) ?? new Set()).add(s.kind));
  }
  const seen = new Set<string>();
  return all.filter(({ statement: s }) => {
    if (s.kind === 'self-claim' && roles.size > 1) return false;
    if (
      (s.kind === 'accusation' || s.kind === 'defense') &&
      sides.get(s.about)!.size > 1
    )
      return false;
    const key = JSON.stringify(s);
    return !seen.has(key) && !!seen.add(key);
  });
}

/** Reads one finished message. The same text always reads the same. */
export function readMessage(text: string, context: ReadContext): Reading {
  const abstained = new Set<Abstention>();
  const note = (why: Abstention) => void abstained.add(why);
  const answer = (statements: Parsed[] = []): Reading => ({
    parser: PARSER_VERSION,
    statements,
    abstained: [...abstained],
  });
  const cleaned = plain(text);
  const lower = cleaned.toLowerCase();
  const letters = cleaned.match(/\p{L}/gu) ?? [];
  if (cleaned.split(' ').length > MOST_WORDS) return (note('long'), answer());
  const foreign = new Set(
    lower.split(/[^\p{L}']+/u).filter((w) => FOREIGN.has(w)),
  );
  if (
    foreign.size > 1 ||
    letters.filter((l) => !/\p{Script=Latin}/u.test(l)).length * 5 >
      letters.length
  )
    return (note('language'), answer());
  if (COMMAND.test(lower)) return (note('command'), answer());
  if (JOKING_FACES.test(text) || JOKE.test(lower.replace(EARNEST, ' ')))
    return (note('joke'), answer());
  if (PRETEND.test(lower)) return (note('hypothetical'), answer());

  // Quoted words are somebody's words, not the speaker's. A line break ends
  // a sentence as a period does.
  const quoted = plain(text.replace(/\s*\n\s*/g, '. '))
    .replace(EMOTICONS, ' ')
    .replace(MARKS, '$1')
    .replace(/"[^"]*"/g, ' quoted ')
    .replace(/(^|[\s(,:])'[^']+'(?=$|[\s.,!?)])/g, '$1 quoted ');
  if (quoted.includes('"')) return (note('quotation'), answer());

  const evil = new Set(
    context.roles
      .filter((r) => r.team === 'minion' || r.team === 'demon')
      .map((r) => r.id),
  );
  const facts: GrammarFacts = {
    speaker: context.speaker,
    evil: (role) => evil.has(role),
  };
  const lex = lexicon(context);
  const statements: Parsed[] = [];
  let open = '';
  const sentences = [...quoted.matchAll(/([^.!?…]+)([.!?…]*)/g)];
  for (const [i, [, body, end]] of sentences.entries()) {
    if (end.includes('?')) {
      note('question');
      open = '';
      continue;
    }
    // "I checked Bo and Cy. No." is one thing in two sentences.
    const said: string = open ? `${open}, ${body}` : body;
    open = '';
    const next = sentences[i + 1];
    if (next && !next[2].includes('?') && ANSWERS.test(plain(next[1]))) {
      open = said;
      continue;
    }
    // "Bo is Evil. Not." and "Ann is Evil. Or Anna."
    if (/^\s*(?:not\s*$|or\b)/i.test(said)) {
      statements.length = 0;
      note('unclear');
      continue;
    }
    const words = settle(wordsOf(said, lex));
    const { text: encoded, cost } = encode(words, lex);
    statements.push(...readSentence(` ${encoded} `, facts, cost, note));
  }
  return answer(consistent(statements));
}

/** A sentence that is only an ability's answer. */
const ANSWERS =
  /^(?:(?:i )?got |(?:it|they|both|that)(?: both)? (?:was |were |said |came back |came up )|result |answer |came back )?(?:a |an )?(?:big |clear |hard |solid )?(?:yes|no)$/i;

/** Fixed phrases that say something else than their words do. */
const settle = (words: string[]) =>
  ` ${words.join(' ')} `
    .replace(/ i would (say|bet|guess|think) /g, ' i $1 ')
    .replace(/ i would (?:like|love) to /g, ' i want to ')
    .replace(/ ill (?=vote|be|say|take|go)/g, ' i will ')
    .trim()
    .split(' ');
