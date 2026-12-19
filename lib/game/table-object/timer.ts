import type { Game } from '../types.ts';
import type { TableContext } from './context.ts';

/**
 * Record that the table's deadlines were handled up to `now`. The mark is
 * written with the commit that handles them (`next`, when the tick changed
 * the game or a deadline was due) or on its own. When nothing was written
 * the mark goes back to where it was, so the next alarm handles the same
 * deadline again instead of taking it for done.
 */
export async function handledThroughMethod(
  this: Pick<TableContext, 'game' | 'meta' | 'parts' | 'commit' | 'schedule'>,
  next: Game,
  changed: boolean,
  due: number | null,
  now: number,
): Promise<void> {
  const meta = this.meta!,
    through = meta.timerThrough;
  meta.timerThrough = now;
  try {
    if (changed || (due !== null && due <= now))
      await this.commit(next, undefined, 'alarm', now);
    else {
      this.parts.save(this.game!, meta);
      await this.schedule();
    }
  } catch (error) {
    // A commit that reached storage replaced the metadata; its mark stands.
    if (this.meta === meta) {
      if (through === undefined) delete meta.timerThrough;
      else meta.timerThrough = through;
    }
    throw error;
  }
}
