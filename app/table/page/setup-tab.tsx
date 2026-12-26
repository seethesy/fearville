'use client';
// The Storyteller's Setup tab (the Seats tab until the game starts): four
// steps, Roles, Seats, Setup and Night Rite, as lanterns along a path. Any
// step opens at any time and saves as it goes; a lantern burns once the
// server reports nothing left to do for its step (`game.setupChecks`). Each
// step's foot says what is still missing and leads on to the next one, and
// the last leads back to the Lobby.
import { useState, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { GlossaryText } from '@/components/glossary-text';
import { RolePicker } from '@/components/role-picker';
import { PresetPicker } from '@/components/role-presets';
import { RandomizeRoles } from '@/components/randomize-roles';
import { BubblePicker } from '@/components/bubble-picker';
import { RiteSetup } from '@/components/rite/night-rite/setup';
import { useRemoteSwitches } from '@/components/remote-switches';
import { publicEnabled } from '@/lib/flags/catalog';
import {
  SCRIPTS,
  maxPlayers,
  minPlayers,
  playerRange,
  type RoleScript,
} from '@/lib/game/types';
import { unseatedText } from '@/lib/game/seat-order';
import { cn } from '@/lib/utils';
import { type TableContext } from './display.tsx';
import { LobbySeatGrid } from './lobby-seat-grid.tsx';
import { controlValues } from './pending.ts';
import { SetupDecisionCards } from './setup-decision-cards.tsx';
import { SetupLanterns } from './setup-lanterns.tsx';
import { STEPS, stepLine, type SetupStep } from './setup-steps.ts';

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
  const { game, refresh, setupStep, setSetupStep, setActiveTab, socket } =
    props;
  // Opens a step at the top of the page, with focus on its lantern.
  const go = (step: SetupStep) => {
    setSetupStep(step);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`.setup-tab [data-step="${step}"]`)
        ?.focus({ preventScroll: true }),
    );
  };
  const rite = game.rite;
  return (
    <div className="setup-tab">
      <SetupLanterns game={game} current={setupStep} onStep={setSetupStep} />
      {STEPS.map((s, i) => {
        const foot = (
          <SetupFoot
            label={s.next}
            line={stepLine(game, s.key)}
            counted={s.key === 'seats' && !unseatedText(game.players)}
            onNext={() =>
              i < STEPS.length - 1 ? go(STEPS[i + 1].key) : setActiveTab('flow')
            }
          />
        );
        return (
          <section
            key={s.key}
            className={`setup-step setup-step-${s.key}`}
            aria-label={`${s.label} step`}
            hidden={s.key !== setupStep}
          >
            {s.key === 'roles' && <RolesStep {...props} />}
            {s.key === 'seats' && <LobbySeatGrid {...props} foot={foot} />}
            {s.key === 'setup' && (
              <SetupDecisionCards {...{ game, refresh, socket }} />
            )}
            {s.key === 'rite' && rite?.host && (
              <RiteSetup game={game} rite={rite} refresh={refresh} />
            )}
            {s.key !== 'seats' && foot}
          </section>
        );
      })}
    </div>
  );
}

/** A step's foot: what is still missing, over the way on. */
function SetupFoot({
  label,
  line,
  counted,
  onNext,
}: {
  label: string;
  line: string;
  /** The page already shows how much is left: only a screen reader hears it. */
  counted: boolean;
  onNext: () => void;
}): ReactNode {
  return (
    <div className="setup-foot">
      <p
        className={cn('setup-missing', counted && 'sr-only')}
        aria-live="polite"
      >
        {line && <GlossaryText text={line} />}
      </p>
      <button type="button" className="primary" onClick={onNext}>
        {label}
      </button>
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
          {/* Presets are Horrors of Fearville only. */}
          <PresetPicker game={game} refresh={refresh} />
          <RandomizeRoles game={game} refresh={refresh} />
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
      </section>
      <RolePicker game={game} refresh={refresh} />
    </>
  );
}

/**
 * The script dropdown. Switched-off scripts leave it (the server refuses
 * them); a script too small for the table is greyed with the reason. Another
 * script takes every chosen and placed role away, so it asks first.
 */
function ScriptPicker({ game, submit, controlPending, socket }: SetupProps) {
  const switches = useRemoteSwitches();
  // The script that waits for the answer to "Change the script?".
  const [asked, setAsked] = useState<RoleScript | ''>('');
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
  const change = (script: string) =>
    void submit(control, { ...controlValues(control), script });
  return (
    <div className="roles-pick roles-pick-script">
      <BubblePicker
        label="Script"
        dropdown
        options={options}
        value={current}
        disabled={!socket.connected || controlPending(control) !== 'idle'}
        onChange={(script) => {
          if (script === current) return;
          if (game.roleSet || game.players.some((p) => p.role || p.curse))
            setAsked(script as RoleScript);
          else change(script);
        }}
      />
      <AlertDialog
        open={!!asked}
        onOpenChange={(open) => {
          if (!open) setAsked('');
        }}
      >
        <AlertDialogContent className="action-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {asked && `Change to ${SCRIPTS[asked]}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              The roles and curses you chose and placed are taken out.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <button
              type="button"
              className="danger"
              onClick={() => {
                change(asked);
                setAsked('');
              }}
            >
              Change script
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
