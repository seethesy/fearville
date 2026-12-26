'use client';
/* oxlint-disable next/no-img-element -- Local drawn art. */
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { Clock, Lock, Play } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { PATTERNS, type Pattern } from '@/lib/rite/types';
import type { Level } from '@/lib/rite/levels';
import { clockText } from '@/lib/puzzles/clock';
import { LevelSlider } from './level-slider';

/** Each game's big picture (`<game>.webp` in public/puzzle-room/), whole. */
const PICTURE: Record<Pattern, readonly [width: number, height: number]> = {
  board: [800, 800],
  lab: [780, 672],
  grid: [960, 622],
  ritual: [840, 472],
};

/** Under a game's name: the puzzle left unfinished, with its time. */
export function ContinueButton({
  active,
  ...button
}: {
  /** Milliseconds played. */
  active: number;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="puzzle-continue" {...button}>
      <Clock size={17} aria-hidden="true" />
      Continue at {clockText(active)}
    </button>
  );
}

/**
 * The Play tab: the chosen game's picture and name, a small picture for each
 * game, the difficulty and Play.
 */
export function PlayTab({
  games,
  game,
  ready = true,
  onGame,
  level,
  onLevel,
  levels,
  onPlay,
  pending,
  error,
  chosen,
  continued,
  challenges,
  stats,
}: {
  /** The games that are on; none when every one is off. */
  games: readonly Pattern[];
  /** The chosen game. */
  game: Pattern | undefined;
  /** False while the last choice is still being looked up: the tab keeps its
      place, and shows nothing that would change a moment later. */
  ready?: boolean;
  onGame: (game: Pattern) => void;
  level: Level;
  onLevel: (level: Level) => void;
  /** The levels the chosen game has; undefined for all of them. */
  levels: readonly Level[] | undefined;
  onPlay: (game: Pattern) => void;
  /** A puzzle is on its way. */
  pending: boolean;
  error: string;
  /** The chosen game's small picture, for the focus to come back to. */
  chosen?: RefObject<HTMLButtonElement | null>;
  /** Under the game's name: a puzzle left unfinished. */
  continued?: ReactNode;
  /** Below Play: how the player has done. */
  challenges?: ReactNode;
  stats?: ReactNode;
}) {
  if (!game)
    return (
      <>
        {challenges}
        <p className="panel">No puzzles are available right now.</p>
      </>
    );
  const locked = !!levels && !levels.includes(level);
  const [width, height] = PICTURE[game];
  return (
    <div className="puzzle-choice" data-waiting={!ready || undefined}>
      <div className="puzzle-picture">
        {ready && (
          <img
            key={game}
            src={`/puzzle-room/${game}.webp`}
            alt=""
            width={width}
            height={height}
            draggable={false}
          />
        )}
      </div>
      <div className="puzzle-choice-controls">
        <div className="puzzle-choice-name">
          <h2>{PATTERNS[game]}</h2>
          {continued}
        </div>
        <fieldset
          className="puzzle-games"
          aria-label="Games"
          style={{ '--games': Math.max(3, games.length) } as CSSProperties}
        >
          {games.map((kind) => (
            <button
              type="button"
              key={kind}
              ref={kind === game ? chosen : undefined}
              className="puzzle-game"
              aria-label={PATTERNS[kind]}
              aria-pressed={kind === game}
              disabled={pending}
              onClick={() => onGame(kind)}
            >
              <img
                src={`/puzzle-room/${kind}-small.webp`}
                alt=""
                width={330}
                height={220}
                draggable={false}
              />
            </button>
          ))}
        </fieldset>
        <LevelSlider level={level} onChange={onLevel} disabled={pending} />
        {challenges}
        <button
          type="button"
          className={`primary puzzle-start ${pending ? 'action-pending' : ''}`}
          disabled={pending || locked}
          onClick={() => onPlay(game)}
        >
          {locked ? (
            <>
              <Lock size={20} aria-hidden="true" />
              Levels {levels[0]} to {levels.at(-1)} for now
            </>
          ) : (
            <ActionLabel state={pending ? 'sending' : 'idle'} sending="Play">
              <Play size={20} aria-hidden="true" />
              Play
            </ActionLabel>
          )}
        </button>
        {/* The slider says its level; this says that Play is locked there. */}
        <output className="sr-only">
          {locked &&
            `${PATTERNS[game]} has levels ${levels[0]} to ${levels.at(-1)} for now.`}
        </output>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {stats}
      </div>
    </div>
  );
}
