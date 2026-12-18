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
import { RolePresets } from '@/components/role-presets';
import { RoleAssignmentPalette } from '@/components/role-assignment-palette';
import { NightRite } from '@/components/rite/night-rite';
import { useRemoteSwitches } from '@/components/remote-switches';
import { publicEnabled } from '@/lib/flags/catalog';
import { cn } from '@/lib/utils';
import { type TableContext } from './display.tsx';
import { LobbySeatGrid } from './lobby-seat-grid.tsx';
import { STEPS, checksByStep, type SetupStep } from './setup-steps.ts';

type SetupProps = Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'button'
  | 'open'
  | 'controlPending'
  | 'roleError'
  | 'selectedRole'
  | 'setSelectedRole'
  | 'dropSeat'
  | 'setDropSeat'
  | 'assignSeatRole'
  | 'actionPending'
  | 'socket'
  | 'setChatPlayer'
  | 'setActiveTab'
  | 'setupStep'
  | 'setSetupStep'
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
function RolesStep({ game, refresh, button }: SetupProps) {
  // Switched-off scripts leave the picker (the server refuses them).
  const switches = useRemoteSwitches();
  return (
    <>
      <section className="panel" data-tutorial="host-setup">
        <h2>{game.scriptName}</h2>
        {game.controls
          .filter((c) => c.action === 'setScript')
          .map((c) =>
            button({
              ...c,
              fields: c.fields?.map((f) =>
                f.key === 'script' && f.options
                  ? {
                      ...f,
                      options: f.options.filter(
                        (o) =>
                          o.value === f.value ||
                          publicEnabled(switches, 'script.' + o.value),
                      ),
                    }
                  : f,
              ),
            }),
          )}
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
        <RolePresets game={game} refresh={refresh} />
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

/** Placing the roles on seats. */
function SeatsStep(props: SetupProps) {
  const { game, button, roleError, selectedRole, setSelectedRole } = props;
  return (
    <>
      <section className="panel" data-tutorial="host-assign">
        <h2>Assign the town’s characters.</h2>
        <p className="muted">
          {game.script === 'holyMoonStars'
            ? 'Edit each seat to choose its character, or deal at random in Roles and adjust any seat. Roles are revealed only when the first night starts.'
            : 'Place each role of the role set on a seat, or press Shuffle onto seats and adjust any seat. Roles are revealed only when the first night starts.'}
        </p>
        <div className="actions">
          {game.controls
            .filter((c) => c.action === 'shuffleRoles')
            .map((c) => button(c, true))}
        </div>
      </section>
      {roleError && (
        <p className="error" role="alert">
          {roleError}
        </p>
      )}
      <div className="role-assignment-layout">
        <RoleAssignmentPalette
          game={game}
          selected={selectedRole}
          onSelect={setSelectedRole}
        />
        <LobbySeatGrid {...props} />
      </div>
    </>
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
