// The Puzzle Room over HTTP: attempts, the time they take, who may touch them,
// saved puzzles, the campaign and the settings new puzzles are made from. The
// rules behind the routes are in tests/puzzle-attempts.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import type {
  AttemptState,
  AttemptView,
  ConcededAnswer,
  PuzzleShelf,
  RankList,
} from '../lib/puzzles/types.ts';
import { DEFAULT_GENERATION } from '../lib/rite/generation-settings.ts';
import type { StandalonePuzzle } from '../lib/rite/puzzle.ts';
import { openPuzzle } from '../lib/puzzles/open.ts';
import type { RoomPuzzle, SpellPuzzle } from '../lib/puzzles/room-deals.ts';
import { startPosition } from '../lib/puzzles/run.ts';
import { solutionFrom } from '../lib/puzzles/solution.ts';
import { steps } from './cases.ts';
import { d1 } from './local-d1.ts';
import { adminHeaders, resetSwitch, setSwitch } from './local-switches.ts';
import { answerSteps } from './puzzle-solving.ts';
import { waitFor } from './wait-for.ts';

const base = process.env.CT_TEST_URL || 'http://localhost:3000';
const run = 'puzzles-' + randomBytes(4).toString('hex');

type Answer = {
  error: string;
  code: string;
  attempt: AttemptView;
  state: AttemptState;
  answer?: ConcededAnswer;
  saved: boolean;
} & PuzzleShelf;

/** A browser: it keeps its cookies, and an account it has signed in with. */
function browser(name: string) {
  const cookies = new Map<string, string>();
  let account = '';
  const call = async (
    path: string,
    body?: Record<string, unknown>,
    extra: Record<string, string> = {},
  ) => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'cf-connecting-ip': `${run}-${name}`,
        cookie: [...cookies]
          .map(([key, value]) => `${key}=${value}`)
          .join('; '),
        ...(account ? { 'X-Account-Authorization': `Bearer ${account}` } : {}),
        ...extra,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    for (const line of response.headers.getSetCookie()) {
      assert.match(line, /; HttpOnly; SameSite=Lax; Path=\/api\/puzzles; /);
      const [key, value] = line.split(';')[0].split('=');
      if (/Max-Age=0\b/.test(line)) cookies.delete(key);
      else cookies.set(key, value);
    }
    return { status: response.status, data: await response.json<Answer>() };
  };
  return {
    signIn: (token: string) => (account = token),
    cookies,
    shelf: async () => (await call('/api/puzzles/attempts')).data,
    attempts: (body: Record<string, unknown>, extra?: Record<string, string>) =>
      call('/api/puzzles/attempts', { holder: name, ...body }, extra),
    saves: (body: Record<string, unknown>) => call('/api/puzzles/saves', body),
    call,
  };
}
function makeAccount(name: string) {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  const id = `${run}-${name}`;
  d1(
    `INSERT INTO accounts(id,name,email,created) VALUES ('${id}','${name}','${id}@example.invalid',0); INSERT INTO account_sessions(hash,account,expires) VALUES ('${hash}','${id}',${Date.now() + 600_000});`,
  );
  return token;
}
const stored = (id: string) =>
  d1(`SELECT * FROM puzzle_attempts WHERE id='${id}'`)[0].results[0] as Record<
    string,
    string & number
  >;
const solution = (id: string) =>
  answerSteps(JSON.parse(stored(id).puzzle) as StandalonePuzzle);
const free = { action: 'start', source: 'free', pattern: 'board', level: 1 };

