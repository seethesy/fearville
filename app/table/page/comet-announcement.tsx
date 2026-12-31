'use client';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { PlayerAvatar } from '@/components/player-avatar';
import { cometLine, cometParts } from '@/lib/game/comet';
import { MOTION } from '@/lib/motion';
import type { CometMoment } from './moment-keys.ts';
import { useSkipKey } from './moment-parts.ts';

/** The falling comet: a bright head and a tapering tail behind it. */
const Star = () => (
  <svg viewBox="0 0 200 40" aria-hidden="true">
    <defs>
      <linearGradient id="comet-tail">
        <stop offset="0" stopColor="var(--gold)" stopOpacity="0" />
        <stop offset=".72" stopColor="var(--gold)" stopOpacity=".75" />
        <stop offset="1" stopColor="var(--bright)" />
      </linearGradient>
      <radialGradient id="comet-head">
        <stop offset=".38" stopColor="var(--bright)" />
        <stop offset=".5" stopColor="var(--gold)" stopOpacity=".7" />
        <stop offset="1" stopColor="var(--gold)" stopOpacity="0" />
      </radialGradient>
    </defs>
    <path d="M0 20 178 9a11 11 0 0 1 0 22Z" fill="url(#comet-tail)" />
    <circle cx="180" cy="20" r="20" fill="url(#comet-head)" />
  </svg>
);

/**
 * What a Comet found out, after the deaths of the night: a dark portrait and
 * its name, a golden comet that falls onto it from the top right, and the
 * portrait lit in the color of the alignment with the Storyteller's sentence.
 * Several results play one after another. A tap or a key ends the one on
 * screen; under Reduce motion each shows its end picture at once. It names
 * only what the dawn announced, never who the Comet is, and makes no sound.
 */
export function CometAnnouncement({
  moment,
  reduced,
  onEnd,
}: {
  moment: CometMoment;
  reduced: boolean;
  onEnd: () => void;
}) {
  const [index, setIndex] = useState(0);
  const last = index >= moment.results.length - 1;
  const next = useCallback(
    () => (last ? onEnd() : setIndex(index + 1)),
    [last, index, onEnd],
  );
  useEffect(() => {
    const done = setTimeout(next, MOTION.comet);
    return () => clearTimeout(done);
  }, [next]);
  useSkipKey(next);
  const found = moment.results[index];
  const { lead, word } = cometParts(found);
  const portrait = (
    <PlayerAvatar
      avatar={found.avatar}
      backdrop={found.backdrop}
      id={found.player}
    />
  );
  return createPortal(
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className="moment-overlay moment-comet"
      data-testid="comet-announcement"
      data-side={found.alignment}
      data-last={last || undefined}
      data-still={reduced || undefined}
      onClick={next}
      style={{ '--moment-length': `${MOTION.comet}ms` } as CSSProperties}
    >
      <span className="moment-comet-scrim" />
      <output className="sr-only">{cometLine(found)}</output>
      <span className="moment-comet-result" key={index} aria-hidden="true">
        <span className="moment-comet-line">Dawn · Night {moment.number}</span>
        <span className="moment-comet-portrait">
          <span className="moment-comet-glow" />
          <span className="moment-comet-lit">{portrait}</span>
          <span className="moment-comet-dark">{portrait}</span>
          <span className="moment-comet-ring" />
          <span className="moment-comet-fall">
            <Star />
          </span>
        </span>
        <span className="moment-comet-name">{found.name}</span>
        <span className="moment-comet-words">
          {lead}
          <strong>{word}</strong>.
        </span>
        <span className="moment-comet-skip">Tap to continue</span>
      </span>
    </div>,
    document.body,
  );
}
