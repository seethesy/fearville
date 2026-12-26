'use client';
import { GlossaryText } from '@/components/glossary-text';
import { eligibleField } from '@/lib/game/choices';
import { choosable } from '@/lib/game/eligibility';
import { Check, LoaderCircle, X } from 'lucide-react';
import { voteChoice } from '@/lib/game/view/fields';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { FieldInput } from './fields.tsx';
import { DealStrength } from './deal-strength.tsx';
import { type TableContext } from './display.tsx';
import { ActionLabel } from '@/components/action-label';
export function TableActionDialog({
  selected,
  controlPending,
  setSelected,
  submit,
  socket,
  game,
  values,
  setValues,
  error,
  checkConfirmation,
}: Pick<
  TableContext,
  | 'selected'
  | 'controlPending'
  | 'setSelected'
  | 'submit'
  | 'socket'
  | 'game'
  | 'values'
  | 'setValues'
  | 'error'
  | 'checkConfirmation'
>) {
  // Dealing needs every required setup pick, override or not. Saving the
  // picks lists those still empty but saves the rest.
  const missingPicks =
    selected?.action === 'start' || selected?.action === 'saveSetup'
      ? selected.fields
          .filter((f) => f.type === 'select' && f.required && !values[f.key])
          .map((f) => f.label)
      : [];
  const blocked = selected?.action === 'start' && missingPicks.length > 0;
  // Apply shows the pending state of this dialog's own action. A
  // conflicting action already in flight disables it until that one's ack.
  const pending = selected ? controlPending(selected, values) : 'idle';
  const sending = pending === 'sending';
  return (
    <Dialog
      open={!!selected && !['edit', 'end'].includes(selected.action)}
      onOpenChange={(v) => {
        if (!v && !sending) setSelected(null);
      }}
    >
      <DialogContent className="action-dialog">
        <DialogHeader>
          <DialogTitle>{selected?.title}</DialogTitle>
          <DialogDescription>
            {selected && <GlossaryText text={selected.description} />}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {(selected?.action === 'start' ||
            selected?.action === 'saveSetup') && (
            <DealStrength game={game} values={values} />
          )}
          {selected?.fields.map((f) => (
            <FieldInput
              key={f.key}
              field={eligibleField(f, selected, values, game)}
              value={values[f.key]}
              override={!!values.override}
              players={game.players}
              script={game.script}
              storyteller={!!game.host}
              onChange={(v) => {
                const next = { ...values, [f.key]: v };
                if (selected.action === 'vote' && f.key === 'player')
                  next.yes = voteChoice(game?.active?.votes, String(v));
                for (const field of selected.fields) {
                  const options = eligibleField(
                    field,
                    selected,
                    next,
                    game,
                  ).options;
                  // Clear a pick the form no longer allows: gone, or greyed
                  // out, for example after unticking the override.
                  if (
                    options &&
                    next[field.key] &&
                    !options.some(
                      (o) =>
                        o.value === String(next[field.key]) &&
                        choosable(o, !!next.override),
                    )
                  )
                    next[field.key] = '';
                }
                setValues(next);
              }}
            />
          ))}
          {missingPicks.length > 0 && (
            <output className="hint missing-picks">
              Still to choose: {missingPicks.join('; ')}.
            </output>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {checkConfirmation ? (
            <div className="confirmation-actions">
              <button
                type="button"
                className="confirmation-no"
                aria-label="Cancel"
                disabled={sending || !socket.connected}
                onClick={() => setSelected(null)}
              >
                <X aria-hidden="true" />
              </button>
              <button
                className={
                  'confirmation-yes' + (sending ? ' action-pending' : '')
                }
                aria-label={
                  sending ? 'Sending…' : pending === 'done' ? 'Done' : 'Confirm'
                }
                aria-busy={sending || undefined}
                disabled={pending !== 'idle' || !socket.connected || blocked}
              >
                {sending ? (
                  <LoaderCircle className="action-spinner" aria-hidden="true" />
                ) : (
                  <Check
                    key={pending}
                    className={pending === 'done' ? 'tap-check' : undefined}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          ) : (
            <button
              className={'primary full' + (sending ? ' action-pending' : '')}
              aria-busy={sending || undefined}
              disabled={pending !== 'idle' || !socket.connected || blocked}
            >
              <ActionLabel state={pending}>
                {selected?.submitLabel || selected?.title || 'Apply'}
              </ActionLabel>
            </button>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
