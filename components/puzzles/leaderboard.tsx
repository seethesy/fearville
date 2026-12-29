'use client';
/* oxlint-disable next/no-img-element -- Local drawn art. */
import { useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Globe, Users } from 'lucide-react';
import { GAME_NAMES, gameLevels, type RoomGame } from '@/lib/puzzles/games';
import { rememberBoard, rememberedBoard, type BoardChoice } from './device';
import { PICTURE } from './play-tab';
import { Standings } from './standings';

const PLAYERS = [
  { id: 'friends', label: 'Friends', Icon: Users },
  { id: 'everyone', label: 'Global', Icon: Globe },
] as const;
const SCORES = [
  { id: 'best', label: 'Highscore' },
  { id: 'fastest', label: 'Fastest' },
  { id: 'total', label: 'Total' },
] as const;
/** Level 0 is every level together. */
const nameOf = (level: number) => (level ? 'Level ' + level : 'All levels');

/**
 * The level: the arrows step through them, and the name between the arrows
 * opens all of them, so any one is two taps away.
 */
function LevelStep({
  steps,
  level,
  onLevel,
}: {
  steps: readonly number[];
  level: number;
  onLevel: (level: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const turn = (by: number) =>
    onLevel(steps.at((steps.indexOf(level) + by) % steps.length) ?? 0);
  return (
    <fieldset className="board-level" aria-label="Level">
      <button
        type="button"
        aria-label="Previous level"
        onClick={() => turn(-1)}
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      <button
        type="button"
        className="board-level-name"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span aria-live="polite">{nameOf(level)}</span>
      </button>
      <button type="button" aria-label="Next level" onClick={() => turn(1)}>
        <ChevronRight aria-hidden="true" />
      </button>
      {open && (
        <div className="board-levels">
          {steps.map((step) => (
            <button
              type="button"
              key={step}
              aria-label={nameOf(step)}
              aria-pressed={step === level}
              onClick={() => onLevel(step)}
            >
              {step || 'All'}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/**
 * The Leaderboard tab: Friends or Global, a game, a score and a level, each
 * tapped directly, and the players in order under them. The choices stay on
 * this device; the game is the one chosen in the whole Puzzle Room.
 */
export function Leaderboard({
  games,
  game: wanted,
  onGame,
  signedIn = true,
}: {
  /** The games that keep a Leaderboard. */
  games: readonly RoomGame[];
  /** The Puzzle Room's chosen game, which may be one without. */
  game: RoomGame | undefined;
  onGame: (game: RoomGame) => void;
  signedIn?: boolean;
}) {
  const [choice, setChoice] = useState(rememberedBoard);
  const [page, setPage] = useState(0);
  const game = wanted && games.includes(wanted) ? wanted : games[0];
  const choose = (next: Partial<BoardChoice>) => {
    const all = { ...choice, ...next };
    setPage(0);
    setChoice(all);
    rememberBoard(all);
  };
  const { players, score } = choice;
  const steps = [0, ...gameLevels(game)];
  // A level this game does not have shows them all.
  const level = steps.includes(choice.level) ? choice.level : 0;
  const query = new URLSearchParams({
    metric: score,
    level: String(level),
    players,
    pattern: game,
    page: String(page),
  }).toString();
  return (
    <section className="board" aria-label="Leaderboard">
      <fieldset className="board-switch" aria-label="Players">
        {PLAYERS.map(({ id, label, Icon }) => (
          <button
            type="button"
            key={id}
            aria-pressed={id === players}
            onClick={() => choose({ players: id })}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
      </fieldset>
      <fieldset
        className="board-games"
        aria-label="Games"
        style={{ '--games': Math.max(3, games.length) } as CSSProperties}
      >
        {games.map((kind) => (
          <button
            type="button"
            key={kind}
            aria-pressed={kind === game}
            onClick={() => {
              setPage(0);
              onGame(kind);
            }}
          >
            {PICTURE[kind] && (
              <img
                src={`/puzzle-room/${kind}-small.webp`}
                alt=""
                width={330}
                height={220}
                draggable={false}
              />
            )}
            <span>{GAME_NAMES[kind]}</span>
          </button>
        ))}
      </fieldset>
      <fieldset className="tab-row board-scores" aria-label="Score">
        {SCORES.map(({ id, label }) => (
          <button
            type="button"
            key={id}
            aria-pressed={id === score}
            onClick={() => choose({ score: id })}
          >
            {label}
          </button>
        ))}
      </fieldset>
      <LevelStep
        steps={steps}
        level={level}
        onLevel={(next) => choose({ level: next })}
      />
      <Standings
        key={query}
        query={query}
        page={page}
        onPage={setPage}
        global={players === 'everyone'}
        time={score === 'fastest'}
        signedIn={signedIn}
      />
    </section>
  );
}
