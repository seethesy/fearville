// The rules an AI game is held to after every step. Each is written out here
// from the rules themselves and not asked of the engine, so a mistake in the
// engine shows up as a difference. Nothing here changes the game.
import {
  curseDef,
  role,
  type Game,
  type Nomination,
  type Phase,
} from '../game/types.ts';
import type { GameView } from '../game/view.ts';
import type { Plot, Spoken } from '../game/cpu/types.ts';
import type { CheckName } from './events.ts';
import type { Match } from './state.ts';

export type Found = { check: CheckName; found: string };
export type Checked = { tried: number; found: Found[] };

const teamOf = (id: string) => role(id)?.team ?? '';
const living = (g: Game) => g.players.filter((p) => p.alive && !p.departed);
const horrorLives = (g: Game) =>
  living(g).some((p) => teamOf(p.role) === 'demon');
/** Who has won with these players alive, or ''. An execution that kills the
 * Jester comes before either side. */
const wonBy = (g: Game) =>
  g.players.some((p) => p.role === 'jester' && !p.alive && p.executed)
    ? 'Jester'
    : !horrorLives(g)
      ? 'Good'
      : living(g).length <= 2
        ? 'Evil'
        : '';

/** What may follow each part of a game. */
const NEXT: Record<Phase, readonly Phase[]> = {
  lobby: ['night'],
  night: ['discovery', 'ended'],
  discovery: ['discussion'],
  discussion: ['nomination'],
  nomination: ['defense', 'dayReview'],
  defense: ['voting'],
  voting: ['nomination'],
  dayReview: ['night', 'ended'],
  ended: [],
};

const newBallot = (before: Game, after: Game): Nomination | undefined => {
  const last = after.ballots.at(-1);
  return last && last.id !== before.ballots.at(-1)?.id ? last : undefined;
};

function deaths(before: Game, after: Game): string[] {
  const found: string[] = [];
  for (const p of after.players) {
    const was = before.players.find((q) => q.id === p.id);
    if (was && !was.alive && p.alive)
      found.push(`${p.name} came back to life.`);
    if (was && !was.publicAlive && p.publicAlive)
      found.push(`${p.name} is shown alive after their death was announced.`);
    if (after.phase !== 'night' && p.alive !== p.publicAlive)
      found.push(
        `${p.name} is ${p.alive ? 'alive but shown dead' : 'dead but shown alive'} by day.`,
      );
  }
  return found;
}

function votes(before: Game, after: Game, b: Nomination): string[] {
  const found: string[] = [];
  const name = (id: string) =>
    after.players.find((p) => p.id === id)?.name ?? 'Somebody';
  const could = before.players.filter(
    (p) => p.id !== b.target && !p.departed && (p.alive || p.ghost),
  );
  const yes = could.filter((p) => b.votes[p.id] === true);
  if (b.count !== yes.length)
    found.push(
      `The vote on ${name(b.target)} counted ${b.count} and ${yes.length} voted yes.`,
    );
  const needed = Math.ceil(living(before).length / 2);
  if (b.threshold !== needed)
    found.push(
      `The vote on ${name(b.target)} needed ${b.threshold}, half of the living is ${needed}.`,
    );
  for (const [id, vote] of Object.entries(b.votes))
    if (vote !== null && !could.some((p) => p.id === id))
      // A Succubus's vote may stand in for one that counts for nothing.
      if (vote && b.sway?.player !== id)
        found.push(`${name(id)} voted and may not.`);
  for (const p of yes) {
    const now = after.players.find((q) => q.id === p.id)!;
    if (now.ghost !== p.alive)
      found.push(
        p.alive
          ? `${p.name} lost the vote the dead have while alive.`
          : `${p.name} voted yes when dead and kept the vote.`,
      );
  }
  const others = after.ballots.filter((x) => x.id !== b.id);
  if (others.some((x) => x.target === b.target))
    found.push(`${name(b.target)} was nominated twice in a day.`);
  if (others.some((x) => x.by === b.by))
    found.push(`${name(b.by)} nominated twice in a day.`);
  for (const id of [b.by, b.target])
    if (!before.players.some((p) => p.id === id && p.alive))
      found.push(`${name(id)} was in a nomination and is dead.`);
  return found;
}

function execution(after: Game): string[] {
  const enough = after.ballots.filter((b) => (b.count ?? 0) >= b.threshold);
  const most = Math.max(0, ...enough.map((b) => b.count!));
  const top = enough.filter((b) => b.count === most);
  const led = top.length === 1 ? top[0].target : '';
  return led === after.execution
    ? []
    : [
        `${after.players.find((p) => p.id === after.execution)?.name} was executed without leading the vote.`,
      ];
}

function curses(g: Game): string[] {
  return g.players.flatMap((p) => {
    const found: string[] = [];
    if (p.curse && typeof p.curse !== 'string')
      found.push(`${p.name} has more than one curse.`);
    else if (p.curse && !curseDef(p.curse))
      found.push(`${p.name} has a curse nobody knows.`);
    if (p.curse && teamOf(p.role) !== 'townsfolk')
      found.push(`${p.name} is cursed and no Villager.`);
    if (p.curse !== 'fractured' && p.fractured)
      found.push(`${p.name} has a second role and is not Fractured.`);
    return found;
  });
}

/**
 * Compares the game after a step with the game before it. A rule is tried
 * when the step could have broken it.
 */
