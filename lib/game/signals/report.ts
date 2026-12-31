// The committed report on reading public claims
// (docs/storyteller-public-claims.md): how well the parser reads messages
// people wrote, once there are any it has not seen, and that it does what it
// was written to do on the ones it was written with. Offline only.
import {
  evaluate,
  interval,
  type Evaluation,
  type LabeledSet,
  type Tally,
} from './evaluate.ts';
import {
  CLASSES,
  MIN_CONFIDENCE,
  PARSER_VERSION,
  type ReadContext,
  type StatementClass,
} from './types.ts';

/** The least share of right readings a kind of statement needs to be used. */
export const NEEDED_PRECISION = 0.95;
/** The fewest readings that can show it: a few right ones say little. */
export const NEEDED_READINGS = 10;

export const CLASS_NAMES: Record<StatementClass, string> = {
  'self-claim': 'Own role',
  accusation: 'Accusation',
  defense: 'Defense',
  result: 'Ability result',
  'vote-intent': 'Vote plan',
  retraction: 'Taking back',
  hearsay: 'Report of others',
};
const share = (part: number, of: number) =>
  of ? (part / of).toFixed(3) : 'none';
/** Read rightly often enough, in enough readings to say so. */
export const enough = (t: Tally) =>
  t.read >= NEEDED_READINGS && t.right / t.read >= NEEDED_PRECISION;

/** The kinds of statement read well enough on a set to be used at all. */
export const reliable = (tallies: Record<StatementClass, Tally>) =>
  CLASSES.filter((c) => enough(tallies[c]));

/** Messages people wrote, kept from the rules of one version. */
export type PeopleSet = LabeledSet & {
  written: {
    /** Who wrote the messages, and that they agreed to have them published. */
    by: string;
    /** Who approved the set, and when. */
    approved: string;
    /** The rules that were finished before anybody opened it. */
    parser: string;
  };
};
/** Whether a set can still measure these rules: another version's cannot. */
export const measures = (people: PeopleSet | null): boolean =>
  !!people?.written.by.trim() &&
  !!people.written.approved.trim() &&
  people.written.parser === PARSER_VERSION;

/** What messages people wrote show to be read well enough: nothing without. */
export const provenOn = (
  people: PeopleSet | null,
  roles: ReadContext['roles'],
): StatementClass[] =>
  people && measures(people) ? reliable(evaluate(people, roles).tallies) : [];

const sum = (e: Evaluation, key: keyof Tally) =>
  CLASSES.reduce((n, c) => n + e.tallies[c][key], 0);
const quote = (text: string) => JSON.stringify(text.replaceAll('`', "'"));
/** A statement as the evaluation writes it, without its empty parts. */
const brief = (key: string) =>
  key.split('|').slice(1).filter(Boolean).join(', ') || 'nobody named';

const unread = (e: Evaluation) => [
  `- Of ${e.withLabels} messages with a statement in them, ${e.abstained} were left unread.`,
  `- Of ${e.without} messages with none, ${e.invented} were read as if they had one.`,
];

