'use client';
import { useState } from 'react';
import { ChevronRight, MessageSquare } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { useMessagePreferences } from '@/components/message-preferences';
import type { Control } from '@/lib/game/types';
import { DeclareSheet } from './declare-for.tsx';
import { type TableContext } from './display.tsx';
import { NewTarget } from './new-target.tsx';
import { NightQuestions } from './oracle-questions.tsx';
import { controlValues } from './pending.ts';

/**
 * What the table wants from the Storyteller now, above the town:
 * a declaration waiting for its ruling, a new target to pick and unread private messages first, then
 * the form to declare for a player, the day abilities they can record, and the day's reminders as text. Null
 * when there is nothing.
 */
export function DayNeeds({
  game,
  controls,
  hints,
  open,
  setChatPlayer,
  setActiveTab,
  submit,
  controlPending,
  socket,
  refresh,
}: Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'open'
  | 'setChatPlayer'
  | 'setActiveTab'
  | 'submit'
  | 'controlPending'
  | 'socket'
> & {
  /** Declarations and day abilities. */
  controls: Control[];
  hints: string[];
}) {
  const { prefs } = useMessagePreferences(game.code, game.me);
  const [declaring, setDeclaring] = useState(false);
  const unread = game.players
    .map((p) => ({
      ...p,
      unread: game.messages.filter(
        (m) => m.from === p.id && m.to === 'host' && !prefs.read.includes(m.id),
      ).length,
    }))
    .filter((p) => p.unread);
  const rule = controls.find((c) => c.action === 'ruleClaim');
  const targets = controls.filter((c) => c.action === 'newTarget');
  const waiting = controls.filter(
    (c) => c.waiting && c !== rule && !targets.includes(c),
  );
  const declare = controls.find((c) => c.action === 'recordClaim');
  // While something else has to be settled first the form is not offered; one
  // that is open says so.
  const offered = declare && !declare.reason;
  const abilities = controls.filter((c) => !c.waiting && c !== declare);
  const form = declaring && declare && (
    <DeclareSheet
      control={declare}
      {...{ game, submit, controlPending, socket }}
      onClosed={() => setDeclaring(false)}
    />
  );
  const nothing =
    !offered &&
    !controls.some((c) => c !== declare) &&
    !unread.length &&
    !hints.length &&
    !game.oracleSheets?.length;
  if (nothing) return form || null;
  return (
    <>
      <section className="panel day-needs" aria-labelledby="day-needs-title">
        <h2 id="day-needs-title">For you now</h2>
        {rule && (
          <WaitingClaim
            key={game.waitingClaim?.id}
            control={rule}
            {...{ game, open, submit, controlPending, socket }}
          />
        )}
        {targets.map((c) => (
          <NewTarget
            key={controlValues(c).player as string}
            control={c}
            {...{ game, submit, controlPending, socket }}
          />
        ))}
        <NightQuestions {...{ game, refresh, socket }} />
        {(waiting.length > 0 || unread.length > 0) && (
          <ul className="need-rows">
            {waiting.map((c) => (
              <li key={c.action}>
                <button
                  type="button"
                  className="need-row is-lit"
                  onClick={() => open(c)}
                >
                  <strong>{c.title}</strong>
                  <ChevronRight aria-hidden="true" />
                </button>
              </li>
            ))}
            {unread.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="need-row"
                  onClick={() => {
                    setChatPlayer(p.id);
                    setActiveTab('messages');
                  }}
                >
                  <MessageSquare aria-hidden="true" />
                  <strong>
                    {p.unread === 1
                      ? `Message from ${p.name}`
                      : `${p.unread} messages from ${p.name}`}
                  </strong>
                  <ChevronRight aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {hints.map((h) => (
          <p className="day-hint" key={h}>
            {h}
          </p>
        ))}
        {(offered || abilities.length > 0) && (
          <div className="day-abilities">
            {offered && (
              <button
                type="button"
                className="secondary"
                aria-haspopup="dialog"
                onClick={() => setDeclaring(true)}
              >
                {declare.title}
              </button>
            )}
            {abilities.map((c) => (
              <button
                type="button"
                className="secondary"
                key={c.action}
                onClick={() => open(c)}
              >
                {c.title}
              </button>
            ))}
          </div>
        )}
      </section>
      {form}
    </>
  );
}

/** What was declared, whether it is true, and one button that carries out what
 * follows. Everybody else only ever hears the outcome. */
function WaitingClaim({
  game,
  control,
  open,
  submit,
  controlPending,
  socket,
}: Pick<
  TableContext,
  'game' | 'open' | 'submit' | 'controlPending' | 'socket'
> & { control: Control }) {
  const claim = game.waitingClaim;
  if (!claim) return null;
  const pending = controlPending(control);
  const off = !socket.connected || pending !== 'idle' || !!control.reason;
  return (
    <div className="need-claim" data-verdict={claim.verdict}>
      <p>{claim.said}</p>
      <p>
        <strong>{claim.text}</strong>
        {claim.count > 1 && ` ${claim.count - 1} more to rule on after this.`}
      </p>
      {control.reason && <p className="hint">{control.reason}</p>}
      <button
        type="button"
        className={claim.verdict === 'true' ? 'danger full' : 'secondary full'}
        disabled={off}
        onClick={() => void submit(control, controlValues(control))}
      >
        <ActionLabel state={pending}>
          {claim.result.replace(/\.$/, '')}
        </ActionLabel>
      </button>
      <button
        type="button"
        className="quiet-link"
        disabled={off}
        onClick={() => open(control)}
      >
        Overrule
      </button>
    </div>
  );
}
