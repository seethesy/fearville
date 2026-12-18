'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Moon, Sun } from 'lucide-react';
import type { GameView } from '@/lib/game/view';
import { TableDawn } from '@/components/table-dawn';
import { useMoment, useReducedMotion } from '@/hooks/use-motion';
import {
  MOTION,
  markMomentSeen,
  momentSeen,
  motionSwitchedOff,
} from '@/lib/motion';
import {
  newestCorrection,
  titleMoment,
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
 * The table's phase-change moments, in order on each device: the title
 * card (nightfall or dawn), then the screen the phase shows (the dawn
 * dialog). Each plays once per event; a device that loads into a phase, a
 * reconnect and a rewind show the end state.
 */
export function TableMoments({ game }: { game: GameView }) {
  const rewound = useRewound(game);
  const reduced = useReducedMotion();
  const title = titleMoment(game);
  const card = usePhaseMoment(title?.key ?? null, rewound);
  const busy = !!card.playing || card.starting;
  return (
    <>
      {card.playing && title && (
        <TitleCard moment={title} reduced={reduced} onEnd={card.end} />
      )}
      <TableDawn game={game} held={busy} />
    </>
  );
}

/**
 * Nightfall or dawn: the sky, the sun and moon trading places and the
 * moment's name, the same words on every device. A tap or Escape skips it;
 * under Reduce motion it never shows.
 */
function TitleCard({
  moment,
  reduced,
  onEnd,
}: {
  moment: TitleMoment;
  reduced: boolean;
  onEnd: () => void;
}) {
  useEffect(() => {
    if (reduced) {
      onEnd();
      return;
    }
    const done = setTimeout(onEnd, MOTION.titleCard);
    return () => clearTimeout(done);
  }, [reduced, onEnd]);
  useSkipKey(onEnd);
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
      onClick={onEnd}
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
