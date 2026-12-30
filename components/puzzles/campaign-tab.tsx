'use client';
/* oxlint-disable next/no-img-element -- Local drawn art. */
import {
  useState,
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { Check, ChevronDown, Lock } from 'lucide-react';
import {
  Dialog,
  DialogTitle,
  DialogHeader,
  DialogContent,
} from '@/components/ui/dialog';
import { PlayerAvatar } from '@/components/player-avatar';
import { useAccount } from '@/components/hub/account-context';
import { scaleOf } from '@/lib/puzzles/score';
import type { CampaignProgress, PuzzleScore } from '@/lib/puzzles/types';
import { GAME_NAMES, type RoomGame } from '@/lib/puzzles/games';
import { Star, StarArc, StarTotal } from './star';

/** The levels one map holds: nine graves and the crypt they lead to. */
const CHAPTER = 10;
type Spot = {
  /** Where the stone stands: its middle and its foot, on a map 390 wide. */
  at: readonly [x: number, foot: number];
  /** The width of the stone's picture. */
  wide: number;
  /** Its number: the middle on the picture, the size and the slant. */
  number: readonly [x: number, y: number, size: number, turn: number];
  /** Where the player's sign stands while this level is next. */
  sign: readonly [x: number, foot: number];
};
const SPOTS: readonly Spot[] = [
  { at: [66, 718], wide: 56.4, number: [28.2, 43.2, 25, -3], sign: [21, 724] },
  { at: [164, 713], wide: 55.2, number: [26.7, 44.2, 23, 2], sign: [115, 720] },
  {
    at: [260, 701],
    wide: 50.4,
    number: [23.9, 23.9, 17, -3],
    sign: [212, 711],
  },
  { at: [308, 606], wide: 52.2, number: [25.7, 42.6, 21, 4], sign: [260, 611] },
  {
    at: [212, 602],
    wide: 48.6,
    number: [23.1, 35.6, 16, -2],
    sign: [165, 609],
  },
  { at: [118, 593], wide: 48.6, number: [23.5, 38.9, 20, 3], sign: [165, 604] },
  { at: [100, 497], wide: 48, number: [24, 36, 21, 0], sign: [38, 512] },
  {
    at: [186, 491],
    wide: 46.8,
    number: [22.2, 29.6, 20, -6],
    sign: [143, 500],
  },
  { at: [268, 479], wide: 46.2, number: [23.5, 33.9, 18, 2], sign: [227, 490] },
  { at: [212, 362], wide: 156, number: [78, 76.4, 24, 0], sign: [144, 374] },
];

type State = 'solved' | 'next' | 'locked' | 'waiting';
const WORDS: Record<State, string> = {
  solved: ', solved',
  next: ', play',
  locked: ', locked',
  waiting: '',
};
const units = (values: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [`--${name}`, value]),
  ) as CSSProperties;

/** A level on the map: its stone, its number and what can be done there. */
function LevelStone({
  level,
  best,
  state,
  disabled,
  button,
  onPlay,
}: {
  level: number;
  best?: PuzzleScore;
  state: State;
  disabled: boolean;
  button?: RefObject<HTMLButtonElement | null>;
  onPlay: () => void;
}) {
  const place = (level - 1) % CHAPTER;
  const { at, wide, number } = SPOTS[place];
  const crypt = place === CHAPTER - 1;
  const closed = disabled || state === 'locked' || state === 'waiting';
  return (
    <button
      type="button"
      ref={button}
      className={`campaign-level ${crypt ? 'campaign-crypt' : ''}`}
      data-state={state}
      aria-label={`Level ${level}${WORDS[state]}`}
      // Still in the tab order, so a closed level can be found and read.
      aria-describedby={state === 'solved' ? 'level-stars-' + level : undefined}
      aria-disabled={closed}
      onClick={() => !closed && onPlay()}
      style={units({ x: at[0], foot: at[1], wide })}
    >
      <img
        src={`/puzzle-room/campaign/${crypt ? 'crypt' : `grave-${place + 1}`}.webp`}
        alt=""
        width={crypt ? 400 : 180}
        height={crypt ? 500 : 240}
        draggable={false}
      />
      <span
        className="campaign-number"
        style={units({
          left: number[0],
          top: number[1],
          size: number[2],
          turn: number[3],
        })}
      >
        {level}
      </span>
      {state === 'solved' && (
        <StarArc id={'level-stars-' + level} won={best?.stars ?? 1} />
      )}
      {state !== 'waiting' && (
        <span className="campaign-slab">
          {state === 'solved' ? (
            best ? (
              best.total.toLocaleString('en-US')
            ) : (
              <Check aria-hidden="true" />
            )
          ) : state === 'locked' ? (
            <Lock aria-hidden="true" />
          ) : (
            'Play'
          )}
        </span>
      )}
    </button>
  );
}

/** A solved level's popup: its stars, its best score and Replay. */
function LevelPopup({
  game,
  level,
  best,
  busy,
  onClose,
  onReplay,
}: {
  game: RoomGame;
  level: number;
  best: PuzzleScore;
  busy: boolean;
  onClose: () => void;
  onReplay: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="campaign-popup">
        <DialogHeader>
          <DialogTitle>Level {level}</DialogTitle>
        </DialogHeader>
        <StarArc won={best.stars} className="star-arc-big" />
        <p className="campaign-best figure">
          {best.total.toLocaleString('en-US')}
        </p>
        <StarMeter game={game} best={best} />
        {best.next && (
          <p className="sr-only">
            Next star at {best.next.toLocaleString('en-US')}
          </p>
        )}
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={onReplay}
        >
          Replay
        </button>
      </DialogContent>
    </Dialog>
  );
}

