// The log of an AI game as Markdown: for a person to read, or to hand to a
// language model with nothing else beside it.
import { STYLE_PARTS } from '../game/storyteller/styles.ts';
import { setupById } from '../game/storyteller/setups.ts';
import {
  clock,
  curseName,
  entriesOf,
  listed,
  roleName,
  span,
  type Entry,
  type LogSeat,
} from './entries.ts';
import type { TellerOption } from './events.ts';
import type { GameLog } from './log.ts';
import { ENJOYMENT, type EnjoymentPart, type SeatStats } from './stats.ts';

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const cell = (text: string) => text.replaceAll('|', '\\|');
const row = (cells: readonly string[]) => `| ${cells.map(cell).join(' | ')} |`;
const table = (
  head: readonly string[],
  rows: readonly (readonly string[])[],
): string[] => [
  row(head),
  `|${head.map(() => '---').join('|')}|`,
  ...rows.map(row),
];
const of = (n: number, all: number) => (all ? `${n} of ${all}` : '–');

/** The result in one line: "Evil wins on night 4". */
export function headline({ result }: GameLog): string {
  if (result.state === 'won')
    return `${capital(result.winner!)} wins on ${result.when}`;
  return result.state === 'stuck'
    ? 'it stopped moving'
    : 'stopped before its end';
}
function rolesFrom({ game }: GameLog): string {
  const { roles, seats } = game.settings;
  const fixed = seats.filter((s) => s.role);
  const from =
    roles.from === 'random'
      ? 'Drawn by the seed'
      : roles.from === 'preset'
        ? `The preset ${setupById(roles.preset)?.name ?? roles.preset}, dealt by the seed`
        : 'Chosen by the admin, dealt by the seed';
  return fixed.length
    ? `${from}. Fixed to a seat: ${listed(fixed.map((s) => `${roleName(s.role)} (${s.name})`))}`
    : from;
}
function settings(log: GameLog): string[] {
  const { game } = log;
  const { style, weights } = game.storyteller;
  return table(
    ['Setting', 'Value'],
    [
      ['Version', `Horrors of Fearville, ${game.version}`],
      ['Players', String(game.players)],
      ['Roles', rolesFrom(log)],
      [
        'AI Storyteller',
        `${capital(style)} (${
          weights
            ? STYLE_PARTS.map((p) => `${p} ${weights[p]}`).join(', ')
            : 'nothing is scored'
        })`,
      ],
      [
        'Speed',
        `${game.speeds.map((s) => `${s}x`).join(', then ')}: ${span(game.realMs)} real time, ${span(game.tableMs)} table time`,
      ],
      ['Game', `${game.place} of ${game.of} started together`],
      [
        'Seed',
        `${game.seed} (the same seed, settings and game version replay the same game)`,
      ],
      ['Game version', `app ${game.app}, AI Storyteller ${game.policy}`],
    ],
  );
}

const SIDES = { good: 'Good', evil: 'Evil', neutral: 'Neutral' } as const;
function endOf(s: SeatStats): string {
  const end = s.alive ? 'Alive' : `${capital(s.how)}, ${s.died}`;
  return s.won === null ? end : `${end}, ${s.won ? 'won' : 'lost'}`;
}
function players({ seats, result }: GameLog): string[] {
  const name = (id: string) => seats.find((s) => s.id === id)?.name ?? '';
  const holds = (s: LogSeat) =>
    [
      roleName(s.role),
      s.curse && `, ${curseName(s.curse)}`,
      s.charge && ` (target ${name(s.charge)})`,
    ]
      .filter(Boolean)
      .join('');
  return table(
    [
      'Seat',
      'Player',
      'Role',
      'Side',
      'Archetype',
      'Skill',
      'Randomness',
      'End',
    ],
    seats.map((s, i) => [
      String(s.seat),
      s.name,
      holds(s),
      SIDES[s.side],
      s.archetype,
      s.skill,
      `${s.randomness}%`,
      endOf(result.seats[i]),
    ]),
  );
}

const two = (n: number | null | undefined) =>
  typeof n === 'number' ? n.toFixed(2) : '';
