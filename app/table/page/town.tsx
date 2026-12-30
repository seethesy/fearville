'use client';
// What a player's day page shows of the table: who the night took, everyone
// in seat order round the fire, and what is public about one player beside
// the viewer's own note.
import { useState } from 'react';
import { PlayerAvatar } from '@/components/player-avatar';
import { openNoteOn, useNotebook } from '@/components/player-notes';
import { CrossedPicture } from '@/components/table-marks/crossed-picture';
import { SeatRing } from '@/components/table-marks/seat-ring';
import { CometLine } from '@/components/comet-line';
import { Sheet } from '@/components/ui/sheet';
import { NIGHT_SKIPPED } from '@/lib/game/dawn-news';
import { role } from '@/lib/game/types';
import { confidenceLabel, markName, marksOf } from '@/lib/game/notebook';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { LifeState } from './play-seats.tsx';

type Player = GameView['players'][number];

const list = (names: string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** Who died in the night before this day, or that no one did, and what a Comet
 * found out: one short row that stays until night falls again. */
export function DawnRow({ game }: Pick<TableContext, 'game'>) {
  const dawn = game.dawnAnnouncement;
  if (!dawn) return null;
  return (
    <section className="panel dawn-row" aria-label="Last night">
      {dawn.names.length > 0 && (
        <span className="dawn-row-pictures">
          {dawn.names.map((name, i) => {
            const id = dawn.playerIds?.[i] ?? name;
            return (
              <CrossedPicture
                key={id}
                player={{
                  id,
                  avatar: game.players.find((p) => p.id === id)?.avatar,
                  backdrop: game.players.find((p) => p.id === id)?.backdrop,
                }}
              />
            );
          })}
        </span>
      )}
      <div className="dawn-row-words">
        <p>
          {dawn.skipped
            ? NIGHT_SKIPPED
            : dawn.names.length
              ? `${list(dawn.names)} died in the night.`
              : 'No one died in the night.'}
        </p>
        {dawn.comets?.map((found) => (
          <CometLine found={found} key={found.player} />
        ))}
      </div>
    </section>
  );
}

/** The living and the dead round the fire. A tap opens one of them. */
export function Town({
  game,
  setActiveTab,
}: Pick<TableContext, 'game' | 'setActiveTab'>) {
  const [open, setOpen] = useState<{ id: string } | null>(null);
  const [shown, setShown] = useState<Player | null>(null);
  const player = game.players.find((p) => p.id === open?.id) ?? null;
  // The sheet keeps its player while it slides away.
  if (player && player !== shown) setShown(player);
  const alive = game.players.filter((p) => p.alive).length;
  return (
    <>
      <SeatRing
        label="The town"
        seats={game.players.map((p) => ({
          seat: p.seat,
          player: {
            id: p.id,
            name: p.name,
            avatar: p.avatar,
            backdrop: p.backdrop,
            dead: !p.alive,
          },
          mine: p.id === game.me,
        }))}
        onSeat={(seat) => seat.player && setOpen({ id: seat.player.id })}
      >
        <p className="town-alive">
          <b className="figure">{alive}</b>
          <span>alive</span>
        </p>
      </SeatRing>
      {shown && (
        <PlayerSheet
          game={game}
          player={shown}
          open={!!player}
          onClose={() => setOpen(null)}
          goTo={(tab) => {
            setOpen(null);
            setActiveTab(tab);
          }}
        />
      )}
    </>
  );
}

/** What everyone knows of a player today, in short lines. */
function publicFacts(game: GameView, player: Player) {
  const name = (id: string) =>
    game.players.find((p) => p.id === id)?.name ?? 'The Storyteller';
  const votes = [...game.ballots, ...(game.active ? [game.active] : [])];
  return [
    !player.alive && (player.ghost ? 'Has a last vote' : 'Last vote used'),
    ...votes
      .filter((b) => b.target === player.id)
      .map((b) => `Nominated today by ${name(b.by)}`),
    ...votes
      .filter((b) => b.by === player.id)
      .map((b) => `Nominated ${name(b.target)} today`),
  ].filter((line): line is string => !!line);
}

/** One player: what is public, the viewer's own note, and the ways to write
 * to them that this table has. */
function PlayerSheet({
  game,
  player,
  open,
  onClose,
  goTo,
}: {
  game: GameView;
  player: Player;
  open: boolean;
  onClose: () => void;
  goTo: (tab: string) => void;
}) {
  const guess = useNotebook(game)?.players[player.id];
  const noted = [
    [
      role(guess?.role ?? '')?.name,
      guess?.role && confidenceLabel(guess.confidence),
    ]
      .filter(Boolean)
      .join(', '),
    ...marksOf(guess?.marks).map((m) => markName(m.label, m.nights)),
    guess?.note ?? '',
  ].filter(Boolean);
  const mine = player.id === game.me;
  const facts = publicFacts(game, player);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={mine ? `${player.name} (you)` : player.name}
      lead={
        <PlayerAvatar
          id={player.id}
          avatar={player.avatar}
          backdrop={player.backdrop}
          dead={!player.alive}
        />
      }
      footer={
        !mine && (
          <>
            {game.online && (
              <button
                type="button"
                className="secondary full"
                onClick={() => goTo('messages')}
              >
                Go to the Village Square
              </button>
            )}
            <button
              type="button"
              className="secondary full"
              onClick={() => {
                openNoteOn(player.id);
                goTo('seats');
              }}
            >
              {noted.length ? 'Change your note' : 'Write a note'}
            </button>
          </>
        )
      }
    >
      <div className="town-player">
        <p className="town-player-life">
          <span>Seat {player.seat}</span>
          <LifeState alive={player.alive} />
        </p>
        {facts.map((fact) => (
          <p key={fact}>{fact}</p>
        ))}
        {!mine && (
          <p className="town-player-note">
            <span className="muted">Your note</span>
            {(noted.length ? noted : ['Nothing yet']).map((line) => (
              <strong key={line}>{line}</strong>
            ))}
          </p>
        )}
      </div>
    </Sheet>
  );
}

/** A dead player's own row: their picture in gray and their last vote. */
export function DeadRow({ game }: Pick<TableContext, 'game'>) {
  const me = game.players.find((p) => p.id === game.me);
  if (!me || me.alive) return null;
  return (
    <section className="panel dead-row" aria-label="You are dead">
      <PlayerAvatar id={me.id} avatar={me.avatar} backdrop={me.backdrop} dead />
      <div>
        <h2>You are dead</h2>
        <p>
          {me.ghost
            ? 'You have one last vote.'
            : 'You have used your last vote.'}
        </p>
      </div>
    </section>
  );
}
