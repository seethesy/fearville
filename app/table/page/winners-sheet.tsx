'use client';
// The Storyteller names who won, or corrects it once the game has ended.
// Nothing reaches a player before the red button. Storyteller only.
import { useEffect, useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { WinnerList } from '@/components/session-recap/winners';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import { Sheet } from '@/components/ui/sheet';
import { role, type Control } from '@/lib/game/types';
import { type TableContext } from './display.tsx';
import { type Values } from './fields.tsx';
import { controlValues } from './pending.ts';
import {
  SIDE_NAME,
  SIDE_WINS,
  sidesOf,
  travelersOf,
  winnersChanged,
  winnersOf,
  type Side,
} from './winners-form.ts';

type WinnersSheetProps = Pick<
  TableContext,
  | 'game'
  | 'selected'
  | 'setSelected'
  | 'submit'
  | 'controlPending'
  | 'socket'
  | 'setActiveTab'
>;

export function WinnersSheet(props: WinnersSheetProps) {
  const { selected, setSelected } = props;
  const end = selected?.action === 'end' ? selected : null;
  // The sheet keeps what it shows while it slides away.
  const [shown, setShown] = useState<Control | null>(null);
  if (end && end !== shown) setShown(end);
  if (!shown) return null;
  return (
    <WinnersForm
      {...props}
      control={shown}
      open={!!end}
      close={() => setSelected(null)}
      gone={() => setShown(null)}
    />
  );
}

function WinnersForm({
  game,
  control,
  open,
  close,
  gone,
  submit,
  controlPending,
  socket,
  setActiveTab,
}: WinnersSheetProps & {
  control: Control;
  open: boolean;
  close: () => void;
  /** Runs once the sheet is out of sight. */
  gone: () => void;
}) {
  const [values, setValues] = useState<Values>(() => controlValues(control));
  const [refused, setRefused] = useState('');
  // Only a game that has ended comes with its winner filled in.
  const correcting = !!control.fields[0].value;
  const side = (values.winner || null) as Side | null;
  const rules = game.rulesWinner?.toLowerCase();
  // Nobody wins beside a Jester.
  const travelers = side === 'jester' ? [] : travelersOf(control, game.players);
  const winners = winnersOf(control, values, game.players);
  const pending = controlPending(control, values);
  const change = (key: string, value: Values[string]) => {
    setRefused('');
    setValues((v) => ({ ...v, [key]: value }));
  };
  // The answer to an earlier try can arrive after a lost connection, and
  // another device can end the game: what this sheet asks is then settled.
  const settled = correcting !== (game.phase === 'ended');
  useEffect(() => {
    if (open && settled && pending === 'idle') close();
  }, [open, settled, pending, close]);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && pending !== 'sending') close();
      }}
      onOpenChangeComplete={(isOpen) => !isOpen && gone()}
      title={correcting ? 'Correct the winner' : 'Who won?'}
      footer={
        <>
          {refused && (
            <p role="alert" className="error">
              {refused}
            </p>
          )}
          <p className="hint">{control.description}</p>
          <button
            type="button"
            className={
              'danger full' + (pending === 'sending' ? ' action-pending' : '')
            }
            aria-busy={pending === 'sending' || undefined}
            disabled={
              !socket.connected ||
              pending !== 'idle' ||
              !side ||
              (correcting && !winnersChanged(control, values))
            }
            onClick={async () => {
              const error = await submit(control, values, true);
              setRefused(error);
              if (!error) setActiveTab('flow');
            }}
          >
            <ActionLabel state={pending}>
              {side ? SIDE_WINS[side] : 'Choose who won'}
            </ActionLabel>
          </button>
        </>
      }
    >
      <div className="winners-sheet">
        <fieldset className="winner-sides">
          <legend className="sr-only">The side that won</legend>
          {sidesOf(control).map((s) => (
            <button
              key={s}
              type="button"
              className="winner-side"
              data-side={s}
              aria-pressed={side === s}
              onClick={() => change('winner', s)}
            >
              <strong>{SIDE_NAME[s]}</strong>
              {rules === s && <span className="chip">By the rules</span>}
            </button>
          ))}
        </fieldset>
        {travelers.length > 0 && (
          <section>
            <h3>Travelers who win</h3>
            <PlayerTiles label="Travelers who win">
              {travelers.map(({ player, field }) => (
                <PlayerTile
                  key={player.id}
                  player={{ ...player, dead: !player.alive }}
                  chosen={!!values[field.key]}
                  note={
                    <small>
                      {role(player.role ?? '')?.name}
                      {!correcting && field.value && ' · By the rules'}
                    </small>
                  }
                  onChoose={() => change(field.key, !values[field.key])}
                />
              ))}
            </PlayerTiles>
          </section>
        )}
        {side && (
          <section aria-labelledby="winners-now">
            <h3 id="winners-now">Winners</h3>
            <WinnerList
              winners={winners.map((p) => ({
                ...p,
                role: role(p.role ?? '')?.name,
                team: role(p.role ?? '')?.team,
              }))}
            />
          </section>
        )}
      </div>
    </Sheet>
  );
}
