// A real table the server runs, with Online Play, whose players can agree to
// the AI Storyteller reading public claims: every seat signed in to an
// account in the test unless told otherwise, and the switch for it on.
import { standardLobby, seatId } from '../lib/game/storyteller/fixture.ts';
import { SQUARE } from '../lib/game/online/access.ts';
import type { PublicClaim } from '../lib/game/online/claims.ts';
import type { TextAck, TextDelivery } from '../lib/game/online/text.ts';
import { newOnline, uuid, type Command } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { actorFor, openTable, type TestSocket } from './real-table.ts';

export const accountOf = (n: number) => 'account-' + n;

export async function readingTable(
  options: {
    seats?: number;
    /** Seats nobody is signed in on. */
    guests?: readonly number[];
    /** Seats signed in to an account that is not in the test. */
    outside?: readonly number[];
    /** The public claims switch; on unless told otherwise. */
    reads?: 'on' | 'off';
    /** A name for each seat. */
    name?: (seat: number) => string;
  } = {},
) {
  const count = options.seats ?? 8;
  const seats = Array.from({ length: count }, (_, i) => i + 1);
  const lobby = standardLobby(count, 1, options.name, accountOf(1));
  lobby.online = newOnline();
  const t = await openTable(lobby);
  const code = lobby.code;
  const run = (sql: string, ...values: (string | number | null)[]) =>
    t.db
      .prepare(sql)
      .bind(...values)
      .run();
  for (const n of seats.filter((n) => !options.guests?.includes(n))) {
    const account = accountOf(n);
    await run(
      'INSERT INTO accounts (id,name,email,created) VALUES (?,?,?,0)',
      account,
      account,
      account + '@example.invalid',
    );
    await run(
      'INSERT INTO account_seats (id,account,code,player,host) VALUES (?,?,?,?,0)',
      `${code}:${seatId(n)}`,
      account,
      code,
      seatId(n),
    );
    if (!options.outside?.includes(n))
      await run(
        "INSERT INTO claim_testers (account,granted,granted_by) VALUES (?,0,'test')",
        account,
      );
  }
  const { forgetFlags } = await import('../lib/flags/flags.ts');
  const flip = async (key: string, value: string) => {
    await run(
      "INSERT INTO feature_flags (key,environment,value,updated_by,updated_at) VALUES (?,'local',?,'test',0) ON CONFLICT(key,environment) DO UPDATE SET value=excluded.value",
      key,
      JSON.stringify(value),
    );
    forgetFlags();
  };
  await flip('ai.text', options.reads ?? 'on');
  t.inside.dropSeats();
  const sockets = new Map<number, TestSocket>();
  const socketOf = (n: number) => {
    const open = sockets.get(n);
    if (open && !open.closed) return open;
    const socket = t.connect(seatId(n));
    sockets.set(n, socket);
    return socket;
  };
  const table = {
    ...t,
    code,
    seats,
    run,
    flip,
    socketOf,
    game: () => t.inside.game!,
    director: () => t.inside.meta!.director,
    /** One seat's action over its socket; returns why it was refused, or ''. */
    async act(n: number, command: Command): Promise<string> {
      const reply = (await t.inside.action(
        code,
        actorFor(seatId(n)),
        {
          version: t.inside.meta!.version,
          requestId: uuid(),
          ...command,
        },
        false,
        true,
        'session-' + seatId(n),
      )) as { error?: string };
      return reply.error ?? '';
    },
    /** One seat's answer to the notice its device shows. */
    agree: (n: number, agree = true) =>
      table.act(n, {
        action: 'agreeListening',
        agree,
        transcript: table.game().online!.transcript,
        terms: table.seen(n).online!.listening?.terms,
      }),
    /** The organizer offers it, everybody in `who` agrees, the game starts. */
    async start(who: readonly number[] = seats, offer = true) {
      const refused: string[] = [];
      const step = async (done: Promise<string>) => {
        const error = await done;
        if (error) refused.push(error);
      };
      if (offer)
        await step(
          table.act(1, {
            action: 'automaticListening',
            enabled: true,
          }),
        );
      for (const n of who) await step(table.agree(n));
      await step(table.act(1, { action: 'startAutomatic' }));
      return refused;
    },
    /** Moves the game on by hand to a day phase, as the clock would. */
    async day(phase: 'discovery' | 'discussion' | 'nomination' = 'discussion') {
      const next = structuredClone(table.game());
      next.phase = phase;
      next.day = Math.max(1, next.day);
      next.deadline = Date.now() + 600_000;
      await t.inside.commit(next, undefined, 'test', Date.now());
    },
    /** One seat's words or claim in the Village Square, and the answer. */
    async say(
      n: number,
      what: string | PublicClaim,
      id = uuid(),
    ): Promise<TextAck> {
      const socket = socketOf(n);
      const before = socket.sent.length;
      await t.table.webSocketMessage(
        socket as unknown as WebSocket,
        JSON.stringify({
          type: 'text',
          channel: SQUARE,
          transcript: table.game().online!.transcript,
          id,
          ...(typeof what === 'string' ? { text: what } : { claim: what }),
        }),
      );
      await t.settled();
      const ack = socket.sent
        .slice(before)
        .map((frame) => JSON.parse(frame) as TextAck)
        .find((frame) => frame.type === 'textAck' && frame.id === id);
      if (!ack) throw Error('The table did not answer.');
      return ack;
    },
    /** What seat `n`'s connection was passed from the Village Square. */
    heard: (n: number) =>
      socketOf(n)
        .sent.map((frame) => JSON.parse(frame) as TextDelivery)
        .filter((frame) => frame.type === 'text')
        .map((frame) => frame.message),
    /** What seat `n`'s device shows. */
    seen: (n: number) =>
      view(
        table.game(),
        actorFor(seatId(n)),
        t.inside.meta!.version,
        Date.now(),
      ),
  };
  return table;
}
export type ReadingTable = Awaited<ReturnType<typeof readingTable>>;
