'use client';
import { useMemo, useSyncExternalStore } from 'react';
import type { GameView } from '@/lib/game/view';

// Whether the player has turned their character card over on this device.
// The card is dealt face down on the first night, and again when it changes
// during the game. What is kept is the game, and for each seat a number
// made from the card and the start information already read; never the role
// itself.

type Character = NonNullable<GameView['character']>;
type Seat = { seal: number; told: number };
type Kept = { game: string; seats: Record<string, Seat> };

const KEY = 'fearville-own-card';
const listeners = new Set<() => void>();
let memory = '';

function raw() {
  try {
    return window.localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

function read(game: string): Record<string, Seat> {
  try {
    const kept = JSON.parse(raw()) as Kept;
    return kept.game === game ? kept.seats : {};
  } catch {
    return {};
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function hash(text: string) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** A number that changes when the role, side or known curse on the card does. */
export function cardSeal(
  character: Pick<Character, 'id' | 'name' | 'alignment'> & {
    curse: { id: string } | null;
  },
) {
  const { id, name, alignment, curse } = character;
  return hash(JSON.stringify([id, name, alignment, curse?.id ?? '']));
}

/**
 * Whether a card lies face down waiting for its player: on the first night
 * until they turn it, and after a change to a card they had turned. A device
 * that joins later in the game starts with the card put away.
 */
export function cardDealt(
  game: Pick<GameView, 'phase' | 'night'>,
  seal: number,
  kept: Seat | undefined,
) {
  if (game.phase === 'ended' || game.phase === 'lobby') return false;
  if (kept) return kept.seal !== seal;
  return game.phase === 'night' && game.night === 1;
}

/** The player's own card as this device knows it. */
export function useOwnCard(game: GameView) {
  const character = game.character;
  const scope = `${game.code}:${game.gameStartedAt}`;
  const stored = useSyncExternalStore(subscribe, raw, () => null);
  const seal = character ? cardSeal(character) : 0;
  const told = character?.told?.length
    ? hash(JSON.stringify(character.told))
    : 0;
  return useMemo(() => {
    const kept = stored === null ? undefined : read(scope)[game.me];
    return {
      /** Lies face down, waiting to be turned. */
      dealt:
        !!character &&
        stored !== null &&
        cardDealt({ phase: game.phase, night: game.night }, seal, kept),
      /** All the start information on the card has been read there. */
      read: (kept?.told ?? 0) === told,
      seal,
      /** The card's face has been seen, with all it says now. */
      turned: () => {
        const seats = read(scope);
        const was = seats[game.me];
        if (was?.seal === seal && was.told === told) return;
        seats[game.me] = { seal, told };
        memory = JSON.stringify({ game: scope, seats } satisfies Kept);
        try {
          window.localStorage.setItem(KEY, memory);
        } catch {
          /* Kept until this page closes. */
        }
        for (const listener of listeners) listener();
      },
    };
  }, [character, stored, scope, game.me, game.phase, game.night, seal, told]);
}
