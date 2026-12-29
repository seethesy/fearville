'use client';
// What a player can declare or do by day. Every player at the table, living
// or dead, has the same button and the same list of declarations, whatever
// their character: anybody may declare any of them, and only the Storyteller
// learns whether it is true. What a character can do in private (a Reaper's
// marks, a Vengeful player's debt) is only in the sheet.
import { useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { PlayerAvatar } from '@/components/player-avatar';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import { GlossaryText } from '@/components/glossary-text';
import { Sheet } from '@/components/ui/sheet';
import { useSetting } from '@/components/hub/setting-switch';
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
  polestar: (who) => `Declare a shield for ${who}`,
  astrophage: () => 'End the day',
  reap: () => 'Reap your marks',
  fateweaverPref: (who) => (who ? `Redirect to ${who}` : 'Redirect to nobody'),
};

/** What the question names, for a declaration anybody may make. */
const CLAIMS: Record<string, string> = {
  vigilanteDeclare: 'kill',
  magistrateDeclare: 'pardon',
  polestar: 'shield',
};
/** What a player is asked before a deed is final, and what follows from it. */
function questionOf(control: Control, label: string, target: string) {
  const claim = CLAIMS[control.action];
  if (claim)
    return {
      title: `Declare that you are the ${control.title} and ${claim} ${target}?`,
      text: 'Everyone will be told.',
      yes: 'Declare it',
    };
  return {
    title: `${label}?`,
    text: isPublic(control) ? 'Everyone will be told.' : control.description,
    yes: label,
  };
}

/** Whether a deed is said to the whole town. The player can choose not to be
 * asked about those; what is done in private always asks. */
const isPublic = ({ action }: Control) =>
  action in CLAIMS || ['hagDeclare', 'researcherDeclare'].includes(action);

/** Whether a control of a player's belongs in the declaration sheet. */
export const isDeed = (control: Control) => control.action in DEEDS;

/** What a player declared today, to say so for the rest of the day. */
function declaredText({ ownDeclaration: made }: GameView) {
  if (!made) return '';
  switch (made.what) {
    case 'kill':
      return `You declared a kill on ${made.target} today.`;
    case 'pardon':
      return `You declared a pardon for ${made.target} today.`;
    case 'roles':
      return 'You declared three roles today.';
    case 'shield':
      return `You declared a shield for ${made.target} today.`;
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
      <button
        type="button"
        className="secondary"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Make a declaration
      </button>
      {open && (
        <DeedSheet {...context} deeds={deeds} onClose={() => setOpen(false)} />
      )}
    </section>
  );
}

/** The sheet: every declaration there is, then what this player alone can do,
 * its choices, and the question before it is final. A declaration a Vengeful
 * player owes comes first. */
function DeedSheet({
  deeds,
  onClose,
  ...context
}: Context & { deeds: Control[]; onClose: () => void }) {
  const [shown, setShown] = useState(true);
  const [picked, setPicked] = useState(
    () => deeds.find((c) => c.action === 'hagDeclare')?.action ?? '',
  );
  const deed = deeds.find((c) => c.action === picked);
  const close = () => setShown(false);
  if (deed)
    return (
      <Deed
        // A pardon names its player; another one starts the form again.
        key={`${deed.action}:${String(controlValues(deed).target ?? '')}`}
        {...context}
        control={deed}
        open={shown}
        onClose={close}
        onClosed={onClose}
        back={() => setPicked('')}
      />
    );
  const claims = deeds.filter((c) => c.claim);
  const own = deeds.filter((c) => !c.claim);
  return (
    <Sheet
      open={shown}
      onOpenChange={(next) => !next && close()}
      onOpenChangeComplete={(next) => !next && onClose()}
      title="Declarations"
    >
      {claims.length ? (
        <>
          <p className="deed-text">
            Anyone can declare any of these, true or not.
          </p>
          <ul className="deed-list" aria-label="Declarations">
            {claims.map((c) => (
              <li key={c.action}>
                <button
                  type="button"
                  className="secondary full deed-claim"
                  disabled={!!c.reason}
                  onClick={() => setPicked(c.action)}
                >
                  <strong>{c.title}</strong>
                  <span>{c.reason ?? c.claim?.does}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="deed-text">
          There is nothing to declare at this table. You can still say anything
          to the town out loud.
        </p>
      )}
      {own.length > 0 && (
        <div className="deed-list deed-own">
          {own.map((c) => (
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
  back: () => void;
}) {
  const [values, setValues] = useState<Values>(() => controlValues(control));
  // Asking whether to go ahead, and why the last try was refused.
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState('');
  const fields = control.fields.filter((f) => f.key !== 'confirm');
  const final =
    control.fields.some((f) => f.key === 'confirm') || control.danger;
  const askOnce = useSetting('askOnce').on;
  const asks = final && (askOnce || !isPublic(control));
  const target = game.players.find((p) => p.id === values.target);
  const label = DEEDS[control.action]?.(target?.name ?? '') ?? control.title;
  const question = questionOf(control, label, target?.name ?? '');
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
      title={asking ? question.title : control.title}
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
            <button type="button" className="secondary" onClick={back}>
              Back
            </button>
          )}
          <button
            type="button"
            className={
              (asking ? 'danger' : 'primary') +
              (pending === 'sending' ? ' action-pending' : '')
            }
            aria-busy={pending === 'sending' || undefined}
            disabled={
              !!missing || !!control.reason || !online || pending !== 'idle'
            }
            onClick={() => (asks && !asking ? setAsking(true) : void send())}
          >
            <ActionLabel state={pending}>
              {asking
                ? question.yes
                : missing?.key === 'target'
                  ? 'Choose a player'
                  : label}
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
        <GlossaryText text={asking ? question.text : control.description} />
      </p>
      {control.reason && pending === 'idle' && (
        <p className="hint">{control.reason}</p>
      )}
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
