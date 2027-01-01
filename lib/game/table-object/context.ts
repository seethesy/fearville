import type { Actor } from '../types';
import { GameTable } from './host.ts';
/**
 * How long a seat's credential lasts. After this time without a change the
 * table checks again that the pages still connected hold theirs.
 */
export const TABLE_RETENTION = 30 * 24 * 60 * 60 * 1000;
export type SocketSeat = {
  code?: string;
  actor: Actor;
  viewer: Actor;
  sandboxHost: boolean;
  hash?: string;
  /** The client applies `delta` frames. */
  deltas?: boolean;
  /**
   * This connection's own id, made when it is accepted. An Online Play
   * house visit belongs to one connection, never to a seat's other tabs.
   */
  session?: string;
};
export type TableContext = {
  game: GameTable['game'];
  parts: GameTable['parts'];
  presence: GameTable['presence'];
  meta: GameTable['meta'];
  schedule: GameTable['schedule'];
  publish: GameTable['publish'];
  importD1: GameTable['importD1'];
  flushProjection: GameTable['flushProjection'];
  destroy: GameTable['destroy'];
  authenticate: GameTable['authenticate'];
  seats: GameTable['seats'];
  seatEpoch: GameTable['seatEpoch'];
  dropSeats: GameTable['dropSeats'];
  tableFacts: GameTable['tableFacts'];
  hiddenFor: GameTable['hiddenFor'];
  flushEffects: GameTable['flushEffects'];
  settling: GameTable['settling'];
  d1PartsUnknown: GameTable['d1PartsUnknown'];
  background: GameTable['background'];
  limiter: GameTable['limiter'];
  readLimiter: GameTable['readLimiter'];
  textLimiter: GameTable['textLimiter'];
  voiceLimiter: GameTable['voiceLimiter'];
  voice: GameTable['voice'];
  flushVoice: GameTable['flushVoice'];
  sentViews: GameTable['sentViews'];
  settleLater: GameTable['settleLater'];
  ctx: DurableObjectState;
  queue: GameTable['queue'];
  texts: GameTable['texts'];
  houseRelay: GameTable['houseRelay'];
  signals: GameTable['signals'];
  influence: GameTable['influence'];
  current: GameTable['current'];
  actionReply: GameTable['actionReply'];
  commit: GameTable['commit'];
  direct: GameTable['direct'];
  viewer: GameTable['viewer'];
  remember: GameTable['remember'];
  pushes: GameTable['pushes'];
  broadcast: GameTable['broadcast'];
  action: GameTable['action'];
  acknowledge: GameTable['acknowledge'];
};
