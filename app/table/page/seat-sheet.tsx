'use client';
// A player's sheet: who they are, what the Storyteller tracks for them and
// every correction by hand. The Seats tab, the day page's town and a night
// task open it with the player's `edit` control. Storyteller only.
import { useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { BubblePicker } from '@/components/bubble-picker';
import { CurseMark } from '@/components/curse-mark';
import { CurseWarning } from '@/components/curse-warning';
import { CurseIcon, RoleIcon } from '@/components/role-icon';
import { RoleName } from '@/components/role-text';
import { GlossaryText } from '@/components/glossary-text';
import { PlayerAvatar } from '@/components/player-avatar';
import { Sheet } from '@/components/ui/sheet';
import { eligibleField } from '@/lib/game/choices';
import { curseDef, role, type Control } from '@/lib/game/types';
import { Confirm } from './confirm.tsx';
import { type TableContext } from './display.tsx';
import { FieldInput, type Values } from './fields.tsx';
import { controlValues } from './pending.ts';
import {
  changeSeat,
  declaredLine,
  seatChanged,
  seatMissing,
  seatNotices,
  seatPicks,
  seatQuestion,
  seatStates,
  vigilFinder,
} from './seat-form.ts';

type SeatSheetProps = Pick<
  TableContext,
  | 'game'
  | 'selected'
  | 'setSelected'
  | 'submit'
  | 'controlPending'
  | 'socket'
  | 'setChatPlayer'
  | 'setActiveTab'
>;

export function SeatSheet(props: SeatSheetProps) {
  const { selected, setSelected } = props;
  const edit = selected?.action === 'edit' ? selected : null;
  // The sheet keeps its player while it slides away.
  const [shown, setShown] = useState<Control | null>(null);
  if (edit && edit !== shown) setShown(edit);
  if (!shown) return null;
  return (
    <SeatForm
      {...props}
      key={String(shown.fields[0]?.value)}
      control={shown}
      open={!!edit}
      close={() => setSelected(null)}
      gone={() => setShown(null)}
    />
  );
}

function SeatForm({
  game,
  control,
  open,
  close,
  gone,
  submit,
  controlPending,
  socket,
  setChatPlayer,
  setActiveTab,
}: SeatSheetProps & {
  control: Control;
  open: boolean;
  close: () => void;
  /** Runs once the sheet is out of sight. */
  gone: () => void;
}) {
  const [values, setValues] = useState<Values>(() => controlValues(control));
  const [asking, setAsking] = useState(false);
  // What leaving with unsaved changes goes on to, while it is asked about.
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const [refused, setRefused] = useState('');
  const id = String(control.fields[0]?.value);
  const player = game.players.find((p) => p.id === id);
  if (!player) return null;
  const pending = controlPending(control, values);
  const changed = seatChanged(control, values);
  const missing = seatMissing(control, values);
  const question = seatQuestion(control, values, player.name);
  const change = (key: string, value: Values[string]) => {
    setRefused('');
    setValues((v) => changeSeat(v, key, value));
  };
  const leave = (go: () => void) => {
    if (pending === 'sending') return;
    if (changed && pending === 'idle') setLeaving({ go });
    else go();
  };
  const save = async () => {
    setAsking(false);
    setRefused(await submit(control, values, true));
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && leave(close)}
      onOpenChangeComplete={(isOpen) => !isOpen && gone()}
      title={player.name}
      lead={
        <PlayerAvatar
          id={player.id}
          avatar={player.avatar}
          backdrop={player.backdrop}
          dead={!values.alive}
        />
      }
      footer={
        <>
          {(refused || missing) && (
            <p role="alert" className="error">
              {refused || missing}
            </p>
          )}
          <p className="hint seat-sheet-note">
            Changing a role or life here sets off nothing else in the game.
          </p>
          <div className="seat-sheet-go">
            <button
              type="button"
              className="secondary"
              onClick={() =>
                leave(() => {
                  close();
                  setChatPlayer(player.id);
                  setActiveTab('messages');
                })
              }
            >
              Message
            </button>
            <button
              type="button"
              className={
                'primary' + (pending === 'sending' ? ' action-pending' : '')
              }
              aria-busy={pending === 'sending' || undefined}
              disabled={
                !socket.connected || pending !== 'idle' || !changed || !!missing
              }
              onClick={() => (question ? setAsking(true) : void save())}
            >
              <ActionLabel state={pending}>Save</ActionLabel>
            </button>
          </div>
        </>
      }
    >
      <SeatFields {...{ game, control, values, change, player }} />
      <Confirm
        open={asking}
        title={question?.title ?? ''}
        text={question?.text ?? ''}
        action="Save"
        connected={socket.connected}
        onClose={() => setAsking(false)}
        onAction={() => void save()}
      />
      <Confirm
        open={!!leaving}
        title="Leave without saving?"
        text={`Your changes to ${player.name} are not saved yet.`}
        action="Discard changes"
        back="Keep editing"
        danger
        connected
        onClose={() => setLeaving(null)}
        onAction={() => {
          setLeaving(null);
          setValues(controlValues(control));
          leaving?.go();
        }}
      />
    </Sheet>
  );
}

