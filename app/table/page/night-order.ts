// The Storyteller's night as a path of lanterns: the finished tasks, the one
// that stands open and the tasks still to come, in tonight's order.

export type NightTask = {
  key: string;
  name: string;
  /** The acting role's id, or the kind of a task that no role acts in. */
  role?: string;
  done: boolean;
  player?: string;
  concerns?: string[];
  asksChoice?: boolean;
  /** What a finished task came to, in one line. */
  result?: string;
  /** The app finished it: nothing about it was left to decide. */
  auto?: boolean;
  /** What its player has chosen, while it waits. */
  sent?: string;
  /** It was put off, and comes back after the others. */
  later?: boolean;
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
 * Whether what a finished task told its player is still held back, until the
 * last task is done. Introductions go out at nightfall and the deaths with
 * the dawn, so neither counts.
 */
export function resultsWait(tasks: NightTask[]): boolean {
  const told = tasks.filter(
    (t) => !['minioninfo', 'demoninfo', 'deaths'].includes(t.key),
  );
  return told.some((t) => t.done) && told.some((t) => !t.done);
}

/** A task's name and whose it is: "Tracker" and "Player 7". */
export function taskTitle(task: Pick<NightTask, 'name'>): [string, string] {
  const [title, ...who] = task.name.split(' · ');
  return [title, who.join(' · ')];
}

/** How a lantern on the path stands. */
export type LanternState = 'done' | 'current' | 'waiting' | 'later';
export function lanternState(task: NightTask, current: boolean): LanternState {
  if (task.done) return 'done';
  if (current) return 'current';
  return task.later ? 'later' : 'waiting';
}

/**
 * The line beside a lantern that is not open: what a finished task came to,
 * and for one that waits the choice its player sent, or whether they are
 * still choosing. While players choose, "Ready" marks every task that waits
 * for nobody.
 */
export function lanternLine(task: NightTask, choosing: boolean): string {
  if (task.done) return task.result ?? 'Done';
  if (task.sent) return task.sent;
  if (task.asksChoice) return choosing ? 'Choosing' : 'No choice sent';
  return choosing ? 'Ready' : '';
}

/** The players who have not answered yet, each once, in tonight's order. */
export function stillChoosing(tasks: NightTask[]): string[] {
  return [
    ...new Set(
      tasks
        .filter((t) => !t.done && t.asksChoice && !t.sent && t.player)
        .map((t) => t.player!),
    ),
  ];
}

/**
 * The line under the open task: what its player chose, that they are still
 * choosing, or that they sent nothing. A task that asks nobody needs none.
 */
export function openLine(task: NightTask, choosing: boolean): string {
  if (task.sent)
    return task.sent === 'Passed' ? 'Passed' : `Chose ${task.sent}`;
  if (!task.asksChoice) return '';
  return choosing ? 'Choosing' : 'No choice sent. Choose for them.';
}