export function inspect(before: Game, after: Game): Checked {
  const checked: Checked = { tried: 0, found: [] };
  const check = (name: CheckName, found: string[]) => {
    checked.tried++;
    for (const text of found) checked.found.push({ check: name, found: text });
  };
  check('deaths', deaths(before, after));
  check('curses', curses(after));
  check(
    'roles',
    after.players.flatMap((p) => {
      const was = before.players.find((q) => q.id === p.id);
      return was?.role === p.role
        ? []
        : [`${p.name} was dealt ${was?.role} and is now ${p.role}.`];
    }),
  );
  const moved =
    after.phase !== before.phase ||
    after.day !== before.day ||
    after.night !== before.night;
  // Every night but the last begins a day; a game that ends at dawn has
  // reached that day too.
  const dawn = before.phase === 'night' && after.phase !== 'night';
  if (moved)
    check('order', [
      ...(!NEXT[before.phase].includes(after.phase)
        ? [`${after.phase} followed ${before.phase}.`]
        : []),
      ...(after.night !== before.night + (after.phase === 'night' ? 1 : 0) ||
      after.day !== before.day + (dawn ? 1 : 0)
        ? ['The nights and days are miscounted.']
        : []),
    ]);
  const ballot = newBallot(before, after);
  if (ballot) check('votes', votes(before, after, ballot));
  if (after.execution && !before.execution)
    check('execution', execution(after));
  if (after.phase === 'ended' && moved) {
    const won = wonBy(after);
    check(
      'winner',
      won && after.winner.startsWith(won)
        ? []
        : [`The game went to ${after.winner || 'nobody'}, not ${won || 'on'}.`],
    );
  } else if (moved && ['night', 'discovery'].includes(after.phase))
    // A side that has won ends the game before the next night or day.
    check(
      'winner',
      wonBy(after) ? [`${wonBy(after)} has won and the game goes on.`] : [],
    );
  return checked;
}

/**
 * Who knows of a line said in private and was not there for it. Everybody
 * who was there has it, last of all they heard.
 */
export function overheard(
  m: Pick<Match, 'game' | 'minds' | 'open'>,
  line: Omit<Spoken, 'n'> & { with: string[] },
): string[] {
  const name = (id: string) => m.game.players.find((p) => p.id === id)?.name;
  const text = JSON.stringify(line.claim);
  const found = m.minds.flatMap(({ seat, heard }) => {
    const last = heard.at(-1);
    const has =
      last?.by === line.by &&
      last.with === line.with &&
      JSON.stringify(last.claim) === text;
    if (has === line.with.includes(seat)) return [];
    return [
      `${name(seat)} ${has ? 'heard' : 'did not hear'} what ${name(line.by)} said in private.`,
    ];
  });
  if (m.open.spoken.some((s) => s.with))
    found.push('The whole table heard something said in private.');
  return found;
}

/**
 * Who knows of a plan Evil has just settled and was never let in on it, and who
 * of `seats` was there and missed it or was never told of the others.
 */
export function outOfPlot(
  m: Pick<Match, 'game' | 'minds' | 'open'>,
  seats: readonly string[],
  plan: Plot,
): string[] {
  const name = (id: string) => m.game.players.find((p) => p.id === id)?.name;
  const text = JSON.stringify(plan);
  return m.minds.flatMap(({ seat, side, mates, plot }) => {
    const has = JSON.stringify(plot) === text;
    if (!seats.includes(seat))
      return has && !plan.seats.includes(seat)
        ? [`${name(seat)} knows a plan of Evil’s.`]
        : [];
    if (!has) return [`${name(seat)} missed a plan of Evil’s.`];
    return side === 'evil' &&
      seats.every((id) => id === seat || mates.includes(id))
      ? []
      : [`${name(seat)} planned with players they were not told of.`];
  });
}

/** What a seat's page may say of another player. */
const SHOWN = new Set([
  'id',
  'name',
  'seat',
  'avatar',
  'backdrop',
  'deathEffect',
  'publicAlive',
  'departed',
  'dummy',
  'alive',
  'ghost',
  'nominated',
  'hasNominated',
  'waiting',
  'voted',
]);
function* textsIn(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value;
  else if (value && typeof value === 'object')
    for (const v of Object.values(value)) yield* textsIn(v);
}

/** What a seat's page shows that its player may not know. */
export function leaks(g: Game, seat: string, page: GameView): string[] {
  if (g.phase === 'ended') return [];
  const found: string[] = [];
  const me = g.players.find((p) => p.id === seat);
  for (const p of page.players) {
    const them = g.players.find((q) => q.id === p.id)!;
    if (p.id === seat) continue;
    for (const [key, value] of Object.entries(p))
      if (value !== undefined && !SHOWN.has(key))
        found.push(`${me?.name}’s page shows ${key} of ${p.name}.`);
    if (p.alive !== them.publicAlive)
      found.push(`${me?.name}’s page knows of ${p.name}’s death too soon.`);
  }
  // Words sent to somebody else, unless this player was sent the same.
  const mine = new Set(
    g.messages
      .filter((x) => x.to === seat || x.to === 'all')
      .map((x) => x.text),
  );
  const theirs = new Set(
    g.messages
      .filter((x) => x.to !== seat && x.to !== 'all' && !mine.has(x.text))
      .map((x) => x.text),
  );
  const secret = new Set(g.log.filter((l) => !l.public).map((l) => l.text));
  for (const text of textsIn(page)) {
    if (theirs.has(text))
      found.push(`${me?.name}’s page shows words sent to somebody else.`);
    if (secret.has(text) && !mine.has(text))
      found.push(`${me?.name}’s page shows the Storyteller’s own log.`);
  }
  return [...new Set(found)];
}
