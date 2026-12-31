'use client';
import type { ReactNode } from 'react';
import { CurseName } from '@/components/curse-mark';
import { CurseIcon, RoleIcon } from '@/components/role-icon';
import { PlayerAvatar } from '@/components/player-avatar';
import { curseDef, role, type Control } from '@/lib/game/types';
import { listed } from '../../../lib/game/listed.ts';
import { type TableContext } from './display.tsx';
import {
  concernsOf,
  openLine,
  taskTitle,
  type NightTask,
} from './night-order.ts';
import { OpenTask, type OpenTaskProps } from './night-task.tsx';
import { controlValues } from './pending.ts';

/**
 * The gold frame at the lantern that stands open: the task in hand, a death
 * or the Bodyguard's answer that holds it up, or the way to dawn once the
 * night is over.
 */
export function NightCard({
  core,
  pendingDeath,
  task,
  button,
  choosing,
  others,
  dawn,
  ...rest
}: Pick<TableContext, 'core' | 'pendingDeath' | 'button'> &
  Omit<OpenTaskProps, 'task' | 'control' | 'step' | 'later' | 'skip'> & {
    task: NightTask | null;
    choosing: boolean;
    others: Control[];
    /** Only the deaths are left: who dies, and the way to the dawn. */
    dawn: { line: string; open: () => void } | null;
  }) {
  const { game } = rest;
  const control = (action: string) => core.find((c) => c.action === action);
  if (pendingDeath && !dawn)
    return (
      <Step
        title={pendingDeath.title}
        text="Resolve this death before the next night task: prevention, then any triggered abilities."
      >
        {button(pendingDeath, true)}
      </Step>
    );
  if (game.pendingBodyguard)
    return (
      <Step
        title="Waiting for the Bodyguard"
        text={`${game.pendingBodyguard} has been told who will die and may take their place.`}
      >
        {others.map((c, i) => button(c, i === 0))}
      </Step>
    );
  if (dawn)
    return (
      <Step title="The night is over" text={dawn.line}>
        <button type="button" className="primary" onClick={dawn.open}>
          Go to dawn
        </button>
      </Step>
    );
  if (!task) {
    const announce = control('dawn');
    return (
      <Step
        title="The night is over"
        text="Review the town, then announce dawn."
      >
        {announce && button(announce, true)}
      </Step>
    );
  }
  // The deaths belong to dawn, after the tasks that were put off.
  const later = control('nightDefer');
  const waiting = game.tasks.filter((t) => !t.done && t.key !== task.key);
  if (task.key === 'deaths' && later && !task.later && waiting.length > 0)
    return (
      <Step
        title="Tonight’s deaths wait for dawn"
        text={`First come back to ${listed(waiting.map((t) => taskTitle(t).filter(Boolean).join(' · ')))}.`}
      >
        <button
          type="button"
          className="primary"
          disabled={
            !rest.socket.connected || rest.controlPending(later) !== 'idle'
          }
          onClick={() => {
            rest.onAct();
            void rest.submit(later, controlValues(later));
          }}
        >
          Go on
        </button>
      </Step>
    );
  const resolve = control('night');
  const step = game.nightConfirmation;
  return (
    <section className="frame-gold night-card" aria-label={task.name}>
      <TaskHead game={game} task={task} choosing={choosing} />
      {resolve && step?.task === task.key && (
        <OpenTask
          {...rest}
          task={task}
          control={resolve}
          step={step}
          later={control('nightDefer')}
          skip={control('nightSkip')}
        />
      )}
    </section>
  );
}

function Step({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <section className="frame-gold night-card" aria-label={title}>
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      <div className="night-card-actions" data-tutorial="flow-actions">
        {children}
      </div>
    </section>
  );
}

/** Whose task it is, which role acts and what the player has sent. */
function TaskHead({
  game,
  task,
  choosing,
}: {
  game: TableContext['game'];
  task: NightTask;
  choosing: boolean;
}) {
  const [title, who] = taskTitle(task);
  const seated = (id: string) => game.players.find((p) => p.id === id);
  const player = task.player ? seated(task.player) : undefined;
  const others = player
    ? []
    : concernsOf(task).flatMap((id) => seated(id) ?? []);
  const curse = curseDef(player?.curse ?? undefined);
  const line = openLine(task, choosing);
  return (
    <>
      <header className="night-card-head">
        {player && (
          <PlayerAvatar
            avatar={player.avatar}
            backdrop={player.backdrop}
            id={player.id}
            dead={!player.alive}
          />
        )}
        <div>
          <h3 tabIndex={-1}>{title}</h3>
          {who && (
            <p>
              {who}
              {player && !player.alive && (
                <small className="muted"> · Dead</small>
              )}
            </p>
          )}
          {curse && (
            <span className="chip is-curse">
              <CurseIcon curse={curse.id} />
              <CurseName curse={curse} />
            </span>
          )}
        </div>
        {task.role && role(task.role) && (
          <span className="night-card-mark">
            <RoleIcon role={task.role} />
          </span>
        )}
      </header>
      {others.length > 0 && (
        <ul className="night-concerns" aria-label="Who it concerns">
          {others.map((p) => (
            <li key={p.id}>
              <PlayerAvatar
                avatar={p.avatar}
                backdrop={p.backdrop}
                id={p.id}
                dead={!p.alive}
              />
              <span>
                {p.name}
                {!p.alive && <small className="muted"> · Dead</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {line && (
        <output className="night-card-status">
          {line === 'Choosing' && (
            <span className="night-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
          {line}
        </output>
      )}
    </>
  );
}
