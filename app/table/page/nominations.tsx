'use client';
// A player's nomination: a tile for everyone at the table and one button
// that names the choice, or why this player cannot nominate now.
import { useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import type { Control } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { controlValues } from './pending.ts';

/**
 * The nominee this player has chosen and not sent. When someone else's
 * nomination opens a defense first, the choice is dropped and `beaten` says
 * so for as long as that defense lasts.
 */
export function useNomineeChoice(game: GameView, name: (id: string) => string) {
  const target = game.active?.target;
  const [state, setState] = useState({ target, choice: '', beaten: '' });
  if (state.target !== target) {
    const by = game.active?.by;
    setState({
      target,
      choice: '',
      beaten:
        state.choice && by && target && by !== game.me
          ? `${name(by)} nominated ${name(target)} first. You can still nominate later today.`
          : '',
    });
  }
  return {
    choice: state.choice,
    beaten: state.beaten,
    choose: (choice: string) => setState((old) => ({ ...old, choice })),
  };
}

/** Why a player cannot be nominated now, or ''. */
function whyNot(player: GameView['players'][number], open: Set<string>) {
  if (player.nominated) return 'Already nominated today';
  if (!player.alive) return 'Dead';
  return open.has(player.id) ? '' : 'Can’t be nominated';
}

export function Nominations({
  game,
  control,
  choice,
  choose,
  submit,
  controlPending,
  online,
}: Pick<TableContext, 'game' | 'submit' | 'controlPending'> & {
  control: Control;
  choice: string;
  choose: (id: string) => void;
  online: boolean;
}) {
  const [refused, setRefused] = useState('');
  const open = new Set(
    control.fields
      .find((f) => f.key === 'target')
      ?.options?.map((o) => o.value),
  );
  const chosen = game.players.find((p) => p.id === choice && open.has(p.id));
  const payload = { ...controlValues(control), target: chosen?.id ?? '' };
  const pending = controlPending(control, payload);
  return (
    <section className="nominations" aria-label="Nominate a player">
      <PlayerTiles label="Nominee" across={game.players.length > 12 ? 4 : 3}>
        {game.players.map((p) => (
          <PlayerTile
            key={p.id}
            player={{
              ...p,
              name: p.id === game.me ? 'You' : p.name,
              dead: !p.alive,
            }}
            chosen={chosen?.id === p.id}
            unavailable={
              // The tile sent keeps its look until the answer comes.
              chosen?.id === p.id ? undefined : whyNot(p, open) || undefined
            }
            onChoose={() => {
              setRefused('');
              choose(chosen?.id === p.id ? '' : p.id);
            }}
          />
        ))}
      </PlayerTiles>
      <div className="day-actions">
        {refused && (
          <p className="error" role="alert">
            {refused}
          </p>
        )}
        <button
          type="button"
          className={
            'primary' + (pending === 'sending' ? ' action-pending' : '')
          }
          aria-busy={pending === 'sending' || undefined}
          disabled={!chosen || !online || pending !== 'idle'}
          onClick={async () => {
            setRefused('');
            setRefused(await submit(control, payload, true));
          }}
        >
          <ActionLabel state={pending}>
            {!chosen
              ? 'Choose a player'
              : chosen.id === game.me
                ? 'Nominate yourself'
                : `Nominate ${chosen.name}`}
          </ActionLabel>
        </button>
      </div>
    </section>
  );
}

/** Why the viewer has no nomination to make while nominations are open. */
export function noNominationText(game: GameView) {
  const me = game.players.find((p) => p.id === game.me);
  if (me && !me.alive) return 'The dead can’t nominate.';
  if (me?.hasNominated) return 'You have nominated someone today.';
  return 'You can’t nominate now.';
}
