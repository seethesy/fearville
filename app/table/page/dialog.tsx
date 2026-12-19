'use client';
import { useState } from 'react';
import { GlossaryText } from '@/components/glossary-text';
import { eligibleField } from '@/lib/game/choices';
import { choosable } from '@/lib/game/eligibility';
import { Check, LoaderCircle, X } from 'lucide-react';
import { role, type Control } from '@/lib/game/types';
import { voteChoice } from '@/lib/game/view/fields';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { FieldInput } from './fields.tsx';
import { DealStrength } from './deal-strength.tsx';
import { type TableContext } from './display.tsx';
import { ActionLabel } from '@/components/action-label';
import { controlValues } from './pending.ts';
export function TableActionDialog({
  selected,
  controlPending,
  actionPending,
  setSelected,
  actionControl,
  submit,
  confirmation,
  socket,
  game,
  open,
  name,
  followChoice,
  setFollowChoice,
  effectiveValues,
  setValues,
  error,
  checkConfirmation,
}: Pick<
  TableContext,
  | 'selected'
  | 'controlPending'
  | 'actionPending'
  | 'setSelected'
  | 'actionControl'
  | 'submit'
  | 'confirmation'
  | 'socket'
  | 'game'
  | 'open'
  | 'name'
  | 'followChoice'
  | 'setFollowChoice'
  | 'effectiveValues'
  | 'setValues'
  | 'error'
  | 'checkConfirmation'
>) {
  // Dealing needs every required setup pick, override or not. Saving the
  // picks lists those still empty but saves the rest.
  const missingPicks =
    actionControl?.action === 'start' || actionControl?.action === 'saveSetup'
      ? actionControl.fields
          .filter(
            (f) => f.type === 'select' && f.required && !effectiveValues[f.key],
          )
          .map((f) => f.label)
      : [];
  const blocked = actionControl?.action === 'start' && missingPicks.length > 0;
  // Apply shows the pending state of this dialog's own action. A
  // conflicting action already in flight disables it until that one's ack.
  const pending = actionControl
    ? controlPending(actionControl, effectiveValues)
    : 'idle';
  const sending = pending === 'sending';
  // An opened night task can also be skipped: a quieter control under
  // Resolve that asks first, so a mis-tap never skips a task.
  const skip =
    actionControl?.action === 'night'
      ? game.controls.find(
          (c) =>
            c.action === 'nightSkip' &&
            c.fields.some(
              (f) => f.key === 'task' && f.value === effectiveValues.task,
            ),
        )
      : undefined;
  const skipPending = skip ? controlPending(skip) : 'idle';
  // The confirmation belongs to the dialog it was asked from, so it never
  // reopens on a later task.
  const [skipFor, setSkipFor] = useState<Control | null>(null);
  const skipping = !!selected && skipFor === selected;
  const taskName =
    game.tasks.find((t) => t.key === effectiveValues.task)?.name ?? '';
  return (
    <Dialog
      open={!!selected}
      onOpenChange={(v) => {
        if (!v && !sending) setSelected(null);
      }}
    >
      <DialogContent className="action-dialog">
        <DialogHeader>
          <DialogTitle>{actionControl?.title}</DialogTitle>
          <DialogDescription>
            {actionControl && <GlossaryText text={actionControl.description} />}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {confirmation && (
            <>
              {confirmation.ability && (
                <div className="ability-reminder">
                  <strong>
                    {confirmation.playerName || 'Night task'} ability
                  </strong>
                  <p>
                    <GlossaryText text={confirmation.ability} />
                  </p>
                </div>
              )}
              <div className="status-bubbles" aria-label="Player status">
                {confirmation.statuses.map((status) => (
                  <button
                    type="button"
                    key={status.key}
                    className={
                      status.active ? 'status-active' : 'status-inactive'
                    }
                    disabled={
                      sending ||
                      !socket.connected ||
                      actionPending('setPlayerStatus', {
                        player: confirmation.playerId,
                      }) !== 'idle'
                    }
                    aria-pressed={status.active}
                    aria-label={
                      status.locked
                        ? `Edit ${confirmation.playerName}'s character`
                        : `${status.active ? 'Remove' : 'Add'} ${status.name.toLowerCase()} for ${confirmation.playerName}`
                    }
                    onClick={() => {
                      if (status.locked) {
                        const edit = game.controls.find(
                          (control) =>
                            control.action === 'edit' &&
                            control.fields[0]?.value === confirmation.playerId,
                        );
                        if (edit) open(edit);
                        return;
                      }
                      if (status.key === 'redirected' && !status.active) {
                        open({
                          action: 'setPlayerStatus',
                          title: `Redirect ${confirmation.playerName}`,
                          description:
                            'Choose the player whose ability receives the redirect.',
                          fields: [
                            {
                              key: 'player',
                              label: '',
                              type: 'hidden',
                              value: confirmation.playerId,
                            },
                            {
                              key: 'status',
                              label: '',
                              type: 'hidden',
                              value: status.key,
                            },
                            {
                              key: 'active',
                              label: '',
                              type: 'hidden',
                              value: true,
                            },
                            {
                              key: 'night',
                              label: '',
                              type: 'hidden',
                              value: game.night,
                            },
                            {
                              key: 'target',
                              label: 'Redirect target',
                              type: 'select',
                              required: true,
                              options: game.players
                                .filter(
                                  (player) =>
                                    player.id !== confirmation.playerId,
                                )
                                .map((player) => ({
                                  value: player.id,
                                  label: player.name,
                                })),
                              value:
                                game.players.find(
                                  (player) =>
                                    player.id !== confirmation.playerId,
                                )?.id ?? '',
                            },
                          ],
                        });
                        return;
                      }
                      void submit(
                        {
                          action: 'setPlayerStatus',
                          title: 'Change player state',
                          description: '',
                          fields: [],
                        },
                        {
                          player: confirmation.playerId,
                          status: status.key,
                          active: !status.active,
                          night: game.night,
                        },
                      );
                    }}
                  >
                    {status.active
                      ? status.name
                      : `Not ${status.name.toLowerCase()}`}
                  </button>
                ))}
              </div>
            </>
          )}
          {confirmation?.choice && (
            <div className="ballot-callout">
              <p>
                {confirmation.choice.pass
                  ? 'The player passed.'
                  : [
                      [
                        confirmation.choice.target,
                        confirmation.choice.target2,
                        confirmation.choice.target3 ?? '',
                      ].filter(Boolean).length
                        ? 'Player selected: ' +
                          [
                            confirmation.choice.target,
                            confirmation.choice.target2,
                            confirmation.choice.target3 ?? '',
                          ]
                            .filter(Boolean)
                            .map(name)
                            .join(', ') +
                          '.'
                        : '',
                      confirmation.choice.text
                        ? `Question: “${confirmation.choice.text}”`
                        : '',
                      confirmation.choice.guesses?.length
                        ? 'Guesses: ' +
                          confirmation.choice.guesses
                            .map(
                              (g) =>
                                `${name(g.player)} as ${role(g.role)?.name ?? g.role}`,
                            )
                            .join(', ') +
                          '.'
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
              </p>
              {!followChoice && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setFollowChoice(true)}
                >
                  Use player’s choice
                </button>
              )}
            </div>
          )}
          {(actionControl?.action === 'start' ||
            actionControl?.action === 'saveSetup') && (
            <DealStrength game={game} values={effectiveValues} />
          )}
          {actionControl?.fields.map((f) => (
            <FieldInput
              key={f.key}
              field={eligibleField(f, actionControl, effectiveValues, game)}
              value={effectiveValues[f.key]}
              override={!!effectiveValues.override}
              players={game.players}
              script={game.script}
              storyteller={!!game.host}
              onChange={(v) => {
                const next = { ...effectiveValues, [f.key]: v };
                if (['target', 'target2', 'target3'].includes(f.key))
                  setFollowChoice(false);
                if (actionControl.action === 'vote' && f.key === 'player')
                  next.yes = voteChoice(game?.active?.votes, String(v));
                for (const field of actionControl.fields) {
                  const options = eligibleField(
                    field,
                    actionControl,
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
              disabled={
                pending !== 'idle' ||
                !socket.connected ||
                blocked ||
                (selected?.action === 'night' && !confirmation)
              }
            >
              <ActionLabel state={pending}>
                {selected?.submitLabel || selected?.title || 'Apply'}
              </ActionLabel>
            </button>
          )}
          {skip && (
            <div className="night-skip">
              <button
                type="button"
                className={
                  'secondary' +
                  (skipPending === 'sending' ? ' action-pending' : '')
                }
                aria-busy={skipPending === 'sending' || undefined}
                disabled={
                  skipPending !== 'idle' || sending || !socket.connected
                }
                onClick={() => setSkipFor(selected)}
              >
                <ActionLabel state={skipPending}>{skip.title}</ActionLabel>
              </button>
            </div>
          )}
        </form>
        {skip && (
          <AlertDialog
            open={skipping}
            onOpenChange={(open) => {
              if (!open) setSkipFor(null);
            }}
          >
            <AlertDialogContent className="action-dialog">
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {taskName ? `Skip ${taskName}?` : 'Skip this task?'}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {skip.description}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setSkipFor(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={!socket.connected}
                  onClick={() => {
                    setSkipFor(null);
                    void submit(skip, controlValues(skip));
                  }}
                >
                  Skip task
                </button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </DialogContent>
    </Dialog>
  );
}
