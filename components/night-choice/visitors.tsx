'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { Sheet } from '@/components/ui/sheet';
import type { GameView } from '@/lib/game/view';
import { ChoiceTiles } from './tiles.tsx';

type Prompt = NonNullable<GameView['nightChoice']>;

/** Where each visitor goes who is not to come, where the choice has any. */
export function useVisitors(prompt: Prompt) {
  const { visitors } = prompt;
  const before = prompt.choice?.sends ?? [];
  const [to, setTo] = useState<Record<string, string>>(() =>
    Object.fromEntries(before.map((x) => [x.visitor, x.to])),
  );
  const listOf = (at: Record<string, string>) =>
    (visitors ?? []).flatMap((v) =>
      at[v.id] ? [{ visitor: v.id, to: at[v.id] }] : [],
    );
  const sends = listOf(to);
  return {
    to,
    /** What stands here is what was sent. */
    sent:
      !visitors ||
      JSON.stringify(sends) ===
        JSON.stringify(
          listOf(Object.fromEntries(before.map((x) => [x.visitor, x.to]))),
        ),
    /** The part of the command it makes. */
    fields: visitors ? { sends } : {},
    send: (visitor: string, id: string) => setTo({ ...to, [visitor]: id }),
  };
}

/** One row for each player who is visiting: they come, or go to somebody else.
 * Opening a row offers the players there are to send them to. */
export function VisitorRows({
  game,
  prompt,
  visitors: { to, send },
  busy,
  onChange,
}: {
  game: GameView;
  prompt: Prompt;
  visitors: ReturnType<typeof useVisitors>;
  busy: boolean;
  onChange: () => void;
}) {
  // The visitor whose sheet is open. It keeps their name while it closes.
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(0);
  if (!prompt.visitors) return null;
  const nameFor = (id: string) =>
    prompt.options.find((p) => p.id === id)?.name ?? '';
  const row = prompt.visitors[asked];
  const choose = (id: string) => {
    send(row.id, id);
    setOpen(false);
    onChange();
  };
  return (
    <ul className="night-guesses night-visitors" aria-label="Your visitors">
      {prompt.visitors.map((v, i) => {
        const seat = game.players.find((p) => p.id === v.id);
        const goes = to[v.id] ? `Goes to ${nameFor(to[v.id])}` : 'Comes to you';
        return (
          <li className="panel night-guess" key={v.id}>
            <span className="guess-part">
              <span className="guess-picture">
                <PlayerAvatar
                  id={v.id}
                  avatar={seat?.avatar}
                  backdrop={seat?.backdrop}
                />
              </span>
              <strong>{v.name}</strong>
            </span>
            <button
              type="button"
              className="secondary guess-part"
              aria-haspopup="dialog"
              aria-label={`${v.name}: ${goes}`}
              disabled={busy}
              onClick={() => {
                setAsked(i);
                setOpen(true);
              }}
            >
              <span>{goes}</span>
              <ChevronDown aria-hidden="true" />
            </button>
          </li>
        );
      })}
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={`Send ${row.name} to…`}
        footer={
          <button
            type="button"
            className="secondary full"
            onClick={() => choose('')}
          >
            Let them come to you
          </button>
        }
      >
        <ChoiceTiles
          game={game}
          label={`Send ${row.name} to`}
          options={prompt.options
            .filter((p) => p.id !== game.me && p.id !== row.id)
            .map((p) => ({ ...p, eligible: row.to.includes(p.id) }))}
          chosen={[to[row.id] ?? '']}
          onChoose={choose}
        />
      </Sheet>
    </ul>
  );
}
