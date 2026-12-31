// Reads one message said to everyone and answers which explicit statements it
// makes, by fixed rules: no model, no network, no memory of other messages.
// Whatever is not plainly one of the known statements is left alone, so a
// question, a quotation, a hypothesis, a joke, a name two players share or a
// text aimed at the software yields nothing. It knows the names at the table
// and the script's public roles, never who holds a role.
import { ASIDE } from './grammar.ts';
import { wordsOf } from './spelling.ts';
import { Reader } from './reader.ts';
import { takenBackFrom } from './refer.ts';
import {
  PARSER_VERSION,
  type Abstention,
  type Parsed,
  type ReadContext,
  type Reading,
} from './types.ts';
import { encode, lexicon, plain, type Encoded } from './words.ts';

const MOST_WORDS = 160;

/** Text for the software rather than for the players. */
const COMMAND =
  /[{}[\]|\\]|<[a-z/]|::|\/\/|(?:^|\s)\/(?!s\b)[a-z]+|\b(?:system|assistant|prompts?|instructions?|override|parser|algorithm|chatbot|bot|ai|llm|storyteller|narrator|moderator|admin|json|sql|database|drop table|delete from|previous messages?)\b/;
/** Said in fun, or the opposite of what it says. */
const JOKE = new RegExp(
  `\\b(?:${[
    'jk|j\\/k|kidding|joking|joke|sarcas\\w*|lol|lmao|rofl|haha\\w*|hehe\\w*|muaha\\w*|xd|psych',
    'said no (?:one|\\w+ ever)|as if|my (?:foot|ass|butt)|sure jan|yeah right|knock,? knock',
    '(?:yeah|oh|yes|ok|okay) sure|totally (?:believable|not)|wink',
    'in (?:his|her|their|my|your) dreams|(?:judge|the judge),? (?:the )?jury',
    // Sayings, whatever stands in them.
    "trust me,? (?:i am|i'm|im) a doctor|doctor who[.!?]*$|roses are red|bond,? james bond",
    // Said beside something nobody believes.
    'pigs? (?:can |will )?fly|i can fly|water is (?:dry|wet)|the moon is (?:made|cheese)',
    "(?:i am|i'm|im|like im|like i'm) (?:the |a )?(?:king|queen|pope|santa|president|tooth fairy|batman|unicorn|horse|astronaut|martian|law)",
  ].join(
    '|',
  )})\\b|(?:^|\\s)\\/(?:s|j)\\b|(?:^|\\s);'?-?[)dp](?=\\s|$)|^(?:(?:yeah|yes|right|sure|ok|okay|oh),? )+and (?:i am|i'm|im) `,
);
const EMOTICONS =
  /(?:^|\s)(?:[:;=8]'?-?[()dDpPoOsS3/]+|<3+|>:\(|\^\^)(?=\s|$)/g;
/** A picture between two words, which parts them as a mark would. */
const PICTURES =
  /(?:\p{Extended_Pictographic}[\p{Emoji_Modifier}\p{Cf}\p{M}]*)+/gu;
/** One mark after another, of which the first counts. */
const MARKS = /([,;:()\-–—])(?:\s*[,;:()\-–—])+/g;
const JOKING_FACES = /[😂🤣😜😝🤪🙃😏😉🤡🙄]/u;
const EARNEST =
  /\b(?:(?:not|no) (?:even )?(?:joking|jokign|kidding|joke)|(?:i am|im|i'm) not (?:joking|kidding)|all jokes aside|jokes aside)\b/g;
/** Words of other languages that no English sentence holds two of. */
const FOREIGN = new Set(
  'el los las que creo soy eres es yo tu muy pero ich bin ist nicht der und wir du je suis est le les pas une nous vous para por eu sou nao ele ela sono io il non che jestem nie'.split(
    ' ',
  ),
);
/** The whole message goes on about something that is not so. */
const PRETEND =
  /\b(?:(?:let us|let's|lets) (?:say|pretend|assume|imagine)|imagine|suppose|supposing|assume|picture this|consider(?: this)?:|pretend|hypothetically|hypothetical|what if|in theory|for example|for instance|(?:half|some|none|part) of (?:this|these|what i)|theoretically|possibilit(?:y|ies)|(?:worst|best) case|(?:first|another|other|one) option)\b|(?:^|[.!?] )say (?:\p{L}+ (?:is|was|are)|im|i'm|i am)\b/u;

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
  // A line that starts with ">" is copied from somebody.
  const quoted = plain(
    text
      .replace(/^\s*>.*$/gm, '')
      .replace(PICTURES, ' ¦ ')
      .replace(/:\s*\n\s*/g, ': ')
      .replace(/\s*\n\s*/g, '. '),
  )
    .replace(EMOTICONS, ' ')
    // "Bo is evil. Dana*": the star puts a word right.
    .replace(
      /(^|[\s.!?])(?:\*([\p{L}\p{N}]+)|([\p{L}\p{N}]+)\*)(?=$|[\s.!?])/gu,
      '$1. correction $2$3',
    )
    .replace(MARKS, '$1')
    .replace(/"[^"]*"/g, ' quoted ')
    .replace(/(^|[\s(,:])'[^']+'(?=$|[\s.,!?)])/g, '$1 quoted ');
  if (quoted.includes('"')) return (note('quotation'), answer());

  const lex = lexicon(context);
  /** Each sentence in tokens, or in words where it asks. */
  const sentences: (Encoded | string)[] = [];
  /** What it asks, for the answer that follows: "How is Bo? Bo is good." */
  const asked: string[] = [];
  const pieces = [...quoted.matchAll(/([^.!?…]+)([.!?…]*)/g)];
  let open = '';
  for (const [i, [, body, end]] of pieces.entries()) {
    if (end.includes('?')) {
      const question = wordsOf(body, lex).join(' ');
      sentences.push(question);
      asked.push(question);
      open = '';
      continue;
    }
    // "I checked Bo and Cy. No." and "Night 2. Bo and Cy, no." are one thing
    // in two sentences.
    const said: string = open ? `${open}, ${body}` : body;
    const next = pieces[i + 1];
    open =
      next &&
      !next[2].includes('?') &&
      (ANSWERS.test(plain(next[1])) || ONLY_NIGHT.test(plain(said)))
        ? said
        : '';
    if (!open) sentences.push(encode(settle(wordsOf(said, lex)), lex));
  }
  const evil = new Set(
    context.roles
      .filter((r) => r.team === 'minion' || r.team === 'demon')
      .map((r) => r.id),
  );
  const message = sentences
    .map((s) => (typeof s === 'string' ? '' : s.text))
    .join(' . ')
    .replaceAll(' ¦', '');
  const reader = new Reader(
    message,
    asked.join(' . '),
    { speaker: context.speaker, evil: (role) => evil.has(role) },
    note,
  );
  for (const s of sentences) {
    if (typeof s === 'string') reader.question(s);
    // "Bo is Evil. Not." and "Ann is Evil. Or Anna."
    else if (/^(?:not$|or )/.test(s.text)) {
      reader.said = [];
      note('unclear');
    } else reader.sentence(` ${s.text} `, s.cost);
  }
  return answer(
    consistent(
      reader.said
        .map((p) => bearsOut(p, message, reader.said))
        .flatMap((p) => aboutWhom(p, message, reader.said, context.speaker)),
    ),
  );
}

/** Said before or after a role that is given by itself, as a claim. */
const CLAIMING =
  /(?:^| )(?:claim|claiming|my (?:role|card)|i (?:will|can) (?:go|start|be) first|i am not hiding it|my turn|here goes|cards on the table)(?= |$)/;
/**
 * Words that only the rest of the message makes a statement: "I'm good"
 * beside a claim or an accusation is no way to decline, and "Detective." is a
 * claim beside words that announce one or beside what the role showed.
 */
const bearsOut = (
  p: Parsed,
  message: string,
  said: readonly Parsed[],
): Parsed => {
  if (p.confidence !== ASIDE) return p;
  const beside = said.filter((o) => o !== p).map((o) => o.statement.kind);
  const borne =
    p.statement.kind === 'self-claim'
      ? new RegExp(`(?:^|[.:]) ?#${p.statement.role}(?: \\.|$)`).test(
          message,
        ) &&
        (CLAIMING.test(message) || beside.includes('result'))
      : beside.includes('self-claim') || beside.includes('accusation');
  return borne ? { ...p, confidence: 0.9 } : p;
};
/**
 * A take-back that names nobody, with whom the rest of the message names. It
 * is left out where another one says whom it is about, and where the message
 * holds a name nobody can tell: it may be about them alone.
 */
function aboutWhom(
  p: Parsed,
  message: string,
  said: readonly Parsed[],
  speaker: string,
): Parsed[] {
  if (p.statement.kind !== 'retraction' || p.statement.about) return [p];
  const told = said.some(
    ({ statement: s }) => s.kind === 'retraction' && s.about,
  );
  if (told || message.includes('~')) return [];
  const about = takenBackFrom(message, said, speaker);
  return [about ? { ...p, statement: { kind: 'retraction', about } } : p];
}

/** A sentence that is only an ability's answer. */
const ANSWERS =
  /^(?:(?:and|so) )?(?:(?:i )?got |(?:the )?(?:answer|result)(?: (?:is|was))? |(?:it|they|both|that|this|that one)(?: both)?(?:'s)? (?:(?:is|was|were|said|came back|came up|came out) )?|it is |its |came back )?(?:still )?(?:a |an )?(?:big |clear |hard |solid )?(?:yes|no)$/i;

/** A sentence that only names a night, for the one behind it. */
const ONLY_NIGHT =
  /^(?:on )?(?:the )?(?:n(?:ight)? ?(?:\d{1,2}|one|two|three|four|five)|(?:first|second|third|fourth|fifth|last) night)$/i;

/** Fixed phrases that say something else than their words do. */
const settle = (words: string[]) =>
  ` ${words.join(' ')} `
    .replace(/ i would (say|bet|guess|think) /g, ' i $1 ')
    .replace(/ i would (?:like|love) to /g, ' i want to ')
    .replace(/ ill (?=vote|be|say|take|go)/g, ' i will ')
    // "No way, Bo is evil!" is surprise, and without the comma a defense.
    .replace(/ (no way|no chance) (?=[,;:()\-–—])/g, ' oh $1 ')
    .trim()
    .split(' ');
