'use client';
import { useEffect, useRef } from 'react';
import type { GameView } from '@/lib/game/view';
import { playSound } from '@/components/hub/sound';
import { haptic } from '@/lib/native/bridge';
import { catchingUp } from '@/lib/motion';
import { isTableSpeaker } from '@/lib/sound/speaker';
import { useRewound } from './moments.tsx';
import {
  countdownSeconds,
  countdownSound,
  privateArrival,
  shownDeadline,
  tableChangeSounds,
  type CountdownTick,
} from './sound-keys.ts';

/** A phase change this soon after the timer ran out is the timer's. */
const AFTER_EXPIRY = 3000;

/**
 * The table's sounds that follow its view rather than a moment on screen:
 * on the speaker (the Storyteller's device) phase changes, nominations,
 * votes and their results, declarations, the Rite and the shared timer;
 * on every device a vibration for something private arriving. Each plays
 * when this device first sees the change: never for the view a page loads
 * into, a reconnect's catch-up or a Storyteller's rewind.
 */
export function TableSounds({ game, at }: { game: GameView; at: number }) {
  const rewound = useRewound(game);
  const speaker = isTableSpeaker(game);
  const seen = useRef<GameView | null>(null);
  const expired = useRef(0);
  useEffect(() => {
    const before = seen.current;
    seen.current = game;
    if (!before || before === game || rewound || catchingUp()) return;
    if (privateArrival(before, game)) haptic('tap');
    if (!speaker) return;
    for (const { event, occurrence } of tableChangeSounds(before, game)) {
      if (
        event === 'phase.change' &&
        Date.now() - expired.current < AFTER_EXPIRY
      )
        continue;
      playSound(
        event,
        occurrence,
        event === 'phase.change' ? { fallback: 'phase' } : {},
      );
    }
  }, [game, rewound, speaker]);

  const tick = useRef<CountdownTick | null>(null);
  const deadline = shownDeadline(game, at);
  const seconds = deadline === null ? 0 : countdownSeconds(deadline, at);
  useEffect(() => {
    const next = { deadline, seconds };
    const before = tick.current;
    tick.current = next;
    if (!speaker || catchingUp()) return;
    const sound = countdownSound(before, next, game.code);
    if (!sound) return;
    if (sound.event === 'timer.expire') expired.current = Date.now();
    playSound(sound.event, sound.occurrence);
  }, [deadline, seconds, speaker, game.code]);
  return null;
}
