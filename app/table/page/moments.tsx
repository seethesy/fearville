'use client';
import { OwnCard } from './own-card.tsx';
import { type TableContext } from './display.tsx';
import { useEffect, useState } from 'react';
import type { GameView } from '@/lib/game/view';
import { TableDawn, useDawnNews } from '@/components/table-dawn';
import { useMoment, useReducedMotion } from '@/hooks/use-motion';
import { useVoteResultPlaying } from './vote-result.tsx';
import { isTableSpeaker } from '@/lib/sound/speaker';
import {
  MOTION,
  catchingUp,
  markMomentSeen,
  momentSeen,
  motionSwitchedOff,
} from '@/lib/motion';
import { CometAnnouncement } from './comet-announcement.tsx';
import { DeathAnnouncement } from './death-announcement.tsx';
import {
  bannerKey,
  cometMoment,
  deathMoment,
  newestCorrection,
  titleMoment,
} from './moment-keys.ts';
import { SkyChange, useClearedPage, useNextSky } from './sky-change.tsx';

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
 * Whether the sign of the phase on screen is up, for every phase but the
 * night and dawn (they turn the sky). The new phase is there and works at
 * once; under Reduce motion no sign shows.
 */
export function usePhaseSign(game: GameView, title: string) {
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
    const done = setTimeout(end, MOTION.phaseSign);
    return () => clearTimeout(done);
  }, [playing, reduced, end]);
  const key = playing ?? (change.starting ? bannerKey(game) : null);
  // Another nomination in the same phase needs no new sign.
  return !reduced && shown.previous && shown.previous !== title ? key : null;
}

/**
 * The table's phase-change moments, in order on each device: at dawn the
 * sunrise, then the death announcement, then what a Comet found out, then
 * the screen the phase shows (the dawn dialog); after an execution (and the vote count, while it
 * still plays here) its announcement, then the
 * nightfall if the night has begun. Each plays once per event; a
 * device that loads into a phase, a reconnect and a rewind show the end
 * state.
 */
export function TableMoments({
  game,
  revealed,
  setRevealed,
  openOwnRules,
  refresh,
}: Pick<
  TableContext,
  'game' | 'revealed' | 'setRevealed' | 'openOwnRules' | 'refresh'
>) {
  const rewound = useRewound(game);
  const reduced = useReducedMotion();
  const speaker = isTableSpeaker(game);
  const title = titleMoment(game);
  const death = deathMoment(game);
  const card = usePhaseMoment(title?.key ?? null, rewound);
  const announcement = usePhaseMoment(death?.key ?? null, rewound);
  // An execution happened before the night it leads into; the sunrise
  // comes before the deaths it announces.
  const deathFirst = death?.kind === 'execution';
  const showCard = !!card.playing && !(deathFirst && announcement.playing);
  // An execution's announcement waits for the vote count on this device.
  const counting = useVoteResultPlaying();
  const showDeath =
    !!announcement.playing &&
    !(card.playing && !deathFirst) &&
    !(deathFirst && counting);
  // What a Comet found out follows who died.
  const comet = cometMoment(game);
  const found = usePhaseMoment(comet?.key ?? null, rewound);
  const showComet = !!found.playing && !card.playing && !announcement.playing;
  const busy = [card, announcement, found].some(
    (moment) => !!moment.playing || moment.starting,
  );
  // Who died comes before a character card that changed in the same dawn.
  const dawn = useDawnNews(game);
  useNextSky(title?.kind);
  const deathWaits =
    deathFirst && (!!announcement.playing || announcement.starting);
  useClearedPage(!reduced && (showCard || (card.starting && !deathWaits)));
  return (
    <>
      {showCard && title && (
        <SkyChange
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
      {showComet && comet && (
        <CometAnnouncement moment={comet} reduced={reduced} onEnd={found.end} />
      )}
      <TableDawn game={game} news={dawn} held={busy} />
      <OwnCard
        {...{ game, revealed, setRevealed, openOwnRules, refresh }}
        held={busy || dawn.unread}
      />
    </>
  );
}
