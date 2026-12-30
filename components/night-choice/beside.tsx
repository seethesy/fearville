'use client';
import { useState } from 'react';
import type { GameView } from '@/lib/game/view';
import { ChoiceTiles } from './tiles.tsx';

type Prompt = NonNullable<GameView['nightChoice']>;

/** The players named beside the visit, where the choice has any to name. One
 * who is visited is named already. */
export function useBeside(prompt: Prompt, picked: string[]) {
  const [named, setNamed] = useState<string[]>(prompt.choice?.also ?? []);
  const { also } = prompt;
  const chosen = named.filter((id) => !picked.includes(id));
  return {
    chosen,
    options: prompt.options
      .filter((p) => also?.players.includes(p.id) && !picked.includes(p.id))
      .map((p) => ({ ...p, eligible: true })),
    /** Nobody at all is named yet, and somebody has to be. */
    empty: !!also && !picked.length && !chosen.length,
    /** What stands here is what was sent. */
    sent: !also || chosen.join() === (prompt.choice?.also ?? []).join(),
    /** The part of the command it makes. */
    fields: also ? { also: chosen } : {},
    toggle: (id: string) =>
      setNamed(
        chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id],
      ),
  };
}

/** A second question under the visit: whom the ability reaches without one. */
export function BesideTiles({
  game,
  prompt,
  beside,
  onChoose,
}: {
  game: GameView;
  prompt: Prompt;
  beside: ReturnType<typeof useBeside>;
  onChoose: (id: string) => void;
}) {
  if (!prompt.also || !beside.options.length) return null;
  return (
    <section className="night-extra">
      <h3>{prompt.also.label}</h3>
      <ChoiceTiles
        game={game}
        label="Players to choose without a visit"
        options={beside.options}
        chosen={beside.chosen}
        onChoose={onChoose}
      />
    </section>
  );
}