/** The roles Wukong last named for everybody, each right or wrong. */
function NamedRoles({
  guessed,
}: {
  guessed: NonNullable<TableContext['game']['players'][number]['guessed']>;
}) {
  const right = guessed.roles.filter((x) => x.right).length;
  return (
    <section className="seat-sheet-named" aria-label="Roles they named">
      <h3>
        {guessed.right
          ? 'Named every role: all right'
          : `Named every role: ${right} of ${guessed.roles.length} right`}
      </h3>
      <ul>
        {guessed.roles.map((x) => (
          <li key={x.player} data-right={x.right || undefined}>
            <RoleIcon role={x.role} tone="team" />
            <strong>{x.name}</strong>
            <span>
              <RoleName id={x.role} fallback={role(x.role)?.name ?? x.role} />
            </span>
            {x.right ? (
              <Check aria-label="Right" />
            ) : (
              <X aria-label="Not right" />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Everything in the sheet that scrolls. */
function SeatFields({
  game,
  control,
  values,
  change,
  player,
}: Pick<TableContext, 'game'> & {
  control: Control;
  values: Values;
  change: (key: string, value: Values[string]) => void;
  player: TableContext['game']['players'][number];
}) {
  const fieldOf = (key: string) => control.fields.find((f) => f.key === key);
  const character = role(String(values.role ?? ''));
  const curse = curseDef(String(values.curse ?? ''));
  const curses = fieldOf('curse');
  const lives = fieldOf('extraLife');
  const vigil = vigilFinder(game)?.(player.id);
  const notices = seatNotices(player);
  const declared = declaredLine(player);
  const roleField = fieldOf('role');
  const draw = (field: Control['fields'][number]) => (
    <FieldInput
      key={field.key}
      field={eligibleField(field, control, values, game)}
      value={values[field.key]}
      players={game.players}
      script={game.script}
      storyteller
      onChange={(v) => change(field.key, v)}
    />
  );
  return (
    <div className="seat-sheet">
      <p className="seat-sheet-place">
        Seat <span className="figure">{player.seat}</span>
        {vigil && ` · ${vigil} vigil`}
      </p>
      {roleField && draw({ ...roleField, label: 'Role' })}
      {character?.description && (
        <p className="seat-sheet-rule">
          <GlossaryText text={character.description} />
        </p>
      )}
      {curses && character?.team === 'townsfolk' && (
        <BubblePicker
          label="Curse"
          placeholder="No curse"
          options={(curses.options ?? []).map((o) =>
            o.value ? o : { ...o, label: 'No curse' },
          )}
          value={String(values.curse ?? '')}
          onChange={(v) => change('curse', v)}
          dropdown
        />
      )}
      {curse && (
        <p className="seat-sheet-rule" data-curse="">
          <CurseIcon curse={curse.id} />
          <span>
            <CurseMark curse={curse} /> {curse.description}
          </span>
        </p>
      )}
      <CurseWarning
        warnings={game.curseWarnings}
        curse={curse?.id}
        role={character?.id}
      />
      {seatPicks(control, values).map(draw)}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A named group of buttons, not form fields. */}
      <div className="seat-life" role="group" aria-label="Life">
        {[true, false].map((alive) => (
          <button
            type="button"
            key={String(alive)}
            data-dead={alive ? undefined : ''}
            aria-pressed={values.alive === alive}
            onClick={() => change('alive', alive)}
          >
            <span className="life-dot" aria-hidden="true" />
            {alive ? 'Alive' : 'Dead'}
          </button>
        ))}
      </div>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A named group of buttons, not form fields. */}
      <div className="seat-states" role="group" aria-label="Statuses">
        {seatStates(control, values).map((s) => (
          <button
            type="button"
            key={s.key}
            aria-pressed={s.on}
            onClick={() => change(s.key, !!s.off === s.on)}
          >
            {s.label}
          </button>
        ))}
      </div>
      {lives && (
        <fieldset className="timer-field">
          <legend className="timer-field-label">Extra lives</legend>
          <button
            type="button"
            className="timer-step"
            aria-label="Fewer extra lives"
            disabled={Number(values.extraLife) <= (lives.min ?? 0)}
            onClick={() => change('extraLife', Number(values.extraLife) - 1)}
          >
            <Minus aria-hidden="true" />
          </button>
          <output className="timer-value" aria-live="polite">
            {Number(values.extraLife)}
          </output>
          <button
            type="button"
            className="timer-step"
            aria-label="More extra lives"
            disabled={Number(values.extraLife) >= (lives.max ?? 3)}
            onClick={() => change('extraLife', Number(values.extraLife) + 1)}
          >
            <Plus aria-hidden="true" />
          </button>
        </fieldset>
      )}
      {(notices.length > 0 || declared) && (
        <ul className="seat-sheet-facts" aria-label="Also today">
          {notices.map((n) => (
            <li key={n}>{n}</li>
          ))}
          {declared && <li>{declared}</li>}
        </ul>
      )}
      {player.guessed && <NamedRoles guessed={player.guessed} />}
      {draw({
        ...fieldOf('notes')!,
        label: 'Private notes and reminders',
      })}
      {draw({ ...fieldOf('name')!, label: 'Name' })}
    </div>
  );
}
