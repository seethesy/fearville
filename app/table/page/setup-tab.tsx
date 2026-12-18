'use client';
// The Storyteller's Setup tab (the Seats tab until the game starts): four
// steps, Roles, Seats, Setup and Night Rite. Any step opens at any time; a
// step is marked while the server reports a setup check for it
// (`game.setupChecks`). Steps stay mounted while another is open, so an
// unsaved role set survives a look at another step.
import { useId } from 'react';
import { ArrowRight, Check, TriangleAlert } from 'lucide-react';
import { GlossaryText } from '@/components/glossary-text';
import { RolePicker } from '@/components/role-picker';
import { PresetPicker } from '@/components/role-presets';
import { RandomizeRoles } from '@/components/randomize-roles';
import { BubblePicker } from '@/components/bubble-picker';
import { TablePlayers } from '@/components/table-players';
import { NightRite } from '@/components/rite/night-rite';
import { useRemoteSwitches } from '@/components/remote-switches';
import { publicEnabled } from '@/lib/flags/catalog';
import {
  SCRIPTS,
  isHorrorsScript,
  maxPlayers,
  minPlayers,
  playerRange,
  type RoleScript,
} from '@/lib/game/types';
import { cn } from '@/lib/utils';
import { type TableContext } from './display.tsx';
import { LobbySeatGrid } from './lobby-seat-grid.tsx';
import { controlValues } from './pending.ts';
import { STEPS, checksByStep, type SetupStep } from './setup-steps.ts';

type SetupProps = Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'button'
  | 'open'
  | 'controlPending'
  | 'roleError'
  | 'assignSeatRole'
  | 'actionPending'
  | 'socket'
  | 'setChatPlayer'
  | 'setActiveTab'
  | 'setupStep'
  | 'setSetupStep'
  | 'submit'
>;

