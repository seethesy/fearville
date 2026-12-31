// One message being read, sentence by sentence and clause by clause: which
// rule covers which words, and whether what stands beside a statement leaves
// it the speaker's own (around.ts).
import {
  corrects,
  handsOver,
  informed,
  others,
  praise,
  risky,
  takesBack,
  throwsBack,
  trails,
  undoes,
} from './around.ts';
import { HEARSAY, RULES } from './grammar.ts';
import type { GrammarFacts, Rule } from './phrases.ts';
import { rephrase, trimmed } from './phrasing.ts';
import {
  aboutThem,
  filled,
  named,
  playersIn,
  spokenTo,
  subjectOf,
  toThem,
  wordFor,
  type Said as Word,
} from './refer.ts';
import { RETRACTIONS } from './retractions.ts';
import type { Abstention, Parsed, Statement } from './types.ts';

/** Words of one statement, so that no message takes long to read. */
const MOST_CLAUSE_WORDS = 34;
/** Clauses one statement can run over. */
const MOST_JOINED = 6;

/** One sentence of it goes on about what is not so, or about another game. */
const UNREAL =
  /\b(?:if|whether|unless|assuming|provided|as long as|depending on|used to|(?:last|next|previous|other|another|wrong) (?:game|round|time|match|chat|window)|(?:every|most of the|half the) (?:game|round|time)|(?:in|with) (?:a|\d+) (?:%|percent)|\d\d? (?:%|percent))\b|\d%/;
/** One clause of it does, and what "and" ties to that clause. */
const UNSURE =
  /\b(?:would|could|might|may|maybe|perhaps|possibly|perchance|wish|hope|hoping|hopefully|praying)\b/;
/** A claim talked about, not made. */
const DENIED =
  /\b(?:never|not|nobody|no one|did not|do not|stop|why) (?:actually )?(?:said?|saying|claim|claimed|claiming|telling|told)\b/;
/** Going around, with nobody named who says it. */
const RUMOR =
  /\b(?:apparently|allegedly|supposedly|rumou?rs?|(?:some|people|they|everyone|everybody|someone|somebody|others|most|many) (?:say|says|said|think|thinks|thought|claim|claims|believe|believes|agree|agrees)|word is|word on the street|i (?:keep )?(?:heard|hearing|read|reading)|hearsay)\b/;
/** Words after a statement that turn it into a question or its opposite. */
const TAGS =
  /^(?:said .+|not|(?:right|huh|yeah|yes|no|eh|correct)(?: @\S+)?|innit|or|or not|or something|or worse|as if|who knows|idk|dunno|i guess not|says who|who says|(?:is|are|does|do|did) (?:he|she|they|it|you|we)(?: not)?|(?:how|why)(?: .+)?)$/;
/** A second role after a claim of one: which of them is meant is unsaid. */
const ANOTHER_ROLE = /^(?:(?:and|or|the|a|an) )*#\S+$/;
const ASKING =
  /^so (?:now )?.* (?:then|now)$|^(?:who|whos|what (?:if|is|are|do|did|about|makes|was)|why|how|when|where|which|does?|did|is|are|am i|can(?! confirm| not)|has|have (?:you|we|they)|anyone|anybody|does anyone)\b/;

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
const NIGHT =
  /(?:^| )(?:(?:on|for|from|during) )?(?:(?:the|my) )?(?:night (\d{1,2}|one|two|three|four|five)|(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th) night|(last) night)(?= |$)/g;
/** A clause without the night it names, or null when it names two. */
function withoutNight(clause: string) {
  let night: number | 'last' | undefined;
  let several = false;
  /** "My first night check": what is left of it when "my" is not the night's. */
  let mine = false;
  const dated = (keep: string) =>
    clause.replace(NIGHT, (all, word, order, last) => {
      const found = last
        ? ('last' as const)
        : Number(NUMBERS[word ?? order] ?? word ?? order);
      if (night !== undefined && night !== found) several = true;
      night = found;
      if (!/ my | ?^my /.test(` ${all}`)) return ' ';
      mine = true;
      return keep;
    });
  const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
  const rests = [tidy(dated(' '))];
  if (mine) rests.push(tidy(dated(' my ')));
  return several ? null : { rests, night };
}

