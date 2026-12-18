'use client';
// The Players tab: one row per seat with the role this player guesses for
// them. An opened row edits the guess (a role list in a dialog), how sure it
// is, and a note about that player.
import { useId, useState } from 'react';
import { Check, ChevronDown, CircleHelp } from 'lucide-react';
import { role } from '@/lib/game/types';
import type { Notebook, PlayerNote } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { confidenceLabel, PLAYER_NOTE_LIMIT } from '@/lib/game/notebook';
import { PlayerAvatar } from '@/components/player-avatar';
import { RoleIcon } from '@/components/role-icon';
import { RoleGuessDialog } from './role-list.tsx';

const blank: PlayerNote = { role: '', confidence: '' };

export function NotesPlayers({
  game,
  notes,
  ready,
  update,
}: {
  game: GameView;
  notes: Notebook;
  ready: boolean;
  update: (next: Notebook) => void;
}) {
  const base = useId();
  const [openId, setOpenId] = useState<string | null>(null);
  // The player whose role list is open.
  const [listFor, setListFor] = useState<string | null>(null);
  const players = [...game.players].sort((a, b) => a.seat - b.seat);
  const entryOf = (id: string) => notes.players[id] ?? blank;
  const change = (id: string, value: Partial<PlayerNote>) =>
    update({
      ...notes,
      players: { ...notes.players, [id]: { ...entryOf(id), ...value } },
    });
  const listed = players.find((p) => p.id === listFor);
  return (
    <section className="panel notes-players" aria-label="Players">
      <ul className="notes-player-list">
        {players.map((p) => {
          const entry = entryOf(p.id);
          const guessed = role(entry.role);
          const open = openId === p.id;
          const editor = `${base}-${p.id}`;
          return (
            <li className="notes-player" key={p.id}>
              <button
                type="button"
                className="notes-player-row"
                aria-expanded={open}
                aria-controls={open ? editor : undefined}
                onClick={() => setOpenId(open ? null : p.id)}
              >
                <span className="notes-seat-number">{p.seat}</span>
                <span className="notes-avatar">
                  <PlayerAvatar avatar={p.avatar} id={p.id} dead={!p.alive} />
                </span>
                <span className="notes-player-name">
                  <strong>{p.name}</strong>
                  <small>
                    {p.alive ? 'Alive' : 'Dead'}
                    {p.departed ? ' · Left table' : ''}
                  </small>
                </span>
                {p.id === game.me ? (
                  <span className="notes-guess is-you">You</span>
                ) : (
                  <GuessChip entry={entry} />
                )}
                <ChevronDown aria-hidden="true" className="notes-chevron" />
              </button>
              {open && (
                <div className="notes-player-editor" id={editor}>
                  <div className="notes-guess-row">
                    <button
                      type="button"
                      className="notes-role-trigger"
                      aria-haspopup="dialog"
                      aria-expanded={listFor === p.id}
                      aria-label={`Role guess for ${p.name}: ${guessed?.name ?? 'No guess'}`}
                      disabled={!ready}
                      onClick={() => setListFor(p.id)}
                    >
                      {guessed && <RoleIcon role={guessed.id} />}
                      <span className="notes-role-name">
                        {guessed?.name ?? 'No guess'}
                      </span>
                      <ChevronDown aria-hidden="true" />
                    </button>
                    <fieldset
                      className="note-confidence"
                      aria-label={`How sure about ${p.name}`}
                    >
                      {(
                        [
                          ['suspected', 'suspect-role'],
                          ['confirmed', 'confirm-role'],
                        ] as const
                      ).map(([value, className]) => (
                        <button
                          key={value}
                          type="button"
                          className={className}
                          disabled={!ready}
                          aria-pressed={entry.confidence === value}
                          onClick={() =>
                            change(p.id, {
                              confidence:
                                entry.confidence === value ? '' : value,
                            })
                          }
                        >
                          {confidenceLabel(value)}
                        </button>
                      ))}
                    </fieldset>
                  </div>
                  <textarea
                    className="notes-player-note"
                    aria-label={`Note about ${p.name}`}
                    placeholder={`Note about ${p.name}…`}
                    rows={2}
                    maxLength={PLAYER_NOTE_LIMIT}
                    disabled={!ready}
                    value={entry.note ?? ''}
                    onChange={(e) => change(p.id, { note: e.target.value })}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <RoleGuessDialog
        game={game}
        player={listed ?? null}
        notes={notes}
        onClose={() => setListFor(null)}
        onPick={(id, value) => {
          const entry = entryOf(id);
          // A new guess starts as Maybe; "No guess" clears how sure it was.
          change(id, {
            role: value,
            confidence: value ? entry.confidence || 'suspected' : '',
          });
          setListFor(null);
        }}
      />
    </section>
  );
}

/** A closed row's guess: the role, with a check when Confirmed and a
 * question mark when Maybe. */
function GuessChip({ entry }: { entry: PlayerNote }) {
  const guessed = role(entry.role);
  if (!guessed)
    return (
      <span className="notes-guess" data-confidence="none">
        No guess
      </span>
    );
  const sure = confidenceLabel(entry.confidence);
  return (
    <span className="notes-guess" data-confidence={entry.confidence || 'none'}>
      {entry.confidence === 'confirmed' && <Check aria-hidden="true" />}
      {entry.confidence === 'suspected' && <CircleHelp aria-hidden="true" />}
      <span className="notes-guess-name">{guessed.name}</span>
      {sure && <span className="sr-only">, {sure.toLowerCase()}</span>}
    </span>
  );
}
