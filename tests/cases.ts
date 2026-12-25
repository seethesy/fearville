// Ordered cases of one test, for suites whose steps share a table.
import type { TestContext } from 'node:test';

/**
 * Returns `step`, which runs one named sub-test and resolves with what it
 * returns. Each step builds on the table the ones before it left, so a failed
 * step ends the whole test instead of failing every step after it. Steps run
 * one after another and do not nest.
 */
export function steps(t: TestContext) {
  let running = '';
  return async function step<T>(
    name: string,
    run: () => T | Promise<T>,
  ): Promise<T> {
    // node:test would wait forever for a step started inside another.
    if (running) throw new Error(`${name} started before ${running} ended.`);
    running = name;
    const done: { value?: { it: T }; error?: unknown } = {};
    await t.test(name, async () => {
      try {
        done.value = { it: await run() };
      } catch (error) {
        done.error = error;
        throw error;
      }
    });
    running = '';
    if (!done.value) throw done.error ?? new Error(`${name} did not finish.`);
    return done.value.it;
  };
}