/** What a clause says, and whether the rule needs the speaker as its subject. */
type Said = { parsed: Parsed[]; bare: boolean };
/** A clause that was read, and where it begins and ends. */
type Read = Said & {
  from: number;
  to: number;
  text: string;
  /** It leaves a name or a word to the clause read before it. */
  leans?: boolean;
};

/** The first rule that covers a whole clause, with its certainty. */
function match(
  clause: string,
  rules: readonly Rule[],
  facts: GrammarFacts,
  cost: ReadonlyMap<string, number>,
): Said | null {
  if (clause.split(' ').length > MOST_CLAUSE_WORDS) return null;
  const dated = withoutNight(clause);
  for (const { pattern, read, bare = false } of rules) {
    const plainMatch = clause.match(pattern);
    let found = plainMatch && read(plainMatch, facts);
    if (!found && dated && dated.night !== undefined) {
      // Only a result says which night it is of.
      for (const rest of dated.rests) {
        const m = rest.match(pattern);
        const result = m && read(m, facts);
        if (result?.statements[0].kind === 'result') found ??= result;
      }
    }
    if (!found) continue;
    if (!dated && found.statements[0].kind === 'result') return null;
    const { statements, hedged, confidence } = found;
    const parsed = statements.map((s): Parsed => {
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
        strength: hedged ? 'hedged' : 'plain',
        confidence: Math.round((confidence + off) * 100) / 100,
      };
    });
    return { parsed, bare };
  }
  return null;
}

/** Puts right what came before it, and is only a way to begin elsewhere. */
const NO_WAIT = /^ ?(?:oh |ok |sorry )?(?:no|wait) (?:no|wait) ?$/;
/** "Bo votes yes on Dana", said by Bo of themselves. */
const ownName = (sentence: string, speaker: string) =>
  sentence.startsWith(` i , @${speaker} , am `)
    ? sentence.replace(/^ i , @\S+ , /, ' i ')
    : sentence.startsWith(` @${speaker} `)
      ? sentence
          .replace(/^ @\S+ votes /, ' i vote ')
          .replace(
            /^ @\S+ takes back what (?:he|she|they) said /,
            ' i take back what i said ',
          )
      : sentence;
const JOINTS =
  /( , | ; | : | - | – | — | \( | \) | and | but | so | because | since | then | plus | also | however | as (?=(?:he|she|they) ))/;

/**
 * One message being read: what it has said so far, and what the sentences
 * before this one mean for it.
 */
export class Reader {
  said: Parsed[] = [];
  /** An earlier clause was about somebody else and could not be read. */
  private others = false;
  /** The next sentence is somebody else's. */
  private handed = false;
  /** Whom and what the clause just read was about, for one that leans on it. */
  private subject: string | null = null;
  private word: Word | null = null;
  private readonly message: string;
  private readonly asked: string;
  /** The message names a night somewhere. */
  private readonly dated: boolean;
  private readonly facts: GrammarFacts;
  private readonly note: (why: Abstention) => void;
  /** `message` is all it states and `asked` all it asks, in tokens. */
  constructor(
    message: string,
    asked: string,
    facts: Omit<GrammarFacts, 'informed'>,
    note: (why: Abstention) => void,
  ) {
    this.message = message;
    this.asked = asked;
    this.facts = { ...facts, informed: informed(message) };
    this.dated = new RegExp(NIGHT.source).test(message);
    this.note = note;
  }

