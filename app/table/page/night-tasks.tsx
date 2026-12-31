'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Lantern } from '@/components/table-marks/lanterns';
import { TabsContent } from '@/components/ui/tabs';
import { NO_CHOICES } from '@/lib/game/dawn-plan';
import { dawnLine } from './dawn-form.ts';
import { DawnScreen } from './dawn-screen.tsx';
import { type TableContext } from './display.tsx';
import { NightCard } from './night-card.tsx';
import { NewTarget } from './new-target.tsx';
import { NO_DRAFT, type NightDraft } from './night-form.ts';
import { controlValues } from './pending.ts';
import {
  lanternLine,
  lanternState,
  nightTimeline,
  openLine,
  resultsWait,
  stillChoosing,
  taskTitle,
  type NightTask,
} from './night-order.ts';

// The path's own controls. The table's others follow it as buttons.
const ORDER_ACTIONS = [
  'night',
  'nightDefer',
  'nightSkip',
  'dawn',
  'resolveDeath',
  'newTarget',
];

/**
 * The Storyteller's Game tab at night: tonight's tasks as lanterns down a
 * path. Finished ones are lit and say what they came to, the first open one
 * stands in the gold frame with everything it needs, and the rest wait in
 * order. On a computer the open task stands beside the path. The Night Rite
 * follows.
 */
export function StorytellerNight({
  game,
  core,
  pendingDeath,
  first,
  button,
  flash,
  rite,
  name,
  compact,
  nightWindowActive,
  clock,
  ...table
}: Pick<
  TableContext,
  | 'game'
  | 'core'
  | 'pendingDeath'
  | 'first'
  | 'button'
  | 'flash'
  | 'name'
  | 'compact'
  | 'nightWindowActive'
  | 'clock'
  | 'open'
  | 'submit'
  | 'controlPending'
  | 'actionPending'
  | 'socket'
  | 'error'
> & { rite: ReactNode }) {
  const [all, setAll] = useState(false);
  // What the Storyteller filled in on each task, kept while a task waits.
  const [drafts, setDrafts] = useState<Record<string, NightDraft>>({});
  const page = useRef<HTMLDivElement>(null);
  const onAct = useNextTask(page, first?.key ?? '');
  // The dawn: what the Storyteller changed about the deaths, kept while they
  // look back at the night.
  const [atDawn, setAtDawn] = useState(false);
  const [choices, setChoices] = useState(NO_CHOICES);
  const plan = game.dawnPlan;
  // The deaths have a screen of their own once nothing else is left.
  const tasks: NightTask[] = plan
    ? game.tasks.filter((t) => t.key !== 'deaths')
    : game.tasks;
  const timeline = nightTimeline(tasks, all);
  // A practice table has no clock, so its players choose for as long as they
  // like.
  const choosing = nightWindowActive || !!game.sandboxHost;
  const others = core.filter((c) => !ORDER_ACTIONS.includes(c.action));
  // A death or the Bodyguard's answer holds up the open task, which then
  // waits with the rest.
  const held = !plan && (!!pendingDeath || !!game.pendingBodyguard);
  const task: NightTask | null = held || plan ? null : (first ?? null);
  const upcoming =
    held && first ? [first, ...timeline.upcoming] : timeline.upcoming;
  const card = (
    <NightCard
      key={task?.key ?? 'step'}
      {...table}
      {...{ game, core, pendingDeath, task, button, choosing, others }}
      {...{ name, nightWindowActive, clock }}
      dawn={
        plan && {
          line: dawnLine(plan.announced.map(name)),
          open: () => setAtDawn(true),
        }
      }
      draft={(task && drafts[task.key]) ?? NO_DRAFT}
      setDraft={(draft) =>
        task && setDrafts((all) => ({ ...all, [task.key]: draft }))
      }
      onAct={onAct}
    />
  );
  const done = tasks.filter((t) => t.done).length;
  const row = (t: NightTask) => (
    <PathRow key={t.key} task={t} choosing={choosing} />
  );
  const open = (
    <li data-state="current" aria-current="step" key="open">
      <Lantern lit />
      {compact ? card : <OpenRow task={task} choosing={choosing} />}
    </li>
  );
  if (plan && atDawn)
    return (
      <TabsContent value="flow" keepMounted>
        <DawnScreen
          {...table}
          {...{ game, name, choices, setChoices }}
          base={plan}
          onBack={() => setAtDawn(false)}
        />
        {rite}
      </TabsContent>
    );
  return (
    <TabsContent value="flow" keepMounted>
      <div
        ref={page}
        className={'night-path-page' + (flash ? ' rite-flash' : '')}
        data-tutorial="flow-panel"
      >
        <section aria-labelledby="night-order-title">
          <h2 id="night-order-title" className="sr-only">
            Tonight’s order
          </h2>
          {nightWindowActive && (
            <StillChoosing
              names={stillChoosing(tasks).map(name)}
              clock={clock}
            />
          )}
          {core
            .filter((c) => c.action === 'newTarget')
            .map((c) => (
              <NewTarget
                key={controlValues(c).player as string}
                control={c}
                {...{ game, ...table }}
              />
            ))}
          <div className="night-count">
            <span className="figure">
              <span aria-hidden="true">
                {done}/{tasks.length}
              </span>
              <span className="sr-only">
                {done} of {tasks.length} done
              </span>
            </span>
            {timeline.earlier > 0 && (
              <button
                type="button"
                className="night-earlier"
                aria-expanded={all}
                aria-controls="night-order"
                onClick={() => setAll(!all)}
              >
                {all ? 'Hide earlier' : `Show ${timeline.earlier} earlier`}
              </button>
            )}
          </div>
          <ol
            id="night-order"
            className="night-path"
            aria-labelledby="night-order-title"
          >
            {timeline.done.map(row)}
            {open}
            {upcoming.map(row)}
          </ol>
          {game.nightNote && <p className="hint">{game.nightNote}</p>}
          {resultsWait(tasks) && (
            <p className="hint">
              Players get tonight’s results together, once every task is done.
            </p>
          )}
          {game.hints.map((h) => (
            <p className="error" key={h}>
              {h}
            </p>
          ))}
          {!game.pendingBodyguard && others.length > 0 && (
            <div className="actions">{others.map((c) => button(c))}</div>
          )}
        </section>
        {!compact && <div className="night-beside">{card}</div>}
      </div>
      {rite}
    </TabsContent>
  );
}

