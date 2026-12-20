'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { Moon, Sun } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import { TableDawn } from '@/components/table-dawn';
import { PlayerAvatar } from '@/components/player-avatar';
import { useMoment, useReducedMotion } from '@/hooks/use-motion';
import { useVoteResultPlaying } from './vote-result.tsx';
import { playSound, type SoundHandle } from '@/components/hub/sound';
import { isTableSpeaker } from '@/lib/sound/speaker';
import { deathSounds, titleSound, type SoundCall } from './sound-keys.ts';
import {
  MOTION,
  catchingUp,
  markMomentSeen,
  momentSeen,
  motionSwitchedOff,
} from '@/lib/motion';
import {
  bannerKey,
  deathLength,
  deathMoment,
  newestCorrection,
  strokeAt,
  titleMoment,
  type DeathMoment,
  type TitleMoment,
} from './moment-keys.ts';

/**
 * Whether the view on screen came with a Storyteller's rewind: its newest
 * correction message is newer than the last view's. True for that whole
 * view version, so the moments it changes are skipped, not played.
 */
export function useRewound(game: GameView) {
  const newest = newestCorrection(game);
  const [seen, setSeen] = useState({
    newest,
    version: game.version,
    rewound: false,
  });
  if (seen.version === game.version) return seen.rewound;
  const next = {
    newest: Math.max(newest, seen.newest),
    version: game.version,
    rewound: newest > seen.newest,
  };
  setSeen(next);
  return next.rewound;
}

/**
 * A moment that plays once per event (useMoment), skipped when its event
 * arrives with a rewind. `starting` is true from the render that brings a
 * new event until it plays, so what waits for it (the dawn dialog) never
 * opens for a frame in between.
 */
function usePhaseMoment(key: string | null, rewound: boolean) {
  const [initial] = useState(key);
  // Declared before useMoment, so the key is marked seen before it looks.
  useEffect(() => {
    if (rewound && key) markMomentSeen(key);
  }, [rewound, key]);
  const [playing, end] = useMoment(key);
  const starting =
    !!key &&
    key !== initial &&
    !rewound &&
    !catchingUp() &&
    !momentSeen(key) &&
    !motionSwitchedOff();
  // A moment whose event is no longer on screen stops.
  useEffect(() => {
    if (playing && playing !== key) end();
  }, [playing, key, end]);
  return {
    playing: playing && playing === key ? playing : null,
    end,
    starting,
  };
}

/**
 * The phase banner's title change, for every phase but the night and dawn
 * (they have the title card): while it plays, the title it replaces, to
 * leave as a ghost. The new phase renders at once; under Reduce motion
 * nothing plays.
 */
export function useBannerChange(game: GameView, title: string) {
  const rewound = useRewound(game);
  const reduced = useReducedMotion();
  const [shown, setShown] = useState({ title, previous: '' });
  if (shown.title !== title) setShown({ title, previous: shown.title });
  const change = usePhaseMoment(bannerKey(game), rewound);
  const { playing, end } = change;
  useEffect(() => {
    if (!playing) return;
    if (reduced) {
      end();
      return;
    }
    const done = setTimeout(end, MOTION.banner);
    return () => clearTimeout(done);
  }, [playing, reduced, end]);
  const key = playing ?? (change.starting ? bannerKey(game) : null);
  if (!key || reduced || !shown.previous || shown.previous === title)
    return null;
  return { key, from: shown.previous };
}

/** Escape skips a moment, and never reaches a dialog under it. */
function useSkipKey(skip: () => void) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      skip();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [skip]);
}

/**
 * The table's phase-change moments, in order on each device: at dawn the
 * title card, then the death announcement, then the screen the phase shows
 * (the dawn dialog); after an execution (and the vote count, while it
 * still plays here) its announcement, then the
 * nightfall card if the night has begun. Each plays once per event; a
 * device that loads into a phase, a reconnect and a rewind show the end
 * state.
 */
