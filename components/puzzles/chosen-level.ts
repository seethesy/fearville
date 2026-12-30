import { useCallback, useState } from 'react';
import {
  ROOM_ONLY,
  gameLevels,
  hasEveryLevel,
  type RoomGame,
  type RoomOnlyGame,
} from '@/lib/puzzles/games';
import type { Level } from '@/lib/rite/levels';
import { rememberedLevel, rememberLevel } from './device';

const LIMITED = (Object.keys(ROOM_ONLY) as RoomOnlyGame[]).filter(
  (game) => !hasEveryLevel(game),
);
/** The level itself, or the highest one the game has below it. */
const within = (game: RoomGame, level: Level) =>
  gameLevels(game).findLast((own) => own <= level) ?? 1;

/**
 * The Difficulty Level of the chosen game. The games with every level share
 * one choice. A game with locked levels starts from that choice, held to the
 * levels it has, and keeps its own once one is made, so neither changes what
 * the other was left at.
 */
export function useChosenLevel(game: RoomGame | undefined) {
  const [shared, setShared] = useState<Level>(1);
  const [own, setOwn] = useState<Partial<Record<RoomGame, Level>>>({});

  const choose = useCallback((game: RoomGame, level: Level) => {
    if (!gameLevels(game).includes(level)) return;
    if (hasEveryLevel(game)) setShared(level);
    else setOwn((all) => ({ ...all, [game]: level }));
    rememberLevel(game, level);
  }, []);
  /** What this device remembers, or for a game what its link names. */
  const start = useCallback((link: { game?: RoomGame; level?: Level }) => {
    const named = (game: RoomGame) =>
      (link.game === game && link.level) || rememberedLevel(game);
    const forAll = !link.game || hasEveryLevel(link.game);
    setShared((forAll && link.level) || rememberedLevel() || 1);
    setOwn(Object.fromEntries(LIMITED.map((game) => [game, named(game)])));
  }, []);

  const level =
    !game || hasEveryLevel(game) ? shared : within(game, own[game] ?? shared);
  return { level, choose, start };
}
