// The AI games page against a stand-in for its addresses that keeps what it is
// told. The game it shows was played by the same code the server plays them
// with.
import '../../app/admin.css';
import '../../app/styles/ai-games.css';
import { afterEach, beforeEach, expect, inject, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AiGames } from '@/components/admin/ai-games';
import { FORMULA } from '@/lib/ai-games/enjoyment';
import type {
  BotsOf,
  Figures,
  GameRow,
  MarkLine,
  SeatRow,
} from '@/lib/ai-games/library';
import { logState, pickedOf } from '@/lib/ai-games/kept';
import type { GameLog } from '@/lib/ai-games/log';
import type { Loaded } from '@/lib/ai-games/marks';
import type { GameMarks } from '@/lib/ai-games/marks-store';
import type { Kept } from '@/lib/ai-games/again';
import type { Template } from '@/lib/ai-games/templates';

export const RUN = '00000000-0000-4000-8000-000000000001';
export const log = inject('aiGame');
export const { events, seats } = log;
/** A score and its parts, each with a figure of its own. */
export const FELT = {
  enjoyment: 6.5,
  suspense: 1.1,
  surprise: 2.2,
  agency: 3.3,
  social: 4.4,
  presence: 5.5,
  mastery: 6.6,
  fairness: 7.7,
};
export const felt = Object.values(FELT).map((n) => n.toFixed(1));
export const rowOf = (id: number, over: Partial<GameRow> = {}): GameRow => ({
  id,
  run: RUN,
  place: 1,
  seed: 'shown',
  script: 'horrors',
  players: 5,
  style: 'balanced',
  speed: 8,
  state: 'won',
  winner: 'good',
  day: 3,
  reason: 'the Horror is dead',
  ...FELT,
  formula: FORMULA,
  bots: 1,
  checks_tried: 100,
  checks_failed: 0,
  app: 'test',
  policy: 'test',
  started: 1,
  ended: 2,
  real_ms: 1,
  table_ms: 1,
  log_gone: null,
  log_by: null,
  ...over,
});
export const line = (
  key: string,
  games: number,
  wins: number,
  seats = games,
) => ({
  key,
  games,
  scored: games,
  seats,
  wins,
  ...FELT,
});
export const figuresOf = (games: readonly GameRow[]): Figures => {
  const won = (w: string) => games.filter((g) => g.winner === w).length;
  return {
    games: games.length,
    good: won('good'),
    evil: won('evil'),
    jester: won('jester'),
    days: 3,
    ...FELT,
    scored: games.filter((g) => g.winner && g.formula !== null).length,
    old: games.filter((g) => g.formula === null).length,
    checks: { tried: 100, failed: 0 },
    marks: server.marked,
    styles: [line('balanced', 40, 10)],
    players: [line('5', 40, 10)],
    roles: [line('monster', 12, 9), line('doctor', 40, 10)],
    curses: [line('sinful', 40, 10)],
    archetypes: [line('Sleuth', 40, 30, 60)],
    skills: [line('Expert', 40, 30, 60)],
  };
};

/** The players of the shown game, as they are saved beside its log. */
const seatRows = seats.map((s, i): SeatRow => {
  const { alive, won, toldTrue, votesHelped, hunches, ...x } =
    log.result.seats[i];
  return {
    ...s,
    ...x,
    ...FELT,
    game: 147,
    alive: Number(alive),
    won: won === null ? null : Number(won),
    told_true: toldTrue,
    votes_helped: votesHelped,
    hunches: s.hunches ?? null,
    hunched: hunches ?? null,
  };
});

