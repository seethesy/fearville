'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { PlayerAvatar } from '@/components/player-avatar';
import { MOTION } from '@/lib/motion';
import { deathLength, strokeAt, type DeathMoment } from './moment-keys.ts';
import { useMomentSound, useSkipKey } from './moment-parts.ts';
import { deathSounds } from './sound-keys.ts';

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
 * seat (or rise in) to the centre, two heartbeats pass, and two strokes
 * cross the portrait out, one death after another in the announcement's
 * order. On a declared kill a sight closes on the portrait first. It names
 * only what the announcement makes public. A tap or a key ends it; under Reduce
 * motion the portraits show crossed out at once, without movement.
 */
export function DeathAnnouncement({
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
  const length = deathLength(count) + (moment.news ? MOTION.deathNews : 0);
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
      <span className="moment-death-pulse" />
      <output className="sr-only">
        {dawn
          ? `Dawn · Night ${moment.number}. ${list} died during the night.`
          : by
            ? `${byLine(by)}: ${list} is struck down.`
            : `${list} was executed.`}
        {moment.news && ` ${moment.news}`}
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
                  <PlayerAvatar
                    avatar={player.avatar}
                    backdrop={player.backdrop}
                    id={player.id}
                  />
                </span>
                <span className="moment-death-dead">
                  <PlayerAvatar
                    avatar={player.avatar}
                    backdrop={player.backdrop}
                    id={player.id}
                    dead
                  />
                </span>
                {by && i === 0 && <span className="moment-death-sight" />}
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
        {moment.news && (
          <span className="moment-death-news">{moment.news}</span>
        )}
      </span>
      <span className="moment-death-skip" aria-hidden="true">
        Tap to continue
      </span>
    </div>,
    document.body,
  );
}
