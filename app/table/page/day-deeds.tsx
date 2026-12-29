'use client';
// What a player can declare or do by day (a Vigilante's kill, a Magistrate's
// pardon, a Vengeful player's declaration and the rest). Every player at the
// table has the same button, whatever their character, so a glance at a phone
// says nothing about who can act: what a player has is only in the sheet.
import { useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { PlayerAvatar } from '@/components/player-avatar';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import { GlossaryText } from '@/components/glossary-text';
import { Sheet } from '@/components/ui/sheet';
import type { Control } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { FieldInput, type Values } from './fields.tsx';
import { controlValues } from './pending.ts';

/** What the button that goes ahead says, by action: the choice in words. */
const DEEDS: Record<string, (target: string) => string> = {
  vigilanteDeclare: (who) => `Declare a kill on ${who}`,
  magistrateDeclare: () => 'Declare the pardon',
  hagDeclare: (who) => `Declare ${who}`,
  researcherDeclare: () => 'Declare three roles',
  polestar: (who) => `Shield ${who}`,
  astrophage: () => 'End the day',
  reap: () => 'Reap your marks',
  fateweaverPref: (who) => (who ? `Redirect to ${who}` : 'Redirect to nobody'),
};

/** Whether a control of a player's belongs in the declaration sheet. */
export const isDeed = (control: Control) => control.action in DEEDS;

/** What a player declared today, to say so for the rest of the day. */
function declaredText({ ownDeclaration: made }: GameView) {
  if (!made) return '';
  switch (made.what) {
    case 'kill':
      return `You declared a kill on ${made.target} today.`;
    case 'pardon':
      return `You pardoned ${made.target} today.`;
    case 'roles':
      return 'You declared three roles today.';
    case 'shield':
      return `You shielded ${made.target} today.`;
    default:
      return `You declared ${made.target} today.`;
  }
}

type Context = Pick<TableContext, 'game' | 'submit' | 'controlPending'> & {
  online: boolean;
};

export function DayDeeds({
  deeds,
  gold,
  ...context
}: Context & {
  /** The player's own day actions, from the view's controls. */
  deeds: Control[];
  /** The page's gold frame, where nothing else needs it. */
  gold: boolean;
}) {
  const [open, setOpen] = useState(false);
  const declared = declaredText(context.game);
  // A Vengeful player who died still owes the town a declaration.
  const owed = deeds.some((c) => c.action === 'hagDeclare');
  return (
    <section
      className={'panel day-deeds' + (gold ? ' frame-gold' : '')}
      aria-label="What you can do now"
    >
      <h2>{declared ? 'Declaration made' : 'Declarations'}</h2>
      {(declared || owed) && <p>{declared || 'You must declare a player.'}</p>}
      {(!declared || deeds.length > 0) && (
        <button
          type="button"
          className="secondary"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          Make a declaration
        </button>
      )}
      {open && (
        <DeedSheet {...context} deeds={deeds} onClose={() => setOpen(false)} />
      )}
    </section>
  );
}

/** The sheet: which action when there are several, its choices, then the
 * question before it is final. */
function DeedSheet({
  deeds,
  onClose,
  ...context
}: Context & { deeds: Control[]; onClose: () => void }) {
  const [shown, setShown] = useState(true);
  const [picked, setPicked] = useState('');
  const deed =
    deeds.find((c) => c.action === picked) ??
    (deeds.length === 1 ? deeds[0] : undefined);
  const close = () => setShown(false);
  if (deed)
    return (
      <Deed
        key={deed.action}
        {...context}
        control={deed}
        open={shown}
        onClose={close}
        onClosed={onClose}
        back={deeds.length > 1 ? () => setPicked('') : undefined}
      />
    );
  return (
    <Sheet
      open={shown}
      onOpenChange={(next) => !next && close()}
      onOpenChangeComplete={(next) => !next && onClose()}
      title="Declarations"
    >
      {deeds.length ? (
        <div className="deed-list">
          {deeds.map((c) => (
            <button
              key={c.action}
              type="button"
              className="secondary full"
              onClick={() => setPicked(c.action)}
            >
              {c.title}
            </button>
          ))}
        </div>
      ) : (
        <p className="deed-text">
          Your character has nothing to declare now. You can still say anything
          to the town out loud.
        </p>
      )}
    </Sheet>
  );
}

function Deed({
  game,
  submit,
  controlPending,
  online,
  control,
  open,
  onClose,
  onClosed,
  back,
}: Context & {
  control: Control;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
  back?: () => void;
}) {
  const [values, setValues] = useState<Values>(() => controlValues(control));
  // Asking whether to go ahead, and why the last try was refused.
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState('');
  const fields = control.fields.filter((f) => f.key !== 'confirm');
  const final =
    control.fields.some((f) => f.key === 'confirm') || control.danger;
  const target = game.players.find((p) => p.id === values.target);
  const label = DEEDS[control.action]?.(target?.name ?? '') ?? control.title;
  const missing = fields.find((f) => f.required && !values[f.key]);
  const payload = { ...values, ...(final ? { confirm: true } : {}) };
  const pending = controlPending(control, payload);
  const change = (key: string, value: Values[string]) => {
    setValues((old) => ({ ...old, [key]: value }));
    setRefused('');
  };
  async function send() {
    setRefused('');
    const reason = await submit(control, payload, true);
    if (reason) setRefused(reason);
    else onClose();
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && pending !== 'sending' && onClose()}
      onOpenChangeComplete={(next) => !next && onClosed()}
      title={asking ? `${label}?` : control.title}
      footer={
        <div className="deed-actions">
          {refused && (
            <p className="error" role="alert">
              {refused}
            </p>
          )}
          {asking ? (
            <button
              type="button"
              className="secondary"
              disabled={pending === 'sending'}
              onClick={() => {
                setAsking(false);
                setRefused('');
              }}
            >
              Not yet
            </button>
          ) : (
            back && (
              <button type="button" className="secondary" onClick={back}>
                Back
              </button>
            )
          )}
          <button
            type="button"
            className={
              (asking ? 'danger' : 'primary') +
              (pending === 'sending' ? ' action-pending' : '')
            }
            aria-busy={pending === 'sending' || undefined}
            disabled={!!missing || !online || pending !== 'idle'}
            onClick={() => (final && !asking ? setAsking(true) : void send())}
          >
            <ActionLabel state={pending}>
              {missing?.key === 'target' ? 'Choose a player' : label}
            </ActionLabel>
          </button>
        </div>
      }
    >
      {asking && target && (
        <span className="deed-target">
          <PlayerAvatar
            id={target.id}
            avatar={target.avatar}
            backdrop={target.backdrop}
          />
        </span>
      )}
      <p className="deed-text">
        <GlossaryText text={control.description} />
      </p>
      {!asking &&
        fields.map((field) =>
          field.key === 'target' ? (
            <PlayerTiles
              key={field.key}
              label={field.label}
              across={(field.options?.length ?? 0) > 12 ? 4 : 3}
            >
              {field.options?.map((option) => {
                const seat = game.players.find((p) => p.id === option.value);
                return seat ? (
                  <PlayerTile
                    key={option.value}
                    player={{ ...seat, dead: !seat.alive }}
                    chosen={values.target === option.value}
                    onChoose={() =>
                      change(
                        'target',
                        values.target === option.value && !field.required
                          ? ''
                          : option.value,
                      )
                    }
                  />
                ) : null;
              })}
            </PlayerTiles>
          ) : (
            <FieldInput
              key={field.key}
              field={field}
              value={values[field.key]}
              players={game.players}
              script={game.script}
              onChange={(value) => change(field.key, value)}
            />
          ),
        )}
    </Sheet>
  );
}