export function SetupTab(props: SetupProps) {
  const { game, setupStep, setSetupStep, setActiveTab } = props;
  const by = checksByStep(game.setupChecks);
  // Opens a step at the top of the page, with focus on its step button.
  const go = (step: SetupStep) => {
    setSetupStep(step);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`.setup-steps [data-step="${step}"]`)
        ?.focus({ preventScroll: true }),
    );
  };
  return (
    <div className="setup-tab">
      <nav className="setup-steps" aria-label="Setup steps">
        <ol>
          {STEPS.map((s, i) => {
            const marked = by[s.key].length > 0;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  aria-label={`${s.label}, ${marked ? 'something left to do' : 'done'}`}
                  data-step={s.key}
                  data-tutorial={s.tutorial}
                  data-marked={marked || undefined}
                  aria-current={s.key === setupStep ? 'step' : undefined}
                  onClick={() => setSetupStep(s.key)}
                >
                  <span className="setup-step-mark" aria-hidden="true">
                    {marked ? <TriangleAlert /> : <Check />}
                  </span>
                  <span className="setup-step-name">
                    <span className="setup-step-number" aria-hidden="true">
                      {i + 1}.{' '}
                    </span>
                    {s.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
      {STEPS.map((s, i) => (
        <section
          key={s.key}
          className={`setup-step setup-step-${s.key}`}
          aria-label={`${s.label} step`}
          hidden={s.key !== setupStep}
        >
          {s.key === 'roles' && <RolesStep {...props} />}
          {s.key === 'seats' && <SeatsStep {...props} />}
          {s.key === 'setup' && <PicksStep {...props} />}
          {s.key === 'rite' && (
            <NightRite
              key={`${game.code}:${game.me}:setup`}
              game={game}
              mode="setup"
            />
          )}
          <NextBar
            label={s.next}
            checks={by[s.key]}
            onNext={() =>
              i < STEPS.length - 1 ? go(STEPS[i + 1].key) : setActiveTab('flow')
            }
          />
        </section>
      ))}
    </div>
  );
}

/** A step's last row: on to the next step, or the reasons it can't. */
function NextBar({
  label,
  checks,
  onNext,
}: {
  label: string;
  checks: string[];
  onNext: () => void;
}) {
  const id = useId();
  return (
    <div className="setup-next">
      <button
        type="button"
        className="primary"
        disabled={checks.length > 0}
        aria-describedby={checks.length ? id : undefined}
        onClick={onNext}
      >
        {label}
        <ArrowRight aria-hidden="true" />
      </button>
      <div id={id} className="setup-left" aria-live="polite">
        {checks.length > 0 && (
          <ul>
            {checks.map((text) => (
              <li key={text}>
                <GlossaryText text={text} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The script, its role distribution, presets and the role set. */
function RolesStep(props: SetupProps) {
  const { game, refresh, button } = props;
  return (
    <>
      <section className="panel" data-tutorial="host-setup">
        <h2 className="sr-only">Script and role set</h2>
        {/* One row on a PC; stacked on a phone. */}
        <div className="roles-pick-row">
          <ScriptPicker {...props} />
          <PresetPicker game={game} refresh={refresh} />
          {/* Divine Celestials keeps its random deal below. */}
          {isHorrorsScript(game.script) && (
            <RandomizeRoles game={game} refresh={refresh} />
          )}
        </div>
        <h3>Role distribution</h3>
        <p className="muted">
          {game.customRoleDistribution
            ? 'Custom counts are visible to everyone at the table.'
            : 'Standard counts are visible to everyone at the table.'}
        </p>
        <div className="actions">
          {game.controls
            .filter((c) =>
              ['setRoleDistribution', 'resetRoleDistribution'].includes(
                c.action,
              ),
            )
            .map((c) => button(c))}
        </div>
        {/* Divine Celestials has no role set yet: its random deal decides
            the roles and places them. */}
        <div className="actions">
          {game.controls
            .filter((c) => c.action === 'randomAssign')
            .map((c) => button(c, true))}
        </div>
      </section>
      <RolePicker
        key={`${game.script}:${game.players.map((p) => p.role).join(',')}:${game.roleSet ? game.roleSet.roles.join(',') + '|' + game.roleSet.curses.join(',') : ''}`}
        game={game}
        refresh={refresh}
      />
    </>
  );
}

/**
 * The script dropdown. Switched-off scripts leave it (the server refuses
 * them); a script too small for the table is greyed with the reason.
 */
function ScriptPicker({ game, submit, controlPending, socket }: SetupProps) {
  const switches = useRemoteSwitches();
  const control = game.controls.find((c) => c.action === 'setScript');
  if (!control) return null;
  const current = game.script ?? 'horrors';
  const n = game.players.length;
  const options = (Object.keys(SCRIPTS) as RoleScript[])
    .filter((k) => k === current || publicEnabled(switches, 'script.' + k))
    .map((k) => ({
      value: k,
      label: SCRIPTS[k],
      sub: `${playerRange(k)} players`,
      ...(n > maxPlayers(k)
        ? {
            disabled: true,
            reason: `${SCRIPTS[k]} seats up to ${maxPlayers(k)} players, and ${n} are at the table.`,
          }
        : n < minPlayers(k)
          ? {
              reason: `${SCRIPTS[k]} needs ${minPlayers(k)} or more players to start; ${n} are at the table.`,
            }
          : {}),
    }));
  return (
    <div className="roles-pick roles-pick-script">
      <BubblePicker
        label="Script"
        dropdown
        options={options}
        value={current}
        disabled={!socket.connected || controlPending(control) !== 'idle'}
        onChange={(script) => {
          if (script !== current)
            void submit(control, { ...controlValues(control), script });
        }}
      />
    </div>
  );
}

/**
 * Placing the role set on seats: Horrors of Fearville places each role and
 * curse by tap or drag. Divine Celestials deals in Roles and edits a seat's
 * character here.
 */
function SeatsStep(props: SetupProps) {
  const { game } = props;
  if (isHorrorsScript(game.script)) return <LobbySeatGrid {...props} />;
  return <CelestialsSeats {...props} />;
}

/** Divine Celestials: each seat's character, chosen from the script. */
function CelestialsSeats({
  game,
  refresh,
  roleError,
  assignSeatRole,
  actionPending,
  socket,
}: SetupProps) {
  const seatRoleOptions = (player: string) =>
    game.controls
      .find((c) => c.action === 'assignRole' && c.fields[0]?.value === player)
      ?.fields.find((f) => f.key === 'role')?.options ?? [];
  return (
    <section className="panel" aria-label="Seats">
      {roleError && (
        <p className="error" role="alert">
          {roleError}
        </p>
      )}
      <TablePlayers
        game={game}
        refresh={refresh}
        mode="order"
        slot={(p) => (
          <BubblePicker
            label="Assign character"
            triggerLabel={`Assign character to ${p.name}`}
            kind="role"
            options={seatRoleOptions(p.id)}
            value={p.role ?? ''}
            onChange={(v) => {
              if (v !== p.role) void assignSeatRole(p.id, v);
            }}
            players={game.players}
            script={game.script}
            storyteller
            disabled={
              actionPending('assignRole', { player: p.id }) !== 'idle' ||
              !socket.connected
            }
          />
        )}
      />
    </section>
  );
}

/** Horror masks, curses, targets and wards, and the timers. */
function PicksStep({ game, button, open, controlPending, socket }: SetupProps) {
  const save = game.controls.find((c) => c.action === 'saveSetup');
  const configure = game.controls.find((c) => c.action === 'configure');
  const pending = save ? controlPending(save) : 'idle';
  // No curses, masks or targets at this table: nothing to choose.
  const picks = save?.fields.some(
    (f) => f.type !== 'hidden' && f.key !== 'override',
  );
  return (
    <section className="panel setup-picks" data-tutorial="host-picks">
      <h2>Setup picks</h2>
      <p className="muted">
        {picks
          ? 'Choose the Horror masks, place the curses and pick every target and ward. Nothing is filled in for you.'
          : 'This setup has no picks to make.'}
      </p>
      <div className="actions">
        {save && picks && (
          <button
            type="button"
            className={cn('primary', pending === 'sending' && 'action-pending')}
            disabled={!socket.connected || pending !== 'idle'}
            onClick={() => open(save)}
          >
            Choose setup picks
          </button>
        )}
        {configure && button(configure)}
      </div>
    </section>
  );
}
