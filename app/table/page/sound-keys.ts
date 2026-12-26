import type { GameView } from '@/lib/game/view';
import type { SoundEvent } from '../../../lib/sound/events.ts';
import { doomedPlayer } from './doomed.ts';
import {
  bannerKey,
  SECOND_STROKE,
  titleMoment,
  type DeathMoment,
  type TitleMoment,
} from './moment-keys.ts';

// Which sounds a change of the table's view asks for. Everything here reads
// the view this device already holds, so a device never sounds an event its
// view does not contain. Table events play on the table's speaker only
// (lib/sound/speaker.ts); private arrivals only vibrate, so that no sound
// tells the room that somebody acted (docs/audio/sfx-events.md).

export type SoundCall = { event: SoundEvent; occurrence?: string };

type SoundView = Pick<
  GameView,
  | 'code'
  | 'gameStartedAt'
  | 'phase'
  | 'day'
  | 'night'
  | 'active'
  | 'ballots'
  | 'messages'
  | 'me'
  | 'host'
  | 'rite'
  | 'nightChoice'
  | 'nightConfirmation'
  | 'dawnAnnouncement'
  | 'declaredDeath'
  | 'execution'
  | 'players'
>;

const gameOf = (game: Pick<GameView, 'code' | 'gameStartedAt'>) =>
  `${game.code}:${game.gameStartedAt ?? 0}`;

/** Public declarations, as the engine words them in the table's feed. */
const DECLARATION = /\bdeclares?\b/i;

/**
 * The table sounds a newly seen view asks for on the speaker: a phase change
 * (or a nomination entering its defense), each new public vote (one sound
 * per change at most), the Doomed plank, a vote's published result, a public declaration, a
 * vigil's solved puzzle and the Rite's completion. Nightfall, dawn and
 * deaths play with their moments instead (`titleSound`, `deathSounds`).
 */
export function tableChangeSounds(
  before: SoundView,
  after: SoundView,
): SoundCall[] {
  const sounds: SoundCall[] = [];
  const banner = bannerKey(after);
  // Nightfall and dawn have their own cue with the change of sky.
  if (
    banner &&
    banner !== bannerKey(before) &&
    titleMoment(after)?.key === titleMoment(before)?.key
  )
    sounds.push({
      event: after.phase === 'defense' ? 'nomination.open' : 'phase.change',
      occurrence: banner,
    });
  if (
    after.active &&
    before.active?.id === after.active.id &&
    Object.keys(after.active.votes).length >
      Object.keys(before.active.votes).length
  )
    sounds.push({ event: 'vote.cast.public' });
  // The plank slams onto a picture that did not carry it before.
  const doomed = doomedPlayer(after);
  if (doomed && doomed !== doomedPlayer(before))
    sounds.push({ event: 'plank.slam' });
  const result = after.ballots.at(-1);
  if (result && !before.ballots.some((b) => b.id === result.id))
    sounds.push({
      event: 'ballot.result',
      occurrence: `${gameOf(after)}:${result.id}`,
    });
  const known = new Set(before.messages.map((m) => m.id));
  const declaration = after.messages.find(
    (m) =>
      !known.has(m.id) &&
      m.to === 'all' &&
      m.kind === 'info' &&
      DECLARATION.test(m.text),
  );
  if (declaration)
    sounds.push({
      event: 'declaration.publish',
      occurrence: `${after.code}:${declaration.id}`,
    });
  sounds.push(...riteSounds(before.rite, after.rite, after.code));
  return sounds;
}

function riteSounds(
  before: GameView['rite'],
  after: GameView['rite'],
  code: string,
): SoundCall[] {
  if (!after?.host || !before?.host || after.epoch !== before.epoch) return [];
  // The Rite's completion is the cue; the vigil that completed it does not
  // stack its own.
  if (after.status === 'complete' && before.status !== 'complete')
    return [{ event: 'rite.complete', occurrence: `${code}:${after.epoch}` }];
  const done = new Set(
    before.squads.filter((s) => s.completeNight).map((s) => s.id),
  );
  const solved = after.squads.find((s) => s.completeNight && !done.has(s.id));
  return solved
    ? [
        {
          event: 'puzzle.solved',
          occurrence: `rite-solved:${code}:${after.epoch}:${solved.id}`,
        },
      ]
    : [];
}

/**
 * Whether a newly seen view brings something private to this device: a
 * message to it (the Storyteller's inbox, or a player's own messages and
 * channel), a night prompt for a player, or a player's night choice
 * arriving on the Storyteller's device. These vibrate and never sound.
 */