/** How far a score has come, and the scores that win the next stars. */
function StarMeter({ game, best }: { game: RoomGame; best: PuzzleScore }) {
  const { stars, most } = scaleOf(game);
  const reached = best.total / (most * best.modifier);
  return (
    <div className="star-meter" aria-hidden="true">
      <b style={{ width: `${reached * 100}%` }} />
      <span style={{ left: '4%' }}>
        <Star />
      </span>
      {stars.map((points, i) => (
        <span key={points} style={{ left: `${(points / most) * 100}%` }}>
          <Star won={best.stars > i + 1} />
          <small>{(points * best.modifier).toLocaleString('en-US')}</small>
        </span>
      ))}
    </div>
  );
}

/** The app's own moon, in the place of the one painted behind the crypt. */
function CryptMoon() {
  return (
    <span className="campaign-moon">
      <img
        src="/scenes/moon.webp"
        alt=""
        draggable={false}
        onError={(event) => {
          event.currentTarget.parentElement!.hidden = true;
        }}
      />
    </span>
  );
}

/** The player's portrait on a wooden sign, beside the level that is next. */
function PlayerSign({ level }: { level: number }) {
  const { state } = useAccount();
  const [x, foot] = SPOTS[(level - 1) % CHAPTER].sign;
  return (
    <span
      className="campaign-sign"
      aria-hidden="true"
      style={units({ x, foot })}
    >
      <PlayerAvatar
        avatar={state?.profile?.avatar}
        backdrop={state?.profile?.backdrop}
        id={state?.account?.id ?? 'guest'}
      />
    </span>
  );
}

/**
 * The Campaign tab: a lane past nine graves to a crypt, a level at each. More
 * than ten levels go on over more of the same map, the first lowest.
 */
export function CampaignTab({
  game,
  others,
  progress,
  busy,
  error,
  left,
  back,
  onGame,
  onPlay,
}: {
  game: RoomGame;
  /** The other games with a campaign, in the order the name goes through. */
  others: readonly RoomGame[];
  /** Undefined until the server has answered. */
  progress: CampaignProgress | undefined;
  busy: boolean;
  error: ReactNode;
  /** The level just left; `back` is its button. */
  left?: number;
  back: RefObject<HTMLButtonElement | null>;
  onGame: (game: RoomGame) => void;
  onPlay: (level: number) => void;
}) {
  const [selected, select] = useState<number>();
  const record = selected && progress?.best?.[selected];
  const levels = progress?.levels ?? CHAPTER;
  const solved = new Set(progress?.solved);
  const open = (level: number) => level === 1 || solved.has(level - 1);
  const stateOf = (level: number): State =>
    !progress
      ? 'waiting'
      : solved.has(level)
        ? 'solved'
        : open(level)
          ? 'next'
          : 'locked';
  const won = [...solved].reduce(
    (stars, level) => stars + (progress?.best?.[level]?.stars ?? 1),
    0,
  );
  const all = Array.from({ length: levels }, (_, i) => i + 1);
  const next = all.find((level) => stateOf(level) === 'next');
  const chapters = Array.from({ length: Math.ceil(levels / CHAPTER) }, (_, i) =>
    all.slice(i * CHAPTER, (i + 1) * CHAPTER),
  );
  // The lane starts at the foot of the map: the level that is next comes into
  // view where the screen is too short for all of it.
  const map = useRef<HTMLDivElement>(null);
  useEffect(() => {
    map.current
      ?.querySelector('[data-state="next"]')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [next, game]);
  return (
    <div className="campaign">
      <div className="campaign-name">
        {others.length ? (
          <h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => onGame(others[0])}
            >
              {GAME_NAMES[game]}
              <ChevronDown size={22} aria-hidden="true" />
              <span className="sr-only">
                , change to {GAME_NAMES[others[0]]}
              </span>
            </button>
          </h2>
        ) : (
          <h2>{GAME_NAMES[game]}</h2>
        )}
        {progress && <StarTotal won={won} of={progress.levels * 3} />}
        <div aria-live="polite">
          {error && <p className="error">{error}</p>}
        </div>
      </div>
      {selected && record && (
        <LevelPopup
          game={game}
          level={selected}
          best={record}
          busy={busy}
          onClose={() => select(undefined)}
          onReplay={() => {
            select(undefined);
            onPlay(selected);
          }}
        />
      )}
      <div className="campaign-maps" ref={map}>
        {chapters.map((chapter) => (
          <div className="campaign-map" key={chapter[0]}>
            <img
              className="campaign-land"
              src="/puzzle-room/campaign/map.webp"
              alt=""
              width={780}
              height={1688}
              draggable={false}
            />
            {chapter.length === CHAPTER && <CryptMoon />}
            {chapter.map((level) => (
              <LevelStone
                key={level}
                level={level}
                best={progress?.best?.[level]}
                state={stateOf(level)}
                disabled={busy}
                button={level === (left ?? next) ? back : undefined}
                onPlay={() =>
                  progress?.best?.[level] ? select(level) : onPlay(level)
                }
              />
            ))}
            {next !== undefined && chapter.includes(next) && (
              <PlayerSign level={next} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
