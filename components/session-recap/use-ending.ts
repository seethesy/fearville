'use client';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import type { GameView } from '@/lib/game/view';
import { toneOf } from '../bubble-picker-model';
import { winnerVerdict } from '@/lib/game/winner';
import { useMoment, useReducedMotion } from '@/hooks/use-motion';
import { playSound } from '@/components/hub/sound';
import { isTableSpeaker } from '@/lib/sound/speaker';
import { gameEndTimeline } from './game-end-timing';
import { playerTeam, type Recap } from './shared.tsx';

/** The ending is for the Storyteller, those who played and an observer. */
const concerns = (recap: Recap, { host, me, observer }: GameView) =>
  host || !!observer || recap.players.some((p) => p.id === me);

/**
 * The last finished game's ending on this device: open once the game ends,
 * also after a reload or once somebody has opened the lobby again, until the
 * viewer closes it. A corrected winner opens it again: it tells another
 * ending. `reopen` is there while its votes can still change.
 */
export function useEnding(game: GameView) {
  const recap = game.recaps.at(-1);
  const key = recap
    ? `fearville-recap-dismissed:${recap.id}:${game.me}:${recap.winner}`
    : '';
  const [dismissed, setDismissed] = useState('');
  const [ready, setReady] = useState('');
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        if (sessionStorage.getItem(key)) setDismissed(key);
      } catch {
        /* In-memory dismissal still works. */
      }
      setReady(key);
    });
    return () => cancelAnimationFrame(frame);
  }, [key]);
  function keep(closed: boolean) {
    setDismissed(closed ? key : '');
    try {
      if (closed) sessionStorage.setItem(key, 'yes');
      else sessionStorage.removeItem(key);
    } catch {
      /* Optional persistence. */
    }
  }
  const mine = recap && concerns(recap, game) ? recap : undefined;
  const possible = !!mine && ['ended', 'lobby'].includes(game.phase);
  const open = possible && ready === key && dismissed !== key;
  // Watched from before the end, which is how a game that ends now is told
  // from one that had ended already.
  const [entering, finish] = useMoment(
    open ? `game-end:${mine.id}:${winnerVerdict(mine.winner).side}` : null,
    ready === key,
  );
  return {
    recap: mine,
    open,
    entering,
    finish,
    close: () => keep(true),
    reopen: possible && mine.voting ? () => keep(false) : undefined,
  };
}
export type Ending = ReturnType<typeof useEnding>;
/** An ending that has its game. */
export type OpenEnding = Ending & { recap: Recap };

/**
 * The entrance plays once when the game ends on this device; a reload, a
 * reconnect or opening the ending again shows it finished. `players` is how
 * many of them arrive one after another.
 */
export function useEntrance(game: GameView, ending: Ending, players: number) {
  const { recap, entering, finish } = ending;
  const reduced = useReducedMotion();
  const playing = !!entering && !reduced;
  const timeline = gameEndTimeline(players);
  const startedAt = useRef(0);
  // The table hears the winner from the speaker as the entrance starts,
  // under Reduce motion too; a Traveler's phone sounds their own result.
  const speaker = isTableSpeaker(game);
  const side = recap ? winnerVerdict(recap.winner).side : null;
  const mine = recap?.players.find((p) => p.id === game.me);
  const traveler = !!mine && toneOf(playerTeam(mine)) === 'traveler';
  useEffect(() => {
    if (!entering) return;
    const occurrence = `${game.code}:${entering}`;
    if (speaker && side)
      playSound(
        `game.end.${side}`,
        occurrence,
        side === 'jester' ? { standIn: 'game.end.traveler' } : {},
      );
    // Everyone has lost to a Jester, so no Traveler has a result of their own.
    else if (!speaker && traveler && side !== 'jester')
      playSound('game.end.traveler', occurrence);
  }, [entering, speaker, side, traveler, game.code]);
  useEffect(() => {
    if (!entering) return;
    if (reduced) return finish();
    // The frame's time shares the clock of a tap's `timeStamp`.
    const frame = requestAnimationFrame((now) => (startedAt.current = now));
    const timer = window.setTimeout(finish, timeline.end);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [entering, reduced, finish, timeline.end]);
  /**
   * A tap during the entrance finishes it. It reaches what it landed on
   * only once that has arrived, so a tap never acts on something unseen.
   */
  function skip(event: MouseEvent) {
    if (!playing) return;
    const target = event.target as Element;
    const at = Number(
      target.closest('[data-arrives]')?.getAttribute('data-arrives') ??
        timeline.buttons,
    );
    finish();
    if (event.timeStamp - startedAt.current >= at) return;
    event.preventDefault();
    event.stopPropagation();
  }
  return {
    playing,
    timeline,
    skip,
    style: playing
      ? ({
          '--game-end-header': `${timeline.header}ms`,
          '--game-end-buttons': `${timeline.buttons}ms`,
        } as CSSProperties)
      : undefined,
  };
}

/**
 * While an ending is on screen the scene of the side that won stands whole
 * behind it (app/styles/motion.css, "The end"). A player's is the whole
 * `page`; the Storyteller's lies in the Game `tab`, over the table's bar.
 */
export function useEndingScene(open: boolean, where: 'page' | 'tab') {
  useLayoutEffect(() => {
    if (!open) return;
    document.documentElement.dataset.ending = where;
    return () => {
      delete document.documentElement.dataset.ending;
    };
  }, [open, where]);
}
