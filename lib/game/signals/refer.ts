// Whom a sentence is about when it does not say the name again: "Bo is evil.
// I'm a yes on him", "Bo is evil, Dana isn't", "Bo, you're not evil". A
// pronoun is somebody only where one player was just spoken of and nobody
// else could be meant; otherwise it stays a word no rule accepts.
import type { Parsed, Statement } from './types.ts';

export const playersIn = (s: Statement): string[] =>
  s.kind === 'result'
    ? s.targets
    : s.kind === 'hearsay'
      ? [s.by]
      : 'about' in s && s.about
        ? [s.about]
        : [];

/** The one player a clause was read as being about, or null. */
export function subjectOf(
  said: readonly Parsed[],
  speaker: string,
): string | null {
  const about = new Set(said.flatMap((p) => playersIn(p.statement)));
  const [only] = about;
  return about.size === 1 &&
    only !== speaker &&
    said.every((p) =>
      /^(?:accusation|defense|vote-intent)$/.test(p.statement.kind),
    )
    ? only
    : null;
}

/** A clause with the pronoun for `seat` written as their name. */
export function named(clause: string, seat: string): string | null {
  if (/@|~/.test(clause)) return null;
  const said = clause
    .replace(
      /^((?:\S+ ){0,4}?)(?:he|she|they) (?:is|are)(?= )/,
      `$1@${seat} is`,
    )
    .replace(/ (on|for) (?:him|her|them)(?= |$)/, ` $1 @${seat}`);
  return said === clause ? null : said;
}

/** What was just said of somebody, for "Dana is", "Dana isn't", "Dana too". */
export type Said = 'evil' | 'the horror';
/** What a clause that was read says somebody is or is not, in those words. */
export const wordFor = (clause: string): Said | null =>
  / (?:horror)(?= |$)/.test(clause)
    ? 'the horror'
    : / (?:evil|haunt)(?= |$)/.test(clause)
      ? 'evil'
      : null;
/** "Dana isn't" with what it leaves out written in. */
export function filled(clause: string, last: Said): string | null {
  const m = clause.match(
    /^(?:(?:but|and|so|then|while|yet) )*@(\S+) (is|'s)( definitely| obviously| clearly)?( not)?(?: (?:though|either))?$/,
  );
  return m && `@${m[1]} is${m[4] ?? ''} ${last}`;
}

/** Words that let somebody go, so a take-back beside them is about them. */
const LET_GO =
  /@(\S+) (?:is|'s|you are) (?:off (?:the hook|my (?:list|radar|back))|in the clear|clean|fine|cleared|(?:probably |just )?(?:good|goodside|innocent|village|town))(?= |$)/;
/** "Sorry Bo", which a take-back in the same breath is for. */
const SORRY =
  /(?:^| )(?:sorry|apologies|my bad|my apologies)(?: ,)?(?: to)? @(\S+)(?= |$)/;

/** "The evil thing", said of the one player the message names. */
const THEIR_THING =
  / (?:the|that|my) (?:evil|horror|haunt|#\S+) (?:thing|claim|accusation|comment|statement|suspicion|line|verdict|reading|bit|part)(?= |$)/;

/**
 * Whom a take-back that names nobody is about: the player the message lets
 * go, says sorry to or was wrong about, if it names no other. Null when it does not say, and
 * the take-back stands for the last thing the speaker said.
 */
export function takenBackFrom(
  message: string,
  said: readonly Parsed[],
  speaker: string,
): string | null {
  // "It was Bo and Cy, not Dana": Dana is who it was wrong about.
  const instead = [...message.matchAll(/ not @(\S+)(?= |$)/g)];
  if (instead.length === 1 && instead[0][1] !== speaker) return instead[0][1];
  const here = new Set(
    [...message.matchAll(/@(\S+)/g)]
      .map((m) => m[1])
      .filter((s) => s !== speaker),
  );
  if (here.size !== 1) return null;
  const [seat] = here;
  const cleared = said.some(
    ({ statement: s }) => s.kind === 'defense' && s.about === seat,
  );
  return cleared ||
    LET_GO.test(message) ||
    SORRY.test(message) ||
    THEIR_THING.test(message)
    ? seat
    : null;
}

/**
 * The player a sentence is spoken to, where it names one and no other: "Bo,
 * you…", "ok Bo I…". A name anywhere else is somebody spoken about.
 */
export function spokenTo(sentence: string, speaker: string): string | null {
  const names = new Set(sentence.match(/@\S+|~/g) ?? []);
  if (names.size !== 1) return null;
  const [, seat] =
    sentence.match(
      /^ ?(?:(?:ok|okay|fine|well|so|hey|look|sorry|no|yes|oh|listen|alright|hmm|and|but|bro) |, )*@(\S+) (?:, |i |you |no |yes )/,
    ) ?? [];
  return seat && seat !== speaker ? seat : null;
}
/**
 * A clause said to `seat` with their name in place of "you". "You're good"
 * is thanks more often than a side, so that is left as it is.
 */
export function toThem(clause: string, seat: string): string | null {
  if (/@|~/.test(clause)) return null;
  const said = clause
    .replace(/^((?:\S+ ){0,4}?)you are (?!.*\bgood)/, `$1@${seat} is `)
    .replace(/ (on|for) you$/, ` $1 @${seat}`);
  return said === clause ? null : said;
}
/** "What I said about him" where the message names one player. */
export function aboutThem(
  clause: string,
  message: string,
  speaker: string,
): string | null {
  const names = new Set(message.match(/@\S+|~/g) ?? []);
  names.delete('@' + speaker);
  const [only] = names;
  if (names.size !== 1 || only === '~') return null;
  const said = clause.replace(
    / (about|on|of|against) (?:him|her|them|you)(?= |$)/,
    ` $1 ${only}`,
  );
  return said === clause ? null : said;
}
