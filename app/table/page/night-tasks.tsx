'use client';
import { useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { CurseIcon, RoleIcon } from '@/components/role-icon';
import { role } from '@/lib/game/types';
import { PlayerAvatar } from '@/components/player-avatar';
import { TabsContent } from '@/components/ui/tabs';
import { type TableContext } from './display.tsx';
import {
  concernsOf,
  nightTimeline,
  stepStatus,
  type NightTask,
} from './night-order.ts';

// The night order's own controls. Skip lives inside the opened task, behind
// a confirmation, so it never sits beside the main action here.
const ORDER_ACTIONS = [
  'night',
  'nightDefer',
  'nightSkip',
  'dawn',
  'resolveDeath',
];

/**
 * The Storyteller's Game tab at night: tonight's order as a timeline. Done
 * tasks are marked, the current step holds who it concerns and its actions,
 * and the tasks still to come follow in order. The Night Rite comes after.
 */
export function StorytellerNight({
  game,
  core,
  pendingDeath,
  first,
  button,
  flash,
  rite,
}: Pick<
  TableContext,
  'game' | 'core' | 'pendingDeath' | 'first' | 'button' | 'flash'
> & { rite: ReactNode }) {
  const [all, setAll] = useState(false);
  const tasks: NightTask[] = game.tasks;
  const timeline = nightTimeline(tasks, all);
  const resolve = core.find((c) => c.action === 'night');
  const later = core.find((c) => c.action === 'nightDefer');
  const dawn = core.find((c) => c.action === 'dawn');
  const others = core.filter((c) => !ORDER_ACTIONS.includes(c.action));
  const player = (id: string) => game.players.find((p) => p.id === id);
  const name = (id: string) => player(id)?.name ?? 'The player';
  // A death or the Bodyguard's answer holds up the current task, which then
  // waits with the rest.
  const held = !!pendingDeath || !!game.pendingBodyguard;
  const task = held ? null : first;
  const upcoming =
    held && first ? [first, ...timeline.upcoming] : timeline.upcoming;
  const step = pendingDeath
    ? {
        title: pendingDeath.title,
        status:
          'Resolve this death before the next night task: prevention, then any triggered abilities.',
        actions: [button(pendingDeath, true)],
      }
    : game.pendingBodyguard
      ? {
          title: 'Waiting for the Bodyguard',
          status: `${game.pendingBodyguard} has been told who will die and may take their place.`,
          actions: others.map((c, i) => button(c, i === 0)),
        }
      : task
        ? {
            title: task.name,
            status: stepStatus(
              task,
              !!game.nightConfirmation?.choice &&
                game.nightConfirmation.task === task.key,
              name,
            ),
            actions: [
              resolve && button(resolve, true, 'Open task'),
              later && button(later, false, 'Later'),
            ],
          }
        : {
            title: 'The night is complete.',
            status: 'Review the town, then announce dawn.',
            actions: [dawn && button(dawn, true)],
          };
  const concerns = task
    ? concernsOf(task).flatMap((id) => player(id) ?? [])
    : [];
  return (
    <TabsContent value="flow">
      <div className="workspace-grid flow-dashboard">
        <section
          className={'panel flow-panel' + (flash ? ' rite-flash' : '')}
          data-tutorial="flow-panel"
          aria-labelledby="night-order-title"
        >
          <h2 id="night-order-title">Tonight’s order</h2>
          {timeline.earlier > 0 && (
            <button
              type="button"
              className="night-earlier"
              aria-expanded={all}
              aria-controls="night-order"
              onClick={() => setAll(!all)}
            >
              <ChevronDown aria-hidden="true" />
              {all
                ? 'Hide earlier tasks'
                : `Show ${timeline.earlier} earlier task${timeline.earlier === 1 ? '' : 's'}`}
            </button>
          )}
          <ol
            id="night-order"
            className="night-list"
            aria-labelledby="night-order-title"
          >
            {timeline.done.map((t) => (
              <NightRow key={t.key} task={t} />
            ))}
            <li
              className="current"
              aria-current="step"
              key={task?.key ?? 'step'}
            >
              <span className="night-marker" aria-hidden="true" />
              <div className="night-step">
                <h3>
                  {task && <TaskIcon task={task} />}
                  {step.title}
                </h3>
                {concerns.length > 0 && (
                  <ul className="night-concerns" aria-label="Who it concerns">
                    {concerns.map((p) => (
                      <li key={p.id}>
                        <PlayerAvatar
                          avatar={p.avatar}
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
                {step.status && <p className="muted">{step.status}</p>}
                <div
                  className="night-step-actions"
                  data-tutorial="flow-actions"
                >
                  {step.actions}
                </div>
              </div>
            </li>
            {upcoming.map((t) => (
              <NightRow key={t.key} task={t} />
            ))}
          </ol>
          {game.hints.map((h) => (
            <p className="error" key={h}>
              {h}
            </p>
          ))}
          {!game.pendingBodyguard && others.length > 0 && (
            <div className="actions">{others.map((c) => button(c))}</div>
          )}
        </section>
      </div>
      {rite}
    </TabsContent>
  );
}

/** The icon of the role or curse a task belongs to; an introduction or the
 * night's deaths have none. Storyteller only, so it may show the team. */
function TaskIcon({ task }: { task: NightTask }) {
  if (task.role && role(task.role))
    return <RoleIcon role={task.role} tone="team" />;
  return <CurseIcon curse={task.role ?? ''} tone="team" />;
}

/** A task in the order that is not the current step: done, or to come. */
function NightRow({ task }: { task: NightTask }) {
  return (
    <li className={task.done ? 'completed' : 'upcoming'}>
      <span className="night-marker" aria-hidden="true">
        {task.done && <Check />}
      </span>
      <span className="night-name">
        <TaskIcon task={task} />
        {task.name}
      </span>
      {task.done && <small>Done</small>}
    </li>
  );
}