export function TableMoments({ game }: { game: GameView }) {
  const rewound = useRewound(game);
  const reduced = useReducedMotion();
  const speaker = isTableSpeaker(game);
  const title = titleMoment(game);
  const death = deathMoment(game);
  const card = usePhaseMoment(title?.key ?? null, rewound);
  const announcement = usePhaseMoment(death?.key ?? null, rewound);
  // An execution happened before the night it leads into; dawn's card
  // comes before the deaths it announces.
  const deathFirst = death?.kind === 'execution';
  const showCard = !!card.playing && !(deathFirst && announcement.playing);
  // An execution's announcement waits for the vote count on this device.
  const counting = useVoteResultPlaying();
  const showDeath =
    !!announcement.playing &&
    !(card.playing && !deathFirst) &&
    !(deathFirst && counting);
  const busy =
    !!card.playing ||
    card.starting ||
    !!announcement.playing ||
    announcement.starting;
  return (
    <>
      {showCard && title && (
        <TitleCard
          moment={title}
          reduced={reduced}
          speaker={speaker}
          onEnd={card.end}
        />
      )}
      {showDeath && death && (
        <DeathAnnouncement
          moment={death}
          reduced={reduced}
          speaker={speaker}
          onEnd={announcement.end}
        />
      )}
      <TableDawn game={game} held={busy} />
    </>
  );
}

/**
 * The sound of a moment, on the table's speaker: it starts as the moment
 * does, once for its event, and plays on under Reduce motion, where the
 * moment shows still or not at all. Returns the skip: a tap or Escape stops
 * every sound the moment started (and any still to come) with a short fade.
 */
function useMomentSound(
  speaker: boolean,
  sounds: () => (SoundCall & { at: number })[],
) {
  const handles = useRef<SoundHandle[]>([]);
  const timers = useRef<number[]>([]);
  const list = useRef(sounds);
  useEffect(() => {
    if (!speaker) return;
    const playing = handles.current;
    for (const { event, occurrence, at } of list.current())
      if (at <= 0) playing.push(playSound(event, occurrence));
      else
        timers.current.push(
          window.setTimeout(
            () => playing.push(playSound(event, occurrence)),
            at,
          ),
        );
    const pending = timers.current;
    return () => {
      pending.forEach((t) => window.clearTimeout(t));
      pending.length = 0;
    };
  }, [speaker]);
  return useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current.length = 0;
    for (const handle of handles.current.splice(0)) handle.stop();
  }, []);
}

/**
 * Nightfall or dawn: the sky, the sun and moon trading places and the
 * moment's name, the same words on every device. A tap or Escape skips it;
 * under Reduce motion it never shows (its sound still plays).
 */
function TitleCard({
  moment,
  reduced,
  speaker,
  onEnd,
}: {
  moment: TitleMoment;
  reduced: boolean;
  speaker: boolean;
  onEnd: () => void;
}) {
  const stopSound = useMomentSound(speaker, () => [
    { event: titleSound(moment), occurrence: moment.key, at: 0 },
  ]);
  const skip = useCallback(() => {
    stopSound();
    onEnd();
  }, [stopSound, onEnd]);
  useEffect(() => {
    if (reduced) {
      onEnd();
      return;
    }
    const done = setTimeout(onEnd, MOTION.titleCard);
    return () => clearTimeout(done);
  }, [reduced, onEnd]);
  useSkipKey(skip);
  if (reduced) return null;
  const night = moment.kind === 'night';
  const [Before, After] = night ? [Sun, Moon] : [Moon, Sun];
  return createPortal(
    // The banner names the phase for assistive technology; this card is
    // its picture, skipped with a tap anywhere or Escape.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className={`moment-overlay title-card is-${moment.kind}`}
      data-testid="title-card"
      aria-hidden="true"
      onClick={skip}
    >
      <span className="title-card-sky" />
      <span className="title-card-orb">
        <Before className="title-card-before" />
        <After className="title-card-after" />
      </span>
      <span className="title-card-line">{night ? 'Night falls' : 'Dawn'}</span>
      <span className="title-card-name">
        {night ? `Night ${moment.number}` : `Day ${moment.number}`}
      </span>
    </div>,
    document.body,
  );
}

/** A portrait of this player on screen outside the moments, if any. */
function seatAvatar(id: string) {
  for (const node of document.querySelectorAll<HTMLElement>(
    `[data-avatar-of="${CSS.escape(id)}"]`,
  )) {
    if (node.closest('.moment-overlay')) continue;
    const box = node.getBoundingClientRect();
    if (
      box.width > 0 &&
      box.bottom > 0 &&
      box.right > 0 &&
      box.top < window.innerHeight &&
      box.left < window.innerWidth
    )
      return box;
  }
  return null;
}