function options(list: readonly TellerOption[], scored: boolean): string[] {
  const chosen = (o: TellerOption, text: string) =>
    o.chosen && text ? `**${text}**` : text;
  if (!scored)
    return table(
      ['Option', 'Given'],
      list.map((o) => [chosen(o, o.label), o.chosen ? 'yes' : '']),
    );
  const taken = list.some((o) => o.penalty);
  return table(
    [
      'Option',
      ...STYLE_PARTS.map(capital),
      ...(taken ? ['Repeats'] : []),
      'Total',
    ],
    list.map((o) => [
      chosen(o, o.label),
      ...STYLE_PARTS.map((p) => two(o.parts?.[p])),
      ...(taken ? [o.penalty ? `-${two(Math.abs(o.penalty))}` : ''] : []),
      chosen(o, two(o.score)),
    ]),
  );
}
function entry(e: Entry): string[] {
  if (e.heading) return [`## ${e.did}`, ...(e.said ? ['', e.said] : []), ''];
  const { choice } = e;
  const did = [e.who, e.did].filter(Boolean).join(' ');
  const lines = [`**${clock(e.at)} · ${did}**${e.said && ` ${e.said}`}`];
  const why = choice?.why ?? e.why;
  if (why) lines.push(`- Why: ${why}`);
  if (choice) {
    const legal = `of ${choice.legal} legal ${choice.legal === 1 ? 'choice' : 'choices'}`;
    lines.push(
      choice.random
        ? `- Drawn at random ${legal}${choice.score === null ? '' : `. Its score was ${two(choice.score)}`}.`
        : `- Score: ${two(choice.score)} ${legal}.`,
    );
    if (choice.considered.length)
      lines.push(
        `- Also considered: ${choice.considered
          .map((c) => `${c.label.replace(/[.]$/, '')} (${two(c.score)})`)
          .join('; ')}.`,
      );
  }
  if (e.options) lines.push('', ...options(e.options, !!e.scored));
  if (e.table) lines.push('', ...table(e.table.head, e.table.rows));
  return [...lines, ''];
}

function result(log: GameLog): string[] {
  const { result: r, seats } = log;
  const won = seats.filter((_, i) => r.seats[i].won).map((s) => s.name);
  const lines = [
    '## Result',
    '',
    r.state === 'won'
      ? `**${capital(headline(log))}: ${r.reason}.** Winners: ${listed(won)}.`
      : `**${capital(headline(log))}: ${r.reason}.**`,
    '',
    ...table(
      [
        'Player',
        'Choices',
        'Drawn at random',
        'True information',
        'Votes that helped their side',
        'Enjoyment',
      ],
      seats.map((s, i) => {
        const x = r.seats[i];
        return [
          s.name,
          String(x.choices),
          String(x.random),
          of(x.toldTrue, x.told),
          of(x.votesHelped, x.votes),
          x.enjoyment ? x.enjoyment.score.toFixed(1) : '–',
        ];
      }),
    ),
    '',
  ];
  if (r.enjoyment) {
    const { score, parts } = r.enjoyment;
    lines.push(
      `Enjoyment ${score.toFixed(1)} of 10, an estimate from five equal parts: ${(
        Object.keys(ENJOYMENT) as EnjoymentPart[]
      )
        .map((p) => `${ENJOYMENT[p]} ${parts[p].toFixed(1)}`)
        .join(', ')}.`,
      '',
    );
  }
  const { tried, failed } = r.ruleChecks;
  lines.push(
    `Rule checks: ${tried} tried, ${tried - failed.length} passed.`,
    ...failed.map((f) => `- Failed at step ${f.step}: ${f.found}`),
  );
  return lines;
}

/** The whole log, from the settings to the players' figures. */
export function markdownOf(log: GameLog): string {
  return [
    `# AI game ${log.game.id}: ${headline(log)}`,
    '',
    ...settings(log),
    '',
    '## Players',
    '',
    ...players(log),
    '',
    `Horror masks: ${log.masks.map(roleName).join(', ') || 'none'}.`,
    '',
    ...entriesOf(log.seats, log.events).flatMap(entry),
    ...result(log),
    '',
  ].join('\n');
}
