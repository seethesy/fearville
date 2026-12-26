import { UserError } from '../http/response.ts';
import type { GameView } from './view.ts';
import type { Command } from './types.ts';
import type { DeltaOp } from './view-delta.ts';
export type ActionEnvelope = { type: 'action'; id: string; command: Command };
export type ActionAck = {
  type: 'ack';
  id: string;
  ok: boolean;
  error?: string;
  status?: number;
  summary?: string;
  version?: number;
  serverNow?: number;
  committedAt?: number;
  /** The action's reply. Absent when a command that is not a preview set `viewByPush`. */
  data?: Record<string, unknown>;
};
export function actionID(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{1,99}$/.test(value);
}
export function normalizeCommand(value: unknown): Command {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new UserError('Choose an action.');
  const command = { ...value } as Command;
  if (typeof command.action !== 'string')
    throw new UserError('Choose an action.');
  if (
    ['vote', 'correctVote', 'fillVotes'].includes(command.action) &&
    typeof command.yes === 'string'
  ) {
    if (!['true', 'false', 'null'].includes(command.yes))
      throw new UserError('Choose yes, no, or abstain.');
    command.yes = command.yes === 'null' ? null : command.yes === 'true';
  }
  return command;
}
export const TABLE_API_VERSION = 1;
export type ViewEnvelope = {
  type: 'view';
  version: number;
  serverNow: number;
  data: GameView;
  cause?: string;
  committedAt?: number;
};
export function viewContent(data: GameView) {
  const { version: _version, serverNow: _serverNow, ...content } = data;
  return JSON.stringify(content);
}
export function parseViewEnvelope(
  raw: string,
  code: string,
  me: string,
): ViewEnvelope | null {
  try {
    const value = JSON.parse(raw) as ViewEnvelope;
    if (
      value.type !== 'view' ||
      !Number.isInteger(value.version) ||
      !Number.isFinite(value.serverNow) ||
      value.data?.code !== code ||
      value.data?.me !== me ||
      value.data.version !== value.version ||
      value.data.serverNow !== value.serverNow
    )
      return null;
    return value;
  } catch {
    return null;
  }
}
/**
 * The change from the view this socket last received (`base`) to
 * `version`, sent to clients that connect with `deltas=1`. Full views still
 * arrive on connect, `hello`, and whenever the change would not be smaller.
 */
export type DeltaEnvelope = {
  type: 'delta';
  version: number;
  base: number;
  serverNow: number;
  ops: DeltaOp[];
  cause?: string;
  committedAt?: number;
};
export function parseDeltaEnvelope(raw: string): DeltaEnvelope | null {
  try {
    const value = JSON.parse(raw) as DeltaEnvelope;
    if (
      value.type !== 'delta' ||
      !Number.isInteger(value.version) ||
      !Number.isInteger(value.base) ||
      !Number.isFinite(value.serverNow) ||
      !Array.isArray(value.ops)
    )
      return null;
    return value;
  } catch {
    return null;
  }
}