  /** Something the message says. Taking it back takes back what it said. */
  private say(all: readonly Parsed[]) {
    for (const p of all) {
      const { statement: s } = p;
      if (s.kind === 'retraction') this.drop(s.about);
      this.said.push(p);
    }
  }
  /** Leaves out what it said, all but what it took back, or all of a player. */
  private drop(about?: string) {
    this.said = this.said.filter(
      ({ statement: s }) =>
        s.kind === 'hearsay' ||
        s.kind === 'retraction' ||
        (about !== undefined && !playersIn(s).includes(about)),
    );
  }
  /** Leaves out all the message said for itself until now. */
  private unsay() {
    this.said = this.said.filter((p) => p.statement.kind === 'hearsay');
  }

  /** A question says nothing, and can undo what stands before it: "Is he?" */
  question(asked: string) {
    this.note('question');
    if (throwsBack(asked)) this.unsay();
  }

  /** Every statement of one sentence. */
  sentence(encoded: string, cost: ReadonlyMap<string, number>) {
    const { note, facts } = this;
    const { subject, word } = this;
    this.subject = this.word = null;
    // "Bo is evil, and if Dana…": what comes before the "if" stands.
    const [marked] = rephrase(ownName(encoded, facts.speaker)).split(
      / [,;] (?:and|but|so) if /,
    );
    const whole = marked.replace(/ ¦(?= |$)/g, '').trim();
    if (!whole) return;
    const theirs = this.handed;
    this.handed = handsOver(whole);
    if (theirs) return note('quotation');
    // "Bo is evil. Sorry, I meant Dana."
    if (corrects(whole) && !this.sorryTo(whole)) this.unsay();
    const [bare, opened, ended] = trimmed(whole);
    // "Bo is evil. If only." says nothing itself and undoes what was said.
    const leave = (why: Abstention) => {
      if (takesBack(whole) || trails(whole)) this.unsay();
      note(why);
    };
    if (ASKING.test(opened) || ASKING.test(whole)) return leave('question');
    if (UNREAL.test(whole)) return leave('hypothetical');
    const taken = this.takeBack(ended, cost);
    if (taken) return this.say(taken.parsed);
    if (DENIED.test(whole)) return leave('reported');
    // A line copied from the chat: "Ann: I am the Doctor".
    if (/^@\S+ : /.test(whole)) return note('quotation');
    if (this.reports(whole, [bare, opened, ended], cost))
      return note('reported');
    if (/\bquoted\b/.test(whole)) return note('quotation');
    if (RUMOR.test(whole)) return leave('reported');
    const before = this.said.length;
    this.subject = subject;
    this.word = word;
    this.clauses(marked.replaceAll(' ¦ ', ' , '), cost);
    if (
      this.said.length === before &&
      bare &&
      (takesBack(whole) || trails(whole))
    )
      this.unsay();
  }

  /** "Yes on Bo. Sorry, Bo": the name said before puts nothing right. */
  private sorryTo(whole: string): boolean {
    const [, seat] =
      whole.match(/^(?:\S+ )?(?:sorry|my bad) ?,? @(\S+)$/) ?? [];
    return this.said.some((p) => playersIn(p.statement).includes(seat));
  }

  /** "I take back what I said", with the words themselves behind it. */
  private takeBack(ended: string, cost: ReadonlyMap<string, number>) {
    const said = ended.replace(/(?: quoted)+$/, '');
    const them = aboutThem(said, this.message, this.facts.speaker);
    return (
      match(said, RETRACTIONS, this.facts, cost) ??
      (them && match(them, RETRACTIONS, this.facts, cost))
    );
  }

  /** Reads what a sentence passes on from others. Returns whether it does. */
  private reports(
    whole: string,
    forms: readonly string[],
    cost: ReadonlyMap<string, number>,
  ): boolean {
    const { facts } = this;
    // "Bo claims Judge, Dana claims Teacher": each is a report of its own.
    const each = whole.split(/ (?:,|;|and|but|while)(?: (?:,|and|but))? (?=@)/);
    const several = each.map((part) =>
      match(trimmed(part)[2], HEARSAY, facts, cost),
    );
    if (each.length > 1 && several.every((h) => h !== null)) {
      this.say(several.flatMap((h) => h.parsed));
      return true;
    }
    for (const clause of forms) {
      // What follows "but" is the speaker's own again.
      const [first, ...rest] = clause.split(/ (?:but|however) /);
      const heard = match(first, HEARSAY, facts, cost);
      if (!heard) continue;
      // "Bo thinks he's so good" reports nothing of the game.
      if (praise(first, '')) return true;
      this.say(heard.parsed);
      for (const part of rest) this.clauses(part, cost);
      return true;
    }
    return false;
  }

