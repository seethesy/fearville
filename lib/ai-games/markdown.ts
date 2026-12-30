// The log of an AI game as Markdown: for a person to read, or to hand to a
// language model with nothing else beside it.
import { STYLE_PARTS } from '../game/storyteller/styles.ts';
import { setupById } from '../game/storyteller/setups.ts';
import {
  answersTable,
  clock,
  curseName,
  entriesOf,
  leaningName,
  listed,
  passedOver,
  roleName,
  span,
  standing,
  type Entry,
  type LogSeat,
} from './entries.ts';
import type { TellerOption } from './events.ts';
import { capital } from './figures.ts';
import type { GameLog } from './log.ts';
import {
  AVERAGE,
  isScored,
  PART_IDS,
  PARTS,
  type Enjoyment,
} from './enjoyment.ts';
import { speedName } from './settings.ts';
import type { SeatStats } from './stats.ts';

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
    return `${result.winner === 'jester' ? 'The Jester' : capital(result.winner!)} wins on ${result.when}`;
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
        `${game.speeds.map(speedName).join(', then ')}: ${span(game.realMs)} real time, ${span(game.tableMs)} table time`,
      ],
      ['Game', `${game.place} of ${game.of} started together`],
      [
        'Seed',
        `${game.seed} (the same seed, settings and game version replay the same game)`,
      ],
      [
        'Game version',
        `app ${game.app}, AI Storyteller ${game.policy}, bots ${game.bots ?? 1}`,
      ],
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
      leaningName(seats),
      'End',
    ],
    seats.map((s, i) => [
      String(s.seat),
      s.name,
      holds(s),
      SIDES[s.side],
      s.archetype,
      s.skill,
      `${s.hunches ?? s.randomness}%`,
      endOf(result.seats[i]),
    ]),
  );
}

function options(list: readonly TellerOption[], scored: boolean): string[] {
  const { head, rows } = answersTable(list, scored);
  const bold = (text: string) => (text ? `**${text}**` : text);
  return table(
    head,
    rows.map((cells, i) =>
      list[i].chosen
        ? cells.map((c, j) =>
            !j || (scored && j === cells.length - 1) ? bold(c) : c,
          )
        : cells,
    ),
  );
}
/** An entry begins with its event's number, so that a reader can name it. */
function entry(e: Entry): string[] {
  if (e.heading) return [`## ${e.did}`, ...(e.said ? ['', e.said] : []), ''];
  const { choice } = e;
  const did = [e.who, e.did].filter(Boolean).join(' ');
  const lines = [
    `**#${e.n} · ${clock(e.at)} · ${did}**${e.said && ` ${e.said}`}`,
  ];
  const why = choice?.why ?? e.why;
  if (why) lines.push(`- Why: ${why}`);
  if (choice) {
    lines.push(`- ${standing(choice)}`);
    if (choice.considered.length) lines.push(`- ${passedOver(choice)}`);
  }
  if (e.options) lines.push('', ...options(e.options, !!e.scored));
  if (e.table) lines.push('', ...table(e.table.head, e.table.rows));
  return [...lines, ''];
}

/** The table's score and every player's, each with the parts it is made of. */
function enjoyment({ seats, result: r }: GameLog, all: Enjoyment): string[] {
  const score = `Enjoyment ${all.score.toFixed(1)} of 10, an estimate`;
  // A log from before the formula in use has other parts and no version.
  if (!isScored(all)) return [`${score} made the old way.`];
  const parts = (e: Enjoyment) => PART_IDS.map((p) => e.parts[p].toFixed(1));
  return [
    `${score}: ${AVERAGE}% the average player and ${100 - AVERAGE}% the unhappiest quarter of them. Each player's is made of seven parts (formula ${all.formula}).`,
    '',
    ...table(
      ['Player', 'Score', ...PART_IDS.map((p) => PARTS[p].name)],
      [
        ['Weight', '', ...PART_IDS.map((p) => `${PARTS[p].weight}%`)],
        ...seats.flatMap((s, i) => {
          const e = r.seats[i].enjoyment;
          return e ? [[s.name, e.score.toFixed(1), ...parts(e)]] : [];
        }),
        ['The table', all.score.toFixed(1), ...parts(all)],
      ],
    ),
    '',
    ...PART_IDS.map((p) => `- ${PARTS[p].name}: ${PARTS[p].says}.`),
  ];
}

function result(log: GameLog): string[] {
  const { result: r, seats } = log;
  const old = leaningName(seats) === 'Randomness';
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
        ...(old ? ['Drawn at random'] : ['Hunches', 'Drawn at random']),
        'True information',
        'Votes that helped their side',
      ],
      seats.map((s, i) => {
        const x = r.seats[i];
        return [
          s.name,
          String(x.choices),
          ...(old ? [] : [String(x.hunches ?? 0)]),
          String(x.random),
          of(x.toldTrue, x.told),
          of(x.votesHelped, x.votes),
        ];
      }),
    ),
    '',
  ];
  if (r.enjoyment) lines.push(...enjoyment(log, r.enjoyment), '');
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