/** The line above a declaration's death: the acting player, and the role
 * only where their public declaration named it. */
const byLine = (by: NonNullable<DeathMoment['by']>) =>
  by.role ? `${by.name} · the ${by.role}` : by.name;

/**
 * A public death: each dead player's portrait and name move from their
 * seat (or rise in) to the centre, and two strokes cross the portrait out,
 * one death after another in the announcement's order. It names only what
 * the announcement makes public. A tap or Escape ends it; under Reduce
 * motion the portraits show crossed out at once, without movement.
 */
function DeathAnnouncement({
  moment,
  reduced,
  speaker,
  onEnd,
}: {
  moment: DeathMoment;
  reduced: boolean;
  speaker: boolean;
  onEnd: () => void;
}) {
  const count = moment.players.length;
  const length = deathLength(count);
  const slots = useRef<(HTMLSpanElement | null)[]>([]);
  const stopSound = useMomentSound(speaker, () =>
    deathSounds(moment, strokeAt),
  );
  const skip = useCallback(() => {
    stopSound();
    onEnd();
  }, [stopSound, onEnd]);
  useEffect(() => {
    const done = setTimeout(onEnd, length);
    return () => clearTimeout(done);
  }, [length, onEnd]);
  useSkipKey(skip);
  // Each portrait starts where its seat shows it, before the first paint.
  useLayoutEffect(() => {
    if (reduced) return;
    moment.players.forEach((player, i) => {
      const slot = slots.current[i];
      const from = seatAvatar(player.id);
      if (!slot || !from) return;
      const to = slot.getBoundingClientRect();
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      slot.style.setProperty(
        '--from',
        `translate(${dx}px, ${dy}px) scale(${from.width / to.width})`,
      );
    });
  }, [moment, reduced]);
  const dawn = moment.kind === 'dawn';
  const by = moment.by;
  const names = moment.players.map((p) => p.name);
  const list =
    names.length > 1
      ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
      : names[0];
  return createPortal(
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className="moment-overlay moment-death"
      data-testid="death-announcement"
      data-count={Math.min(count, 3)}
      data-still={reduced || undefined}
      onClick={skip}
      style={
        {
          '--moment-length': `${length}ms`,
          '--last-stroke': `${strokeAt(count - 1)}ms`,
        } as CSSProperties
      }
    >
      <span className="moment-death-scrim" />
      <output className="sr-only">
        {dawn
          ? `Dawn · Night ${moment.number}. ${list} died during the night.`
          : by
            ? `${byLine(by)}: ${list} is struck down.`
            : `${list} was executed.`}
      </output>
      <span className="moment-death-line" aria-hidden="true">
        {dawn
          ? `Dawn · Night ${moment.number}`
          : by
            ? byLine(by)
            : `Day ${moment.number}`}
      </span>
      <span className="moment-death-row" aria-hidden="true">
        {moment.players.map((player, i) => (
          <span
            className="moment-death-player"
            key={player.id}
            style={
              {
                '--enter': `${i * 140}ms`,
                '--stroke': `${strokeAt(i)}ms`,
              } as CSSProperties
            }
          >
            <span
              className="moment-death-portrait"
              ref={(node) => {
                slots.current[i] = node;
              }}
            >
              <span className="moment-death-fly">
                <span className="moment-death-alive">
                  <PlayerAvatar avatar={player.avatar} id={player.id} />
                </span>
                <span className="moment-death-dead">
                  <PlayerAvatar avatar={player.avatar} id={player.id} dead />
                </span>
                <span className="moment-death-stroke is-first">
                  <i />
                </span>
                <span className="moment-death-stroke is-second">
                  <i />
                </span>
              </span>
            </span>
            <span className="moment-death-name">{player.name}</span>
          </span>
        ))}
      </span>
      <span className="moment-death-caption" aria-hidden="true">
        {dawn ? 'Died during the night.' : by ? 'is struck down.' : 'Executed.'}
      </span>
      <span className="moment-death-skip" aria-hidden="true">
        Tap to continue
      </span>
    </div>,
    document.body,
  );
}
