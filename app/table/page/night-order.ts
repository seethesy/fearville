// The Storyteller's night order as a timeline: done tasks, the current step
// and the tasks still to come, in tonight's order.

export type NightTask = {
  key: string;
  name: string;
  /** The acting role's id, or the kind of a task that no role acts in. */
  role?: string;
  done: boolean;
  player?: string;
  concerns?: string[];
  asksChoice?: boolean;
};

/**
 * Splits tonight's order around the first task not done. Only the latest
 * done task shows until `all` is set, so the current step stays near the top
 * of a phone screen however far the night has gone; `folded` counts the done
 * tasks left out. `upcoming` keeps the order, done or not.
 */
export function nightTimeline<T extends { done: boolean }>(
  tasks: T[],
  all: boolean,
) {
  const index = tasks.findIndex((t) => !t.done);
  const before = index < 0 ? tasks : tasks.slice(0, index);
  const earlier = Math.max(0, before.length - 1);
  return {
    earlier,
    folded: all ? 0 : earlier,
    done: all ? before : before.slice(earlier),
    current: index < 0 ? null : tasks[index],
    upcoming: index < 0 ? [] : tasks.slice(index + 1),
  };
}

/**
 * The players a task concerns. A view without the list falls back to the
 * task's acting player.
 */
export function concernsOf(task: NightTask): string[] {
  return task.concerns ?? (task.player ? [task.player] : []);
}

/**
 * The line under the current task: whose choice it waits for, or that the
 * choice has arrived. A task without a player's choice needs no line.
 */
export function stepStatus(
  task: NightTask,
  choiceSent: boolean,
  name: (id: string) => string,
): string {
  const who = task.player ? name(task.player) : 'The player';
  if (choiceSent)
    return `${who} sent their choice. Open the task to review it.`;
  if (task.asksChoice && task.player)
    return `Waiting for ${who}’s choice, or enter it yourself.`;
  return '';
}
