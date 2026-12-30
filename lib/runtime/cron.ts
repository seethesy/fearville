/**
 * Does one job of the cron trigger after another. One that fails holds up none
 * of the others, and the run still counts as failed.
 */
export async function each(
  ...jobs: readonly (() => Promise<unknown>)[]
): Promise<void> {
  const errors: unknown[] = [];
  for (const job of jobs)
    try {
      await job();
    } catch (error) {
      errors.push(error);
    }
  if (errors.length === 1) throw errors[0];
  if (errors.length) throw new AggregateError(errors, 'Several jobs failed.');
}