export function privateArrival(before: SoundView, after: SoundView) {
  const self = after.host ? 'host' : after.me;
  const known = new Set(before.messages.map((m) => m.id));
  const message = after.messages.some(
    (m) =>
      !known.has(m.id) &&
      m.kind !== 'correction' &&
      m.from !== self &&
      (after.host
        ? m.to === 'host'
        : m.to === after.me || m.to.startsWith('channel:')),
  );
  const promptKey = (view: SoundView) =>
    view.nightChoice
      ? `${view.night}:${view.nightChoice.task}:${view.nightChoice.round ?? ''}`
      : '';
  const prompt = !!after.nightChoice && promptKey(after) !== promptKey(before);
  const choice = after.nightConfirmation?.choice;
  const arrived =
    !!choice && choice.id !== before.nightConfirmation?.choice?.id;
  return message || prompt || arrived;
}

/** The countdown a device shows: the night choice window while it runs,
 * otherwise the phase timer. Null while no timer runs (or it is paused). */
export function shownDeadline(
  game: Pick<GameView, 'deadline' | 'nightChoiceDeadline'>,
  at: number,
) {
  return game.nightChoiceDeadline !== null && game.nightChoiceDeadline > at
    ? game.nightChoiceDeadline
    : (game.deadline ?? null);
}

/** Seconds a countdown shows, as the banner's clock does. */
export function countdownSeconds(deadline: number, at: number) {
  return Math.max(0, Math.ceil((deadline - at) / 1000));
}

/** The timer warning sounds once a countdown shows its last 10 seconds. */
export const TIMER_WARNING_SECONDS = 10;

export type CountdownTick = { deadline: number | null; seconds: number };

/**
 * The timer sound two clock ticks in a row ask for: the warning when the
 * same countdown crosses into its last 10 seconds, the expiry when it
 * reaches zero. A countdown first seen already inside its last 10 seconds
 * (a reload, a resume) warns nothing.
 */
export function countdownSound(
  before: CountdownTick | null,
  after: CountdownTick,
  table: string,
): SoundCall | null {
  if (!before || after.deadline === null || before.deadline !== after.deadline)
    return null;
  const occurrence = `${table}:${after.deadline}`;
  if (before.seconds > 0 && after.seconds === 0)
    return { event: 'timer.expire', occurrence };
  if (
    before.seconds > TIMER_WARNING_SECONDS &&
    after.seconds <= TIMER_WARNING_SECONDS
  )
    return { event: 'timer.warning', occurrence };
  return null;
}

/** The cue of a change of sky: the game's start on its first night, nightfall
 * on every later one (night and dusk are one boundary), dawn by day. */
export function titleSound(moment: TitleMoment): SoundEvent {
  if (moment.kind === 'dawn') return 'dawn.announce';
  return moment.number === 1 ? 'game.start' : 'night.start';
}

/**
 * The cues of a death announcement, with when each starts (ms from the
 * announcement's start): the first death's cue at once (its heartbeats lead
 * up to the slam on the first stroke), a lighter slam on the stroke of each
 * further death, and the sound of each red stroke. A declared kill's shot
 * lands with the first stroke.
 */
export function deathSounds(
  moment: DeathMoment,
  strokeAt: (index: number) => number,
): (SoundCall & { at: number })[] {
  const { key, players } = moment;
  const cues = players.flatMap((player, i): (SoundCall & { at: number })[] => {
    const stroke = strokeAt(i);
    return [
      i === 0
        ? { event: 'death.public', occurrence: key, at: 0 }
        : {
            event: 'death.public.second',
            occurrence: `${key}:${player.id}`,
            at: stroke,
          },
      ...[stroke, stroke + SECOND_STROKE].map((at, n) => ({
        event: 'death.stroke' as const,
        occurrence: `${key}:${player.id}:${n}`,
        at,
      })),
    ];
  });
  if (moment.kind === 'declaration')
    cues.push({
      event: 'vigilante.shot',
      occurrence: `${key}:shot`,
      at: strokeAt(0),
    });
  return cues;
}

/**
 * The sound of a table action this device's user just took, once the
 * server has accepted it: the Storyteller's own controls have theirs, a
 * player's own vote has its own, and any other press is a tap. None for a
 * player's action at night, which the room must not hear.
 */
export function actionSound(
  action: string,
  game: Pick<GameView, 'host' | 'phase'>,
): SoundEvent | null {
  if (game.host) {
    if (['pause', 'resume', 'extend'].includes(action))
      return 'host.timer.pause';
    if (['night', 'nightSkip'].includes(action)) return 'host.task.resolve';
    if (
      [
        'assignRole',
        'randomAssign',
        'shuffleRoles',
        'setRoleSet',
        'choosePreset',
      ].includes(action)
    )
      return 'host.role.assign';
    if (
      ['setPlayerStatus', 'edit', 'overridePhase', 'correctVote'].includes(
        action,
      )
    )
      return 'host.override';
    return 'ui.tap';
  }
  if (game.phase === 'night') return null;
  return action === 'vote' ? 'vote.cast.self' : 'ui.tap';
}
