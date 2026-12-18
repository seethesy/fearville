// What the table screen shows while an action waits for its ack.
// Pending state is per control key, not one flag for the whole screen, and a
// player's own vote or nomination is shown as cast until the ack arrives.
// The socket client still sends one action at a time (lib/game/socket-client.ts).
import type { Control } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';

type Payload = Record<string, unknown>;

// Storyteller commands that name the one seat they change. The server applies
// them to the latest state (lib/game/concurrency.ts), so different seats never
// conflict with each other or with a phase control.
const hostSeatActions = new Set(['edit', 'setPlayerStatus', 'assignRole']);

// Player commands that answer the same question share a key.
const playerGroups: Record<string, string> = {
  claimSeat: 'seat',
  leaveSeat: 'seat',
  bodyguardAccept: 'bodyguard',
  bodyguardDecline: 'bodyguard',
};

/**
 * The key an action is pending under. Two actions with the same key would
 * conflict on the server, so while one is in flight the other is disabled.
 * Every other Storyteller action (phase changes, timers, night tasks…) carries
 * the current phase and the first one to land would invalidate the rest, so
 * they share the `host` key and serialize visibly.
 */
export function pendingKey(
  action: string,
  payload: Payload,
  host: boolean,
): string {
  if (host)
    return hostSeatActions.has(action)
      ? `${action}:${typeof payload.player === 'string' ? payload.player : ''}`
      : 'host';
  return playerGroups[action] ?? action;
}

/** The values a control would send untouched (its fields' defaults). */
export function controlValues(
  control: Control,
): Record<string, string | number | boolean> {
  return Object.fromEntries(
    control.fields.map((field) => [field.key, field.value ?? '']),
  );
}

export type PendingActions = ReadonlyMap<string, string>;

/**
 * `sending`: this control's own action is in flight (pressed look, spinner).
 * `blocked`: a conflicting action is in flight (disabled).
 * `done`: this control's action has just been acknowledged; its button shows
 * Done for a moment before its dialog closes (`done` holds those actions).
 * Otherwise `idle`. A just-done action never blocks a different one.
 */
export function pendingState(
  pending: PendingActions,
  key: string,
  action: string,
  done: PendingActions = new Map(),
): 'sending' | 'blocked' | 'done' | 'idle' {
  const inFlight = pending.get(key);
  if (inFlight === undefined) return done.get(key) === action ? 'done' : 'idle';
  return inFlight === action ? 'sending' : 'blocked';
}

/** A player's own vote or nomination, shown as cast before its ack. */
export type Prediction =
  | {
      id: number;
      action: 'vote';
      me: string;
      ballot: string;
      yes: boolean | null;
    }
  | { id: number; action: 'nominate'; me: string; target: string };

function ballotChoice(value: unknown): boolean | null | undefined {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  if (value === null || value === 'null') return null;
  return undefined;
}

/**
 * The prediction for a player's own vote or nomination, or null for any other
 * action. The Storyteller and sandbox points of view are never predicted: they
 * act for other seats.
 */
export function predictOwn(
  game: GameView,
  action: string,
  payload: Payload,
  id: number,
): Prediction | null {
  if (game.host || game.sandboxHost || game.observer) return null;
  if (action === 'vote') {
    const yes = ballotChoice(payload.yes);
    const ballot =
      typeof payload.ballot === 'string' ? payload.ballot : game.active?.id;
    if (yes === undefined || !ballot || ballot !== game.active?.id) return null;
    return { id, action, me: game.me, ballot, yes };
  }
  if (
    action === 'nominate' &&
    typeof payload.target === 'string' &&
    payload.target
  )
    return { id, action, me: game.me, target: payload.target };
  return null;
}

/**
 * The view with pending predictions applied. A prediction for a ballot or
 * phase that has since moved on is ignored; one the server view already
 * includes changes nothing.
 */
export function withPredictions(
  game: GameView,
  predictions: readonly Prediction[],
): GameView {
  let view = game;
  for (const p of predictions) {
    if (p.me !== view.me) continue;
    if (p.action === 'vote') {
      const active = view.active;
      if (!active || active.id !== p.ballot || view.phase !== 'voting')
        continue;
      view = {
        ...view,
        active: {
          ...active,
          myVote: p.yes,
          myVoteSubmitted: true,
          votes: { ...active.votes, [p.me]: p.yes },
        },
      };
    } else {
      if (view.phase !== 'nomination') continue;
      view = {
        ...view,
        players: view.players.map((player) =>
          player.id === p.target
            ? { ...player, nominated: true }
            : player.id === p.me
              ? { ...player, hasNominated: true }
              : player,
        ),
      };
    }
  }
  return view;
}