/** What a set of messages people wrote says of these rules. */
function peopleReport(
  people: PeopleSet | null,
  roles: ReadContext['roles'],
): string[] {
  const head = ['## On messages people wrote', ''];
  if (!people)
    return [
      ...head,
      '**Not measured.** There is no set of messages that people wrote:',
      '`tests/fixtures/public-claims/people.json` does not exist. How well these',
      'rules read real players is unknown, so no kind of statement is shown to be',
      'read well enough to be used, and `PROVEN_CLASSES`',
      '(`lib/game/signals/graph.ts`) is empty.',
      '',
      'With that file in place the script that writes this report adds, for each',
      'kind of statement, how much was read, its precision with a 95% interval,',
      'its recall and every error.',
    ];
  if (!measures(people))
    return [
      ...head,
      `**Not measured.** \`people.json\` is a set for \`${people.written.parser || 'no parser'}\`, or does not say`,
      'who wrote and approved it. Rules that were changed after a set was opened',
      'cannot be measured on it, so no kind of statement is shown to be read well',
      'enough to be used.',
    ];
  const e = evaluate(people, roles);
  const proven = provenOn(people, roles);
  return [
    ...head,
    `${e.messages} messages by ${e.speakers} speakers in ${e.matches} matches, kept from \`${PARSER_VERSION}\` until`,
    'its rules were finished.',
    '',
    `- **Written by**: ${people.written.by}`,
    `- **Approved**: ${people.written.approved}`,
    `- **Enough**: precision of at least ${NEEDED_PRECISION * 100}% in ${NEEDED_READINGS} readings or more.`,
    '',
    '| Statement | Labeled | Read | Right | Precision | 95% interval | Recall | Enough |',
    '| --------- | ------- | ---- | ----- | --------- | ------------ | ------ | ------ |',
    ...CLASSES.map((c) => {
      const t = e.tallies[c];
      const range = interval(t.right, t.read);
      return `| ${[
        CLASS_NAMES[c],
        t.labeled,
        t.read,
        t.right,
        share(t.right, t.read),
        range ? range.map((n) => n.toFixed(2)).join(' to ') : 'none',
        share(t.right, t.labeled),
        enough(t) ? 'yes' : 'no',
      ].join(' | ')} |`;
    }),
    '',
    ...unread(e),
    `- Shown to be read well enough: ${proven.map((c) => CLASS_NAMES[c]).join(', ') || 'none'}.`,
    '',
    '### Every error',
    ...CLASSES.flatMap((c) => {
      const of = (keys: string[]) => keys.filter((k) => k.startsWith(c + '|'));
      const lines = e.errors.flatMap((x) => [
        ...of(x.wrong).map((k) => `- Read as ${brief(k)}: ${quote(x.text)}`),
        ...of(x.missed).map((k) => `- Not read, ${brief(k)}: ${quote(x.text)}`),
      ]);
      return [
        '',
        `**${CLASS_NAMES[c]}**`,
        '',
        ...(lines.length ? lines : ['None.']),
      ];
    }),
  ];
}

/** How a set the rules were written with comes out of them. */
function developed(
  { name, what, set }: DevelopmentSet,
  roles: ReadContext['roles'],
): string[] {
  const e = evaluate(set, roles);
  const wrong = e.errors.filter((x) => x.wrong.length);
  return [
    '',
    `### \`${name}.json\``,
    '',
    `${e.messages} ${what}`,
    '',
    '| Statement | Labeled | Read | Right | Precision | Recall |',
    '| --------- | ------- | ---- | ----- | --------- | ------ |',
    ...CLASSES.map((c) => {
      const t = e.tallies[c];
      return `| ${CLASS_NAMES[c]} | ${t.labeled} | ${t.read} | ${t.right} | ${share(t.right, t.read)} | ${share(t.right, t.labeled)} |`;
    }),
    `| All | ${sum(e, 'labeled')} | ${sum(e, 'read')} | ${sum(e, 'right')} | ${share(sum(e, 'right'), sum(e, 'read'))} | ${share(sum(e, 'right'), sum(e, 'labeled'))} |`,
    '',
    ...unread(e),
    `- ${sum(e, 'read') - sum(e, 'right')} of ${sum(e, 'read')} readings were wrong in some part${wrong.length ? ':' : '.'}`,
    ...wrong.map((x) => `  - ${quote(x.text)}`),
  ];
}

export type DevelopmentSet = {
  /** Its file, without the ending. */
  name: string;
  /** What its messages are, as it follows their number. */
  what: string;
  set: LabeledSet;
};

/** What the rules do on people's messages, and on the ones they came from. */
export function readingReport(
  people: PeopleSet | null,
  development: readonly DevelopmentSet[],
  roles: ReadContext['roles'],
): string[] {
  return [
    `Parser \`${PARSER_VERSION}\`, statements of certainty ${MIN_CONFIDENCE} or more.`,
    '',
    '- **Read**: statements the parser found. **Right**: every part of one',
    '  (who, what, which night, which answer) is what the label says.',
    '- **Precision**: right of read. **Recall**: right of labeled. What is not',
    '  read is left alone, never guessed.',
    '',
    ...peopleReport(people, roles),
    '',
    '## On development data',
    '',
    'Whoever wrote these rules had read every message below, so the figures',
    'only show that the rules do what they were written to do. They say nothing',
    'about new messages. An AI wrote them all: no player did.',
    ...development.flatMap((d) => developed(d, roles)),
  ];
}

export const reportHead = [
  '<!-- GENERATED by scripts/generate-claims-report.mjs. Do not edit by hand. -->',
  '',
  '# Public claims report',
  '',
  'What the measurements say about letting the AI Storyteller use public',
  'claims ([public-claims.md](public-claims.md)).',
  '',
];