  /** The clauses of a sentence, the longest that reads as one thing first. */
  private clauses(sentence: string, cost: ReadonlyMap<string, number>) {
    const parts = ` ${sentence.trim()} `
      .replace(
        / (everyone|everybody|nobody|anyone|all|no one|nothing|everything|it|that) but /g,
        ' $1 except ',
      )
      .replace(/ , (?=(?:but|however) )/g, ' ')
      .split(JOINTS);
    // "Maybe Bo is Evil and Cy is not": the doubt covers both.
    const doubted = parts.map(
      (part, i) =>
        UNSURE.test(part) ||
        (parts[i - 1] === ' and ' && UNSURE.test(parts[i - 2])),
    );
    // Two possibilities are no statement, unless one rule reads both.
    const either = parts.some(
      (part) =>
        /^ ?or /.test(part) ||
        (/ or /.test(part) &&
          /@|~|#|\b(?:evil|good|goodside|horror|haunt|yes|no)\b/.test(part) &&
          !this.clause(part.trim(), cost)),
    );
    const you = spokenTo(sentence, this.facts.speaker);
    const read: Read[] = [];
    const unread: number[] = [];
    for (let from = 0; from < parts.length; from += 2) {
      // "Bo is evil, no wait, Dana is."
      if (from && NO_WAIT.test(parts[from])) {
        read.length = 0;
        this.drop();
        continue;
      }
      let to = Math.min(parts.length - 1, from + 2 * MOST_JOINED);
      let found: Omit<Read, 'from' | 'to'> | undefined;
      for (; to >= from; to -= 2) {
        if (doubted.slice(from, to + 1).some(Boolean)) continue;
        const clause = parts
          .slice(from, to + 1)
          .join('')
          .replace(/\s+/g, ' ')
          .trim();
        if (!clause || (either && !/ or /.test(clause))) continue;
        // Signed with a name: "Bo is evil - Dana".
        if (/ [-–—(] (?:@\S+|~)(?: \))?$/.test(clause)) continue;
        const says = this.clause(clause, cost);
        if (says) found = { ...says, text: clause };
        else if (from === to) found = this.leaning(clause, you, cost);
        if (found) break;
      }
      if (found) {
        read.push({ ...found, from, to });
        from = to;
        this.subject = subjectOf(found.parsed, this.facts.speaker);
        this.word = wordFor(' ' + found.text);
      } else if (trimmed(parts[from])[0]) {
        // "Bo is evil, I mean Dana", "Bo is evil, no wait, Dana is".
        if (undoes(parts[from])) {
          read.length = 0;
          this.drop();
        }
        unread.push(from);
        this.subject = this.word = null;
      }
    }
    this.settle(read, parts, unread);
  }

  /** Keeps the clauses that are the speaker's own for all beside them. */
  private settle(
    read: readonly Read[],
    parts: readonly string[],
    unread: readonly number[],
  ) {
    let firm = true;
    const alone = read.filter((r) => {
      // One that leans on another falls with it.
      firm = (firm || !r.leans) && this.stands(r, parts, unread);
      return firm;
    });
    this.others ||= unread.some((i) => others(parts[i]));
    const text = parts.join('');
    this.say(
      alone
        .flatMap((r) => r.parsed)
        .filter(
          ({ statement: s }) =>
            s.kind !== 'result' ||
            // A night named in another sentence may be this one's or not.
            (answersEach(text) && (s.night || !this.dated)),
        ),
    );
    if (!alone.length) this.note('unclear');
    if (!firm) this.subject = this.word = null;
  }

