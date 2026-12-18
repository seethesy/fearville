import type { Actor, Command, Game } from '../types.ts';
import type { CommsContext } from './access.ts';

// Commands that change who is where in an Online Play table. They are not
// game decisions: they take no rewind snapshot, never enter the decision
// history or a recap, and apply to the table as it is now.

type Handler = (
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
  context: CommsContext,
) => string;

const HANDLERS: Record<string, Handler> = {};

export const isOnlineAction = (action: unknown): action is string =>
  typeof action === 'string' && Object.hasOwn(HANDLERS, action);

/**
 * Run an Online Play command, or return undefined for any other. The
 * table attaches `comms` (the connection, account mute and blocks) to the
 * command itself; a client cannot supply it.
 */
export function onlineCommand(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string | undefined {
  if (!isOnlineAction(c.action)) return undefined;
  if (!g.online) throw Error('Online Play is off at this table.');
  return HANDLERS[c.action](
    g,
    actor,
    c,
    now,
    (c.comms as CommsContext | undefined) ?? {},
  );
}