export type Sent = { path: string; body?: Record<string, unknown> };
/** The addresses, and what they were asked. */
export const server = {
  sent: [] as Sent[],
  games: [] as GameRow[],
  /** How much of the game that is on has happened. Null once it is over. */
  shown: null as number | null,
  speed: 8,
  state: 'running',
  log: log as GameLog | null,
  /** The marks of every game it is asked for. */
  marks: null as GameMarks | null,
  /** The marks of all games together, as the record has them. */
  marked: [] as MarkLine[],
  /** What comes of the files of marks it is sent, one after another. */
  loaded: [] as Loaded[],
  /** The setups that are kept under a name. */
  templates: [] as Template[],
  /** What the games that are to be run again were started with. */
  kept: null as Kept | null,
  /** Answers for the addresses only one test file needs. */
  more: null as
    | ((at: string, query: URLSearchParams, sent: Sent) => unknown)
    | null,
  fails: '',
  /** Which of the next steps of a change to many games are cut off. */
  cuts: [] as boolean[],
  /** The versions of the bots that have games. */
  versions: [{ bots: 1, games: 60 }] as BotsOf[],
};
/** The games the filters leave, of the filters a test uses. */
function under(query: URLSearchParams) {
  const bots = query.get('bots') ?? String(server.versions[0]?.bots);
  return server.games.filter(
    (g) =>
      (bots === 'all' || String(g.bots) === bots) &&
      (!query.has('set') || g.run === query.get('set')) &&
      (['winner', 'script', 'players', 'style'] as const).every(
        (key) => !query.has(key) || String(g[key]) === query.get(key),
      ),
  );
}
function answer({ path, body }: Sent): Response {
  const url = new URL(path, 'http://here');
  const query = url.searchParams;
  const at = url.pathname.replace('/api/admin/ai-games', '');
  if (server.fails)
    return Response.json({ error: server.fails }, { status: 400 });
  const more = server.more?.(at, query, { path, body });
  if (more) return more instanceof Response ? more : Response.json(more);
  if (at === '/run') {
    if (server.shown === null)
      return Response.json(
        { error: 'This AI game is over.', code: 'AI_GAME_OVER' },
        { status: 404 },
      );
    if (body) {
      if (body.action === 'speed') server.speed = Number(body.speed);
      if (body.action === 'pause') server.state = 'paused';
      if (body.action === 'resume') server.state = 'running';
      if (body.action === 'stop') server.shown = null;
      return Response.json({ ok: true });
    }
    const last = events[server.shown - 1];
    const seen = query.get('game') === '147' ? Number(query.get('after')) : 0;
    return Response.json({
      id: RUN,
      state: server.state,
      place: 1,
      games: 2,
      speed: server.speed,
      script: 'horrors',
      game: {
        id: 147,
        phase: last.phase,
        cycle: last.cycle,
        at: last.at,
        seats: seats.map((s) => ({ ...s, alive: true })),
        events: events.slice(0, server.shown).filter((e) => e.n > seen),
      },
    });
  }
  if (at === '/game') {
    if (body) {
      server.games = server.games.filter((g) => g.id !== body.id);
      return Response.json({ ok: true });
    }
    const row = server.games.find((g) => String(g.id) === query.get('id'));
    return Response.json({
      row: row ?? rowOf(147),
      seats: seatRows,
      marks: server.marks,
      log: row?.log_gone ? null : server.log,
      remover: row?.log_by ? 'Ada' : null,
    });
  }
  if (at === '/many') {
    if (!body)
      return Response.json({
        ...pickedOf(under(query).map((g) => [g.id, logState(g)])),
        by: 900,
      });
    // A hundred at a time, unless this step is to be cut off.
    const asked = new Set(body.games as number[]);
    const left = server.games.filter(
      (g) =>
        asked.has(g.id) && (body.action === 'delete' || logState(g) === 'kept'),
    );
    if (server.cuts.shift())
      return Response.json({ error: 'It was cut off.' }, { status: 500 });
    const gone = new Set(left.slice(0, 100).map((g) => g.id));
    server.games = server.games.flatMap((g) =>
      !gone.has(g.id)
        ? [g]
        : body.action === 'delete'
          ? []
          : [{ ...g, log_gone: Date.UTC(2026, 11, 29, 12), log_by: 'admin' }],
    );
    return Response.json({ left: left.length - gone.size });
  }
  if (at === '/templates')
    return Response.json({ templates: server.templates });
  if (at === '/again') return Response.json(server.kept);
  if (at === '/marks') return Response.json(server.loaded.shift());
  if (body) {
    server.shown = 5;
    return Response.json({ id: RUN });
  }
  const before = Number(query.get('before') ?? Infinity);
  const found = under(query);
  const older = found.filter((g) => g.id < before);
  return Response.json({
    figures: figuresOf(found),
    games: older.slice(0, 50),
    more: older.length > 50,
    versions: server.versions,
    live:
      server.shown === null
        ? []
        : [
            {
              id: RUN,
              games: 2,
              place: 1,
              speed: server.speed,
              state: server.state,
              script: 'horrors',
              players: 5,
              game: { id: 147, phase: 'night', cycle: 1 },
            },
          ],
  });
}
/** Every test begins with an empty server. */
export function standIn() {
  beforeEach(() => {
    window.history.replaceState(null, '', window.location.pathname);
    Object.assign(server, {
      sent: [],
      games: [],
      shown: null,
      speed: 8,
      state: 'running',
      log,
      marks: null,
      marked: [],
      loaded: [],
      templates: [],
      kept: null,
      more: null,
      fails: '',
      cuts: [],
      versions: [{ bots: 1, games: 60 }],
    });
    vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
      const sent: Sent = {
        path,
        ...(typeof init?.body === 'string' && {
          body: JSON.parse(init.body) as Record<string, unknown>,
        }),
      };
      server.sent.push(sent);
      return answer(sent);
    });
  });
  afterEach(() => vi.unstubAllGlobals());
}

export const open = () =>
  render(
    <div className="admin-shell">
      <AiGames />
    </div>,
  );
export const button = (name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
export const heading = (name: string) =>
  page.getByRole('heading', { name, exact: true });
/** One choice of a row of them. */
export const segment = (group: string, name: string) =>
  page
    .getByRole('group', { name: group, exact: true })
    .getByText(name, { exact: true });
export const lines = () => document.querySelectorAll('.ai-log > li').length;
export const fits = () =>
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
    window.innerWidth,
  );
export const posted = () =>
  server.sent.filter((s) => s.body).map((s) => s.body);