void test('The Puzzle Room', async (t) => {
  const step = steps(t);
  const guest = browser('guest');
  const ann = browser('ann');
  const token = makeAccount('ann');
  ann.signIn(token);
  const bob = browser('bob');
  bob.signIn(makeAccount('bob'));
  try {
    await step(
      'a guest solves a puzzle in the time the server saw',
      async () => {
        const { status, data } = await guest.attempts(free);
        assert.equal(status, 200, JSON.stringify(data));
        const { id, puzzle, running } = data.attempt;
        assert.ok(running && puzzle.board);
        assert.equal(data.attempt.score, undefined);
        assert.doesNotMatch(JSON.stringify(data), /"(par|solution|target)"/);
        const { created } = stored(id);
        // The clock runs on the server: wait until it has some time to count.
        await waitFor(async () => Date.now() - created > 1200);
        const moves = solution(id);
        const done = await guest.attempts({
          action: 'play',
          id,
          from: 0,
          steps: moves,
          // Nothing a page says about time is listened to.
          active: 1,
          idle: 99999,
          score: 1,
          moves: 999,
          checks: 999,
          solved: true,
        });
        const { state } = done.data;
        assert.deepEqual(
          [state.solved, state.running, state.moves, state.checks],
          [true, false, moves.length, 0],
        );
        const row = stored(id);
        assert.ok(state.score && state.score.total > 1);
        assert.deepEqual(
          (await guest.attempts({ action: 'play', id, from: 0, steps: moves }))
            .data.state.score,
          state.score,
        );
        assert.deepEqual(
          (await guest.attempts({ action: 'open', id })).data.attempt.score,
          state.score,
        );
        assert.equal(
          (await guest.shelf()).results?.[0].best,
          state.score.total,
        );
        assert.deepEqual((await bob.shelf()).results, []);
        assert.equal(row.active, state.active);
        assert.ok(Math.abs(row.active - (row.solved - row.created)) < 1000);
      },
    );

    await step(
      'an attempt is its own player’s, and its solve must be real',
      async () => {
        const { id } = (await ann.attempts({ ...free, level: 4 })).data.attempt;
        const play = { action: 'play', id, from: 0 };
        const refusals: [
          Promise<{ status: number; data: Answer }>,
          number,
          string,
        ][] = [
          [ann.attempts({ ...play, steps: ['b0:9'] }), 400, 'ATTEMPT_STEP'],
          [bob.attempts({ ...play, steps: [] }), 404, 'ATTEMPT_GONE'],
          [guest.attempts({ ...play, steps: [] }), 404, 'ATTEMPT_GONE'],
          [bob.attempts({ action: 'open', id }), 404, 'ATTEMPT_GONE'],
        ];
        for (const [asked, status, code] of refusals) {
          const answer = await asked;
          assert.deepEqual([answer.status, answer.data.code], [status, code]);
        }
        const elsewhere = await ann.attempts(
          { ...play, steps: solution(id) },
          { origin: 'https://elsewhere.example' },
        );
        assert.ok(elsewhere.status >= 400);
        assert.equal(stored(id).seq, 0);
        const nonsense = await ann.attempts({ action: 'win', id });
        assert.equal(nonsense.status, 400);
      },
    );

    await step(
      'an attempt open in two places goes on in the last one',
      async () => {
        const phone = browser('phone');
        phone.signIn(token);
        const { id } = (await ann.attempts({ ...free, pattern: 'lab' })).data
          .attempt;
        const [first, second] = solution(id);
        const play = { action: 'play', id };
        await ann.attempts({ ...play, from: 0, steps: [first] });
        const opened = (await phone.attempts({ action: 'open', id })).data;
        assert.deepEqual(opened.attempt.steps, [first]);
        assert.equal(opened.attempt.running, false);
        const late = await ann.attempts({ ...play, from: 1, steps: [second] });
        assert.deepEqual(
          [late.status, late.data.code],
          [409, 'ATTEMPT_ELSEWHERE'],
        );
        await phone.attempts({ ...play, from: 1, steps: [], run: true });
        const on = await phone.attempts({
          ...play,
          from: 1,
          steps: [second],
          run: false,
          leave: true,
        });
        assert.deepEqual([on.data.state.seq, on.data.state.moves], [2, 2]);
        const left = (await ann.shelf()).unfinished;
        const lab = left.find((row) => row.pattern === 'lab');
        assert.equal(lab?.active, on.data.state.active);
      },
    );

    await step(
      'a guest’s campaign goes with them when they sign in',
      async () => {
        const level = (stage: number) =>
          guest.attempts({
            action: 'start',
            source: 'campaign',
            pattern: 'board',
            stage,
          });
        const locked = await level(2);
        assert.equal(locked.status, 400);
        assert.match(locked.data.error, /Solve the level before/);
        const { id } = (await level(1)).data.attempt;
        await guest.attempts({
          action: 'play',
          id,
          from: 0,
          steps: solution(id),
        });
        const save = await guest.saves({ action: 'save', attempt: id });
        assert.equal(save.status, 401);
        guest.signIn(token);
        assert.equal((await guest.shelf()).unclaimed, true);
        assert.equal((await guest.attempts({ action: 'claim' })).status, 200);
        assert.equal(guest.cookies.size, 0);
        const { campaign, signedIn, unclaimed } = await ann.shelf();
        assert.deepEqual([signedIn, unclaimed], [true, false]);
        assert.deepEqual(campaign[0].solved, [1]);
        assert.equal((await level(2)).status, 200);
        // What was played as a guest can be saved now.
        assert.equal(
          (await guest.saves({ action: 'save', attempt: id })).data.saved,
          true,
        );
      },
    );

    await step('saved puzzles are private and count once', async () => {
      const [kept] = (await ann.shelf()).saved;
      const again = (
        await ann.attempts({ action: 'start', source: 'saved', save: kept.id })
      ).data.attempt;
      assert.equal(again.saved, true);
      await ann.saves({ action: 'save', attempt: again.id });
      assert.equal((await ann.shelf()).saved.length, 1);
      assert.deepEqual((await bob.shelf()).saved, []);
      const peek = await bob.attempts({
        action: 'start',
        source: 'saved',
        save: kept.id,
      });
      assert.equal(peek.status, 404);
      await bob.saves({ action: 'remove', save: kept.id });
      assert.equal((await ann.shelf()).saved.length, 1);
      await ann.saves({ action: 'remove', attempt: again.id });
      assert.deepEqual((await ann.shelf()).saved, []);
    });

    await step(
      'conceding is the one way to a solution, and only one’s own',
      async () => {
        const { attempt } = (await ann.attempts({ ...free, level: 2 })).data;
        const { id } = attempt;
        const peek = await bob.attempts({ action: 'concede', id });
        assert.deepEqual([peek.status, peek.data.answer], [404, undefined]);
        assert.equal(stored(id).conceded, null);
        const first = await ann.attempts({ action: 'concede', id });
        assert.equal(first.status, 200, JSON.stringify(first.data));
        assert.deepEqual(
          [first.data.state.conceded, first.data.state.solved],
          [true, false],
        );
        assert.deepEqual(first.data.answer!.solution, solution(id));
        const when = stored(id).conceded;
        const again = await ann.attempts({ action: 'concede', id });
        assert.deepEqual(again, first);
        assert.equal(stored(id).conceded, when);
        const back = await ann.attempts({ action: 'open', id });
        assert.equal(back.data.attempt.conceded, true);
        assert.doesNotMatch(
          JSON.stringify([back.data, await ann.shelf()]),
          /"(solution|answer|par)"/,
        );
      },
    );

    await step('a game switched off is not offered or opened', async () => {
      await setSwitch(base, 'rite.lab', 'off');
      try {
        const { data } = await ann.call('/api/puzzles');
        const { games } = data as unknown as {
          games: { pattern: string; levels: number[] }[];
        };
        assert.deepEqual(
          games.map((game) => game.pattern),
          ['board', 'grid'],
        );
        const shut = await ann.attempts({ ...free, pattern: 'lab' });
        assert.equal(shut.status, 400);
        assert.match(shut.data.error, /not available right now/);
        const shelf = await ann.shelf();
        assert.ok(shelf.unfinished.every((row) => row.pattern !== 'lab'));
      } finally {
        await resetSwitch(base, 'rite.lab');
      }
      const back = (await ann.shelf()).unfinished;
      assert.ok(back.some((row) => row.pattern === 'lab'));
    });

    await step(
      'a game with four levels is offered with them, and refuses the others',
      async () => {
        const wanted = { ...free, pattern: 'souls', level: 1 };
        const off = await ann.attempts(wanted);
        assert.equal(off.status, 400);
        assert.match(off.data.error, /not available right now/);
        await setSwitch(base, 'puzzle.souls', 'on');
        try {
          const { data } = await ann.call('/api/puzzles');
          const { games } = data as unknown as {
            games: { pattern: string; levels: number[] }[];
          };
          assert.deepEqual(games.at(-1), {
            pattern: 'souls',
            levels: [1, 2, 3, 4],
          });
          const locked = await ann.attempts({ ...wanted, level: 5 });
          assert.equal(locked.status, 400);
          assert.match(locked.data.error, /Lost Souls has no level 5 yet/);
          for (const level of [1, 4]) {
            const opened = await ann.attempts({ ...wanted, level });
            assert.equal(opened.status, 200, JSON.stringify(opened.data));
            const { attempt } = opened.data;
            assert.deepEqual(
              [attempt.pattern, attempt.level],
              ['souls', level],
            );
            assert.doesNotMatch(JSON.stringify(opened.data), /"answer"/);
            const puzzle = JSON.parse(stored(attempt.id).puzzle) as RoomPuzzle;
            const start = startPosition(openPuzzle(puzzle));
            const steps = solutionFrom(puzzle, start);
            const solve = { action: 'play', id: attempt.id, from: 0, steps };
            const { state } = (await ann.attempts(solve)).data;
            assert.deepEqual(
              [state.solved, state.checks, state.score?.effort],
              [true, 0, 50_000],
            );
          }
        } finally {
          await resetSwitch(base, 'puzzle.souls');
        }
      },
    );

    await step(
      'new settings make new puzzles and leave the old ones be',
      async () => {
        const before = (
          await ann.attempts({ ...free, seed: 'fixed', level: 2 })
        ).data.attempt;
        // Every new board of level 2 now takes the fewest moves it may.
        const settings = structuredClone(DEFAULT_GENERATION);
        const { board } = settings.levels[2];
        board.maxMoves = board.minMoves;
        const publish = (revision: number, next = settings) =>
          bob.call(
            '/api/admin/puzzles',
            { action: 'save', revision, settings: next },
            adminHeaders(),
          );
        const published = await publish(before.revision);
        assert.equal(published.status, 200, JSON.stringify(published.data));
        assert.equal((await publish(before.revision)).status, 400);
        const fresh = (await ann.attempts({ ...free, seed: 'fresh', level: 2 }))
          .data.attempt;
        assert.ok(fresh.revision > before.revision);
        assert.equal(solution(fresh.id).length, board.minMoves);
        const link = (
          await bob.attempts({
            ...free,
            seed: 'fixed',
            level: 2,
            revision: before.revision,
          })
        ).data.attempt;
        assert.deepEqual(link.puzzle, before.puzzle);
      },
    );
    await step(
      'a friend opens and answers a challenge, a stranger cannot receive it',
      async () => {
        const first = (await ann.attempts({ ...free, seed: 'challenge-board' }))
          .data.attempt;
        const solve = (who: typeof ann, id: string) =>
          who.attempts({ action: 'play', id, from: 0, steps: solution(id) });
        const original = (await solve(ann, first.id)).data.state.score!;
        makeAccount('stranger');
        d1(
          `INSERT INTO friendships(requester,addressee,status,created,updated) VALUES ('${run}-ann','${run}-bob','accepted',0,0)`,
        );
        const send = (name: string) =>
          ann.attempts({
            action: 'send',
            attempt: first.id,
            friends: [run + '-' + name],
          });
        assert.equal((await send('stranger')).status, 403);
        assert.equal((await send('bob')).status, 200);
        assert.equal((await send('bob')).status, 200);
        const rows = (await bob.shelf()).challenges!;
        assert.equal(rows.length, 1);
        assert.equal(rows[0].target, original.total);
        const opened = (
          await bob.attempts({
            action: 'start',
            source: 'challenge',
            challenge: rows[0].id,
          })
        ).data.attempt;
        assert.deepEqual(opened.puzzle, first.puzzle);
        const score = (await solve(bob, opened.id)).data.state.score!;
        for (const who of [ann, bob])
          assert.equal((await who.shelf()).challenges?.[0].result, score.total);
      },
    );
    await step(
      'the Leaderboard and the results agree, and conceding adds to Conceded alone',
      async () => {
        const ranked = async (metric: string, level = 1) =>
          (
            (
              await ann.call(
                `/api/puzzles/attempts?ranks&pattern=board&metric=${metric}&level=${level}`,
              )
            ).data as unknown as RankList
          ).rows.map(({ value, place, mine }) => ({ value, place, mine }));
        const board = async () => ({
          best: await ranked('best'),
          fastest: await ranked('fastest'),
          total: await ranked('total'),
        });
        const mine = async () =>
          (await ann.shelf()).results!.find(
            (row) => row.pattern === 'board' && row.level === 1,
          )!;
        const [before, own] = [await board(), await mine()];
        const at = (rows: { value: number; mine: number }[]) =>
          rows.find((row) => row.mine)?.value;
        // The player's own results also hold what they solved before signing
        // in; the Leaderboard does not.
        const sums = (more = '') =>
          d1(
            `SELECT MAX(total) best,MIN(COALESCE(score_ms,active)) fastest,SUM(total) total FROM puzzle_attempts WHERE account='${run}-ann' AND pattern='board' AND level=1 AND source IN ('free','challenge','saved') AND replay=0 AND solved IS NOT NULL AND ref IS NOT 'practice'${more}`,
          )[0].results[0] as Record<'best' | 'fastest' | 'total', number>;
        const { best, fastest, total } = sums(' AND guest_solve IS NULL');
        assert.deepEqual(
          [at(before.best), at(before.fastest), at(before.total)],
          [best, fastest, total],
        );
        const all = sums();
        assert.deepEqual(
          [own.best, own.fastest, own.total],
          [all.best, all.fastest, all.total],
        );
        // An app that was open before still asks for these.
        for (const old of ['average', 'time'])
          assert.ok(Array.isArray(await ranked(old)));
        const add = (id: string, columns: string, who = 'ann') =>
          d1(
            `INSERT INTO puzzle_attempts(id,account,source,pattern,level,seed,revision,board_key,puzzle,holder,created,updated,${columns.split('=')[0]}) VALUES('${run}-${id}','${run}-${who}','free','board',1,'s',0,'${run}-${id}','{}','p',0,0,${columns.split('=')[1]})`,
          );
        add('conceded', 'conceded=1');
        add('replay', 'replay,solved,total,active=1,1,99999,1');
        add('campaign', "ref,solved,total,active='1',1,99999,1");
        d1(
          `UPDATE puzzle_attempts SET source='campaign' WHERE id='${run}-campaign'`,
        );
        add('practice', "ref,solved,total,active='practice',1,99999,1");
        assert.deepEqual(await board(), before);
        assert.deepEqual(await mine(), {
          ...own,
          conceded: (own.conceded ?? 0) + 1,
        });
        // Two equal scores at a level of their own: the first to reach it leads.
        for (const [who, solved] of [
          ['bob', 20],
          ['ann', 10],
        ] as const) {
          add('tie-' + who, `solved,total,active=${solved},500,1000`, who);
          d1(`UPDATE puzzle_attempts SET level=9 WHERE id='${run}-tie-${who}'`);
        }
        for (const metric of ['best', 'fastest', 'total'])
          assert.deepEqual(
            (await ranked(metric, 9)).map((row) => [row.place, row.mine]),
            [
              [1, 1],
              [1, 0],
            ],
          );
      },
    );
    await step(
      'Spellcaster is off until its switch is on, keeps its words from place to place, and is scored and sent to a friend like the others',
      async () => {
        const wanted = { ...free, pattern: 'spell', seed: 'spell-room' };
        for (const start of [
          wanted,
          { ...wanted, source: 'table' },
          { action: 'start', source: 'campaign', pattern: 'spell', stage: 1 },
        ]) {
          const off = await ann.attempts(start);
          assert.equal(off.status, 400);
          assert.match(off.data.error, /not available right now/);
        }
        await setSwitch(base, 'puzzle.spell', 'on');
        try {
          const { attempt } = (await ann.attempts(wanted)).data;
          const { id } = attempt;
          const { words, extras } = (
            JSON.parse(stored(id).puzzle) as SpellPuzzle
          ).answer;
          const play = (steps: string[], from = 0) =>
            ann.attempts({ action: 'play', id, from, steps });
          const cast = [words[0], extras[0], words[1]];
          await play(cast);
          // Another device finds two words and the extra one.
          const back = await ann.attempts({
            action: 'open',
            id,
            holder: 'phone',
          });
          assert.deepEqual(back.data.attempt.steps, cast);
          assert.doesNotMatch(
            JSON.stringify([back.data, await ann.shelf()]),
            new RegExp(`"(answer|${words.slice(2).join('|')})"`),
          );
          const solved = await ann.attempts({
            action: 'play',
            id,
            holder: 'phone',
            run: true,
            from: cast.length,
            steps: words.slice(2),
          });
          assert.equal(solved.status, 200, JSON.stringify(solved.data));
          const { state } = solved.data;
          assert.deepEqual(
            [state.solved, state.moves, state.checks, state.score?.extras],
            [true, words.length, 1, 250],
          );
          const { rows } = (
            await ann.call(
              '/api/puzzles/attempts?ranks&pattern=spell&metric=best&level=1',
            )
          ).data as unknown as RankList;
          const mine = rows.find((row) => row.mine);
          assert.equal(mine?.value, state.score!.total);
          const friends = [`${run}-bob`];
          const sent = await ann.attempts({
            action: 'send',
            attempt: id,
            friends,
          });
          assert.equal(sent.status, 200, JSON.stringify(sent.data));
          const { id: challenge } = (await bob.shelf()).challenges!.find(
            (row) => row.pattern === 'spell',
          )!;
          const opened = (
            await bob.attempts({
              action: 'start',
              source: 'challenge',
              challenge,
            })
          ).data.attempt;
          const shown = ({ letters, slots, verse } = opened.puzzle.spell!) => ({
            letters,
            slots,
            verse,
          });
          assert.deepEqual(shown(), shown(attempt.puzzle.spell));
        } finally {
          await resetSwitch(base, 'puzzle.spell');
        }
      },
    );
    await step(
      'the Global list follows live visibility and blocks',
      async () => {
        d1(`UPDATE accounts SET handle='rank-${run}' WHERE id='${run}-ann'`);
        const visible = async () =>
          JSON.stringify(
            (
              await bob.call(
                '/api/puzzles/attempts?ranks&pattern=board&players=everyone',
              )
            ).data,
          ).includes('rank-' + run);
        assert.equal(await visible(), false);
        d1(
          `INSERT INTO account_settings(account,stats_visibility) VALUES ('${run}-ann','public') ON CONFLICT(account) DO UPDATE SET stats_visibility='public'`,
        );
        assert.equal(await visible(), true);
        d1(
          `UPDATE friendships SET status='blocked' WHERE requester='${run}-ann'`,
        );
        assert.equal(await visible(), false);
      },
    );
  } finally {
    d1(`DELETE FROM accounts WHERE id LIKE '${run}-%';`);
  }
});
