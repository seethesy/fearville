'use client';
// The Players tab: one row per seat with the role this player guesses for
// them. An opened row edits the guess (a role list in a dialog), how sure it
// is, and a note about that player.
import { useEffect, useId, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  CircleHelp,
  Ghost,
  WandSparkles,
} from 'lucide-react';
import { role } from '@/lib/game/types';
import type { Notebook, PlayerNote } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import {
  confidenceLabel,
  lastMarkedNight,
  markName,
  MARKS,
  marksOf,
  PLAYER_NOTE_LIMIT,
  shortNights,
  toggleMark,
  type MarkKind,
} from '@/lib/game/notebook';
import { BubblePicker } from '@/components/bubble-picker';
import { PlayerAvatar } from '@/components/player-avatar';
import { FitName } from '@/components/fit-name';
import { RoleIcon } from '@/components/role-icon';
import { RoleGuessDialog } from './role-list.tsx';
import { wantedNote } from './store.ts';
import { useExpand } from '@/hooks/use-tap';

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
  const [openId, setOpenId] = useState<string | null>(
    () => wantedNote() || null,
  );
  const list = useRef<HTMLUListElement>(null);
  // Opened from a player's sheet: that player's row comes into view.
  useEffect(() => {
    if (wantedNote(true))
      list.current
        ?.querySelector('[aria-expanded="true"]')
        ?.scrollIntoView({ block: 'center' });
  }, []);
  const row = useExpand(openId);
  // The player whose role list is open.
  const [listFor, setListFor] = useState<string | null>(null);
  // The mark whose night picker is open, under the opened player.
  const [marking, setMarking] = useState<MarkKind | null>(null);
  // Nights played so far: Night 1 to the current night, or to the latest
  // night already marked (after a rewind) so that mark can be taken off.
  const lastNight = Math.max(game.night, lastMarkedNight(notes));
  const nights = Array.from({ length: Math.max(0, lastNight) }, (_, i) => ({
    value: String(i + 1),
    label: `Night ${i + 1}`,
  }));
  const players = [...game.players].sort((a, b) => a.seat - b.seat);
  const entryOf = (id: string) => notes.players[id] ?? blank;
  const change = (id: string, value: Partial<PlayerNote>) =>
    update({
      ...notes,
      players: { ...notes.players, [id]: { ...entryOf(id), ...value } },
    });
  const listed = players.find((p) => p.id === listFor);
  return (
    <section className="notes-players" aria-label="Players">
      <ul className="notes-player-list" ref={list}>
        {players.map((p) => {
          const entry = entryOf(p.id);
          const guessed = role(entry.role);
          const open = openId === p.id;
          const editor = `${base}-${p.id}`;
          return (
            <li
              className={'panel notes-player' + (open ? ' frame-gold' : '')}
              key={p.id}
            >
              <button
                type="button"
                className="notes-player-row"
                aria-expanded={open}
                aria-controls={open ? editor : undefined}
                onClick={() => {
                  setOpenId(open ? null : p.id);
                  setMarking(null);
                }}
              >
                <span className="notes-seat-number">{p.seat}</span>
                <span className="notes-avatar">
                  <PlayerAvatar
                    avatar={p.avatar}
                    backdrop={p.backdrop}
                    id={p.id}
                    dead={!p.alive}
                  />
                </span>
                <span className="notes-player-name">
                  <strong>{p.name}</strong>
                  <small>
                    {p.alive ? 'Alive' : 'Dead'}
                    {p.departed ? ' · Left table' : ''}
                  </small>
                </span>
                <span className="notes-chips">
                  {p.id === game.me ? (
                    <span className="notes-guess is-you">You</span>
                  ) : (
                    <GuessChip entry={entry} />
                  )}
                  {marksOf(entry.marks).map((m) => (
                    <span
                      key={m.kind}
                      className="notes-mark"
                      data-mark={m.kind}
                    >
                      <MarkIcon kind={m.kind} />
                      <span className="sr-only">
                        {markName(m.label, m.nights)}
                      </span>
                      <span aria-hidden="true">
                        {m.label} {shortNights(m.nights)}
                      </span>
                    </span>
                  ))}
                </span>
                <ChevronDown aria-hidden="true" className="notes-chevron" />
              </button>
              {row.shown === p.id && (
                <div
                  className={
                    'notes-player-editor tap-expand' +
                    (row.closing ? ' is-closing' : '')
                  }
                  id={editor}
                  inert={row.closing || undefined}
                >
                  <div className="notes-guess-row">
                    <button
                      type="button"
                      className="notes-role-trigger fit-box"
                      aria-haspopup="dialog"
                      aria-expanded={listFor === p.id}
                      aria-label={`Role guess for ${p.name}: ${guessed?.name ?? 'No guess'}`}
                      disabled={!ready}
                      onClick={() => setListFor(p.id)}
                    >
                      {/* A guess about another player: never a team color. */}
                      {guessed && <RoleIcon role={guessed.id} tone="neutral" />}
                      <FitName
                        name={guessed?.name ?? 'No guess'}
                        className="notes-role-name"
                      />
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
                  <div className="notes-mark-row">
                    {MARKS.map((m) => {
                      const marked = entry.marks?.[m.kind] ?? [];
                      const showing = marking === m.kind;
                      return (
                        <button
                          key={m.kind}
                          type="button"
                          className="notes-mark-button"
                          data-mark={marked.length ? m.kind : undefined}
                          aria-expanded={showing}
                          aria-controls={
                            showing ? `${editor}-${m.kind}` : undefined
                          }
                          aria-label={
                            marked.length ? markName(m.label, marked) : m.label
                          }
                          disabled={!ready || !nights.length}
                          onClick={() => setMarking(showing ? null : m.kind)}
                        >
                          <MarkIcon kind={m.kind} />
                          <span className="notes-mark-label">
                            {marked.length
                              ? `${m.label} · ${shortNights(marked)}`
                              : m.label}
                          </span>
                          <ChevronDown aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                  {marking && (
                    <div className="notes-nights" id={`${editor}-${marking}`}>
                      <BubblePicker
                        kind="plain"
                        label={`${MARKS.find((m) => m.kind === marking)!.label} on`}
                        options={nights}
                        value=""
                        values={(entry.marks?.[marking] ?? []).map(String)}
                        disabled={!ready}
                        onChange={(night) =>
                          change(p.id, {
                            marks: toggleMark(
                              entry.marks,
                              marking,
                              Number(night),
                            ),
                          })
                        }
                      />
                    </div>
                  )}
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
      <RoleIcon role={guessed.id} tone="neutral" />
      <span className="notes-guess-name">{guessed.name}</span>
      {sure && <span className="sr-only">, {sure.toLowerCase()}</span>}
    </span>
  );
}

function MarkIcon({ kind }: { kind: MarkKind }) {
  return kind === 'cursed' ? (
    <WandSparkles aria-hidden="true" />
  ) : (
    <Ghost aria-hidden="true" />
  );
}
