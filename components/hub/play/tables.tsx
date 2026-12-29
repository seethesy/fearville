'use client';
import type { AccountView } from '@/components/account-panel';
import { ActionLabel } from '@/components/action-label';
import { StorytellerPicture } from '@/components/storyteller-face';
import { SCRIPTS, type RoleScript } from '@/lib/game/types/setup';
import { tableTitle, type SeatedTable } from '@/lib/session-client';

/** Where a game stands, in the words of the table's own banner. */
export function standing({ phase, day, night }: SeatedTable) {
  if (phase === 'lobby') return 'Lobby';
  if (phase === 'night') return `Night ${night}`;
  return `Day ${day}`;
}
const seated = (players: number) =>
  players === 1 ? '1 player' : `${players} players`;

/** The table this device sits at, and the way back to it. */
export function RejoinFrame({
  table,
  lit,
  busy,
  pending,
  onRejoin,
}: {
  table: SeatedTable;
  /** The next step on the page: not while another table's code is in. */
  lit: boolean;
  busy: boolean;
  /** Busy with the way back. */
  pending: boolean;
  onRejoin: () => void;
}) {
  return (
    <section className="resume-banner" aria-label="Your table">
      <StorytellerPicture
        avatar={table.hostAvatar}
        backdrop={table.hostBackdrop}
      />
      <div>
        <strong>
          {table.host ? 'Your table' : tableTitle(table.hostName)}
        </strong>
        <small>
          {standing(table)} · {seated(table.players)}
        </small>
        <small>{table.scriptName}</small>
        {(table.host || table.observer) && (
          <small className="resume-part">
            {table.host ? 'You are the Storyteller' : 'You are an observer'}
          </small>
        )}
      </div>
      <button
        type="button"
        className={`${lit ? 'primary' : 'secondary'} button-small${pending ? ' action-pending' : ''}`}
        disabled={busy}
        onClick={onRejoin}
      >
        <ActionLabel state={pending ? 'sending' : 'idle'} sending="Opening…">
          Rejoin
        </ActionLabel>
      </button>
    </section>
  );
}

type SavedSeat = AccountView['seats'][number];
const PHASES: Record<string, string> = {
  lobby: 'Lobby',
  night: 'Night',
  ended: 'Game over',
};

/** Open tables the account has a seat at, each with its way back. */
export function OtherTables({
  seats,
  title,
  busy,
  pending,
  onResume,
}: {
  seats: SavedSeat[];
  title: string;
  busy: boolean;
  /** The seat the page is on its way to. */
  pending: string;
  onResume: (seat: string) => void;
}) {
  if (!seats.length) return null;
  return (
    <section className="panel other-tables" aria-labelledby="tables-title">
      <h2 id="tables-title">{title}</h2>
      {seats.map((seat) => (
        <div className="other-table" key={seat.id}>
          <div>
            <strong>
              {seat.host ? 'Your table' : tableTitle(seat.hostName)}
            </strong>
            <small>
              {[
                PHASES[seat.phase] ?? 'Day',
                seat.players !== undefined && seated(seat.players),
                seat.script &&
                  (SCRIPTS[seat.script as RoleScript] ?? seat.script),
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
            <small>
              {seat.code}
              {!!seat.host && ' · You are the Storyteller'}
            </small>
          </div>
          <button
            type="button"
            className={
              pending === seat.id
                ? 'secondary button-small action-pending'
                : 'secondary button-small'
            }
            aria-label={`Rejoin ${seat.code}`}
            disabled={busy}
            onClick={() => onResume(seat.id)}
          >
            <ActionLabel
              state={pending === seat.id ? 'sending' : 'idle'}
              sending="Opening…"
            >
              Rejoin
            </ActionLabel>
          </button>
        </div>
      ))}
    </section>
  );
}
