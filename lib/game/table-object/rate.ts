import { RATE_LIMITED } from '../../http/response.ts';

/**
 * FEAR-80: the per-credential table-action limit, counted by the table's own
 * Durable Object instead of a D1 write per action. A seat credential belongs
 * to exactly one table, so its object sees every socket and HTTP action for
 * it. Counts live in memory and are lost when the object is evicted; the
 * limit guards against floods, not exact billing, so that is acceptable.
 * Same fixed one-minute window as `countAttempt`.
 */
export class ActionLimiter {
  private window = -1;
  private counts = new Map<string, number>();
  private readonly limit: number;
  constructor(limit: number) {
    this.limit = limit;
  }
  count(id: string, now = Date.now()) {
    const window = Math.floor(now / 60000);
    if (window !== this.window) {
      this.window = window;
      this.counts.clear();
    }
    const count = (this.counts.get(id) ?? 0) + 1;
    this.counts.set(id, count);
    if (count > this.limit) throw Error(RATE_LIMITED);
  }
}
