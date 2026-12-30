'use client';
// The Storyteller declares for any player, living or dead: who, what, whom,
// then the ruling. The list is the one every player has, so it never shows who
// holds a role; whether the declaration is true stands beside the ruling.
// Everybody hears it as if the player had made it.
import { useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { Sheet } from '@/components/ui/sheet';
import type { Control } from '@/lib/game/types';
import { ClaimList, SeatTiles } from './claim-form.tsx';
import { deedLabel } from './day-deeds.tsx';
import { type TableContext } from './display.tsx';
import { OVERRIDE } from './night-form.ts';

type Context = Pick<
  TableContext,
  'game' | 'submit' | 'controlPending' | 'socket'
> & { control: Control };
type Desk = NonNullable<TableContext['game']['claimDesk']>[number];

/** The button, and the sheet it opens. While something else has to be settled
 * first there is no button, and a sheet that is open says so. */
export function DeclareFor(context: Context) {
  const [open, setOpen] = useState(false);
  const { control } = context;
  return (
    <>
      {!control.reason && (
        <button
          type="button"
          className="secondary"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {control.title}
        </button>
      )}
      {open && <DeclareSheet {...context} onClosed={() => setOpen(false)} />}
    </>
  );
}

const STEPS = ['who', 'what', 'whom', 'ruling'] as const;
const VERDICTS = {
  true: 'True.',
  fails: 'True, but it fails.',
  false: 'Not true.',
};
const NOTHING = 'Nothing happens.';
const FRESH = { overruled: false, override: false, guardian: true };

/** What follows from the ruling as it is set, in the words the table hears. */
function rulingOf(
  claim: Desk,
  player: string,
  target: string,
  { overruled, guardian }: typeof FRESH,
  name: string,
) {
  const speaker = claim.players.find((p) => p.id === player);
  const named = claim.targets.find((t) => t.id === target);
  if (!speaker || !named) return null;
  const dies = named.guardian && !guardian ? `${name} dies.` : named.result;
  const suggested = speaker.verdict === 'true' ? 'works' : 'nothing';
  const outcome = (suggested === 'works') === overruled ? 'nothing' : 'works';
  return {
    speaker,
    named,
    outcome,
    suggested: suggested === 'works' ? named.result : NOTHING,
    follows: outcome === 'works' ? dies : NOTHING,
  };
}

function DeclareSheet({
  game,
  submit,
  controlPending,
  socket,
  control,
  onClosed,
}: Context & { onClosed: () => void }) {
  const desk = game.claimDesk ?? [];
  const [shown, setShown] = useState(true);
  const [step, setStep] = useState(0);
  const [player, setPlayer] = useState('');
  const [role, setRole] = useState('');
  const [target, setTarget] = useState('');
  const [ruling, setRuling] = useState(FRESH);
  const [refused, setRefused] = useState('');
  const name = (id: string) => game.players.find((p) => p.id === id)?.name;
  const who = name(player) ?? '';
  const whom = name(target) ?? '';
  const claim = desk.find((c) => c.role === role);
  const ruled = claim && rulingOf(claim, player, target, ruling, whom);
  // What was chosen may be gone by now: a player died, or the day went on.
  const at = STEPS[step === 3 && !ruled ? 2 : claim ? step : Math.min(step, 1)];
  const reason = claim?.players.find((p) => p.id === player)?.reason;
  const override = !!reason || ruling.overruled;
  const payload = {
    player,
    role,
    target,
    ...(ruled && { outcome: ruled.outcome }),
    ...(ruled?.named.guardian && { guardian: ruling.guardian }),
    ...(override && { override: ruling.override }),
  };
  const pending = controlPending(control, payload);
  const go = (to: number) => {
    setStep(to);
    setRuling(FRESH);
    setRefused('');
  };
  const rule = (change: Partial<typeof FRESH>) => {
    setRuling((old) => ({ ...old, ...change }));
    setRefused('');
  };
  function pick(next: string) {
    const targets = desk.find((c) => c.role === next)?.targets ?? [];
    setRole(next);
    // A pardon has one player to name, whom the whole table knows.
    setTarget((old) =>
      targets.length === 1
        ? targets[0].id
        : targets.some((t) => t.id === old && t.id !== player)
          ? old
          : '',
    );
    go(2);
  }
  async function send() {
    setRefused('');
    const failed = await submit(control, payload, true);
    if (failed) setRefused(failed);
    else setShown(false);
  }
  const next = {
    who: { label: who ? `Declare for ${who}` : 'Choose a player', ok: !!who },
    what: null,
    whom: {
      label:
        whom && claim
          ? (deedLabel(claim.action, whom) ?? 'Next')
          : 'Choose a player',
      ok: !!whom,
    },
    ruling: {
      label: ruled?.follows.replace(/\.$/, '') ?? '',
      ok: !override || ruling.override,
    },
  }[at];
  return (
    <Sheet
      open={shown}
      onOpenChange={(open) => !open && pending !== 'sending' && setShown(false)}
      onOpenChangeComplete={(open) => !open && onClosed()}
      title={
        {
          who: control.title,
          what: `What does ${who} declare?`,
          whom: `${who}: ${claim?.title}`,
          ruling: `${who} declares`,
        }[at]
      }
      footer={
        <div className="deed-actions">
          {(refused || control.reason) && (
            <p className="error" role="alert">
              {refused || control.reason}
            </p>
          )}
          {at !== 'who' && (
            <button
              type="button"
              className="secondary"
              disabled={pending === 'sending'}
              onClick={() => go(STEPS.indexOf(at) - 1)}
            >
              Back
            </button>
          )}
          {next && (
            <button
              type="button"
              className={
                (ruled?.outcome === 'works' && at === 'ruling'
                  ? 'danger'
                  : 'primary') +
                (pending === 'sending' ? ' action-pending' : '')
              }
              aria-busy={pending === 'sending' || undefined}
              disabled={
                !next.ok ||
                !!control.reason ||
                (at === 'ruling' && (!socket.connected || pending !== 'idle'))
              }
              onClick={() =>
                at === 'ruling' ? void send() : go(STEPS.indexOf(at) + 1)
              }
            >
              <ActionLabel state={at === 'ruling' ? pending : 'idle'}>
                {next.label}
              </ActionLabel>
            </button>
          )}
        </div>
      }
    >
      {at === 'who' && (
        <>
          <p className="deed-text">{control.description}</p>
          <SeatTiles
            label="Who declares"
            ids={game.players
              .filter((p) =>
                desk.some((c) => c.players.some((q) => q.id === p.id)),
              )
              .map((p) => p.id)}
            players={game.players}
            chosen={player}
            onChoose={setPlayer}
          />
        </>
      )}
      {at === 'what' && (
        <ClaimList
          claims={desk.map((c) => ({
            key: c.role,
            title: c.title,
            note: c.players.find((p) => p.id === player)?.reason ?? c.does,
          }))}
          onPick={pick}
        />
      )}
      {at === 'whom' && claim && (
        <>
          <p className="deed-text">{reason ?? `${claim.does}.`}</p>
          <SeatTiles
            label="Whom they name"
            ids={claim.targets
              .map((t) => t.id)
              .filter((id) => claim.own || id !== player)}
            players={game.players}
            chosen={target}
            onChoose={setTarget}
          />
        </>
      )}
      {at === 'ruling' && ruled && (
        <Ruling
          {...{ who, whom, ruled, ruling, rule, override }}
          reason={reason}
        />
      )}
    </Sheet>
  );
}

/** The words everybody hears, whether they are true, and what follows. */
function Ruling({
  who,
  whom,
  ruled,
  ruling,
  rule,
  reason,
  override,
}: {
  who: string;
  whom: string;
  ruled: NonNullable<ReturnType<typeof rulingOf>>;
  ruling: typeof FRESH;
  rule: (change: Partial<typeof FRESH>) => void;
  /** Why the player could not make it themselves. */
  reason?: string;
  /** It takes a rules override. */
  override: boolean;
}) {
  const { speaker, named } = ruled;
  return (
    <>
      <div className="need-claim" data-verdict={speaker.verdict}>
        <p>
          {who} declares: “{named.words}”
        </p>
        <p>
          <strong>
            {VERDICTS[speaker.verdict]} {speaker.text}
          </strong>
        </p>
        <p>Suggested: {ruled.suggested}</p>
        <button
          type="button"
          className="quiet-link"
          onClick={() =>
            rule({ overruled: !ruling.overruled, override: false })
          }
        >
          {ruling.overruled ? 'Use the suggested outcome' : 'Overrule'}
        </button>
      </div>
      <p className="deed-text">
        {ruling.overruled && `You overrule it: ${ruled.follows} `}
        It counts as {who}’s own declaration
        {speaker.verdict === 'false' ? '' : ' and uses up their ability'}.
      </p>
      {named.guardian && ruled.outcome === 'works' && (
        <Switch
          label={`${named.guardian} (Guardian) dies in ${whom}’s place`}
          checked={ruling.guardian}
          onChange={(guardian) => rule({ guardian })}
        />
      )}
      {reason && (
        <p className="deed-text">
          {who}’s page says: “{reason}”
        </p>
      )}
      {override && (
        <Switch
          label="Override the rules"
          checked={ruling.override}
          onChange={(on) => rule({ override: on })}
        />
      )}
      {override && !ruling.override && <p className="deed-text">{OVERRIDE}</p>}
    </>
  );
}

function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="check-setting night-override">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