  private clause(
    clause: string,
    cost: ReadonlyMap<string, number>,
  ): Said | undefined {
    const forms = trimmed(clause);
    for (const form of forms) {
      const says = form && match(form, RULES, this.facts, cost);
      if (!says) continue;
      // "Bo is really good" says how well Bo plays.
      const side = says.parsed[0].statement.kind === 'defense';
      return side && praise(clause, `${this.message} . ${this.asked}`)
        ? undefined
        : says;
    }
    return undefined;
  }

  /** A clause that leaves its player or its word to the one before it. */
  private leaning(
    clause: string,
    you: string | null,
    cost: ReadonlyMap<string, number>,
  ): Omit<Read, 'from' | 'to'> | undefined {
    const [whole] = trimmed(clause);
    const bare = you ? whole.replace(new RegExp(`^@${you} `), '') : whole;
    for (const text of [
      this.word && filled(bare, this.word),
      this.subject && named(bare, this.subject),
    ]) {
      const says = text && this.clause(text, cost);
      if (says) return { ...says, text, leans: true };
    }
    const text = you && toThem(bare, you);
    const says = text && this.clause(text, cost);
    return says ? { ...says, text } : undefined;
  }

  /** Whether a clause is the speaker's own, for all that stands beside it. */
  private stands(
    { from, to, bare, parsed }: Read,
    parts: readonly string[],
    unread: readonly number[],
  ): boolean {
    const [after] = trimmed(parts[to + 2] ?? '');
    if (TAGS.test(after)) return false;
    const { kind } = parsed[0].statement;
    if (kind === 'self-claim' && ANOTHER_ROLE.test(after)) return false;
    const [listed] = trimmed(parts[from - 2] ?? '');
    // "Bo is evil then Dana is good": what follows from what, not what is.
    if (
      /^(?:accusation|defense)$/.test(kind) &&
      (parts[from - 1] === ' then ' || parts[to + 1] === ' then ')
    )
      return false;
    // "The Bo thing and the Dana thing, I take that back."
    if (
      kind === 'retraction' &&
      unread.includes(from - 2) &&
      parts[from - 1] === ' and ' &&
      /@|~/.test(listed)
    )
      return false;
    // The rest of a list: "one of Bo and Cy is Evil".
    if (
      unread.includes(from - 2) &&
      parts[from].trim().startsWith('@') &&
      /(?:^| )(?:@\S+|~)$/.test(listed)
    )
      return false;
    // What stands before "but" says nothing of what follows it.
    const own = parts.findLastIndex(
      (part, i) => i < from && /^ (?:but|however) $/.test(part),
    );
    const beside = unread.filter((i) => i > own);
    if (
      bare &&
      (this.others || beside.some((i) => i < from && others(parts[i])))
    )
      return false;
    // "As Bo put it, Dana is evil": what a clause about another player leads
    // to may be theirs. The speaker's own role, check or vote is not.
    const about = parsed.flatMap((p) => playersIn(p.statement));
    if (
      /^(?:accusation|defense)$/.test(kind) &&
      (parts[from - 2]?.match(/(?:@\S+|~)/g) ?? []).some(
        (name) =>
          beside.includes(from - 2) && !about.includes(name.replace('@', '')),
      )
    )
      return false;
    return !beside.some((i) =>
      risky(parts[i], {
        before: parts[i - 1],
        after: parts[i + 1],
        leads: i < from,
      }),
    );
  }
}

/**
 * Whether a sentence that names several pairs gives an answer for each. "N1
 * Bo and Dana, N2 Finn and Greta, no" leaves open whose the "no" is.
 */
function answersEach(sentence: string): boolean {
  const names = new Set(sentence.match(/@\S+/g) ?? []);
  const answers = sentence.match(
    / (?:yes|no|positive|negative|one of|one of them|either)(?= )/g,
  );
  return names.size < 4 || (answers?.length ?? 0) * 2 >= names.size;
}