/**
 * Brings the next task to the top of the page and to a screen reader once the
 * one resolved from here is gone. A change made elsewhere moves nothing.
 */
function useNextTask(
  page: React.RefObject<HTMLDivElement | null>,
  current: string,
) {
  const acted = useRef('');
  useEffect(() => {
    if (!acted.current || acted.current === current) return;
    acted.current = '';
    const heading = page.current?.querySelector<HTMLElement>('.night-card h3');
    heading?.focus({ preventScroll: true });
    (heading?.closest('li') ?? page.current)?.scrollIntoView({
      block: 'start',
    });
  }, [current, page]);
  return () => {
    acted.current = current;
  };
}

/** Who has not answered yet and how long they have. */
function StillChoosing({ names, clock }: { names: string[]; clock: string }) {
  return (
    <div className="night-choosing">
      <output>
        {names.length ? (
          <>
            <strong>Still choosing:</strong> {names.join(', ')}
          </>
        ) : (
          <strong>Everyone has answered.</strong>
        )}
      </output>
      <span className="figure" role="timer" aria-label="Time left to choose">
        {clock}
      </span>
      <small>
        Once everyone has answered or the time is up, the app finishes every
        task that needs nothing from you. You can fill in the open task now.
      </small>
    </div>
  );
}

const SPOKEN = { done: 'Done', later: 'Put off', waiting: 'Waiting' } as const;

/** A lantern that is not open: finished, waiting or put off. */
function PathRow({ task, choosing }: { task: NightTask; choosing: boolean }) {
  const state = lanternState(task, false) as keyof typeof SPOKEN;
  const [title, who] = taskTitle(task);
  const line = lanternLine(task, choosing);
  return (
    <li data-state={state}>
      <Lantern lit={state === 'done'} />
      <span className="night-name">
        <strong>{title}</strong>
        {who && <small>{who}</small>}
        {task.auto ? (
          <small>Done by the app</small>
        ) : (
          <span className={state === 'later' ? 'night-later' : 'sr-only'}>
            {SPOKEN[state]}
          </span>
        )}
      </span>
      {line && <span className="night-said">{line}</span>}
    </li>
  );
}

/** The open task's place on the path, where its card stands beside it. */
function OpenRow({
  task,
  choosing,
}: {
  task: NightTask | null;
  choosing: boolean;
}) {
  const [title, who] = task ? taskTitle(task) : ['Dawn', ''];
  return (
    <>
      <span className="night-name">
        <strong>{title}</strong>
        {who && <small>{who}</small>}
      </span>
      {task && <span className="night-said">{openLine(task, choosing)}</span>}
    </>
  );
}
