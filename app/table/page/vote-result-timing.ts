import { MOTION } from '../../../lib/motion.ts';

// When each answer of a finished vote appears, and when the verdict lands,
// in milliseconds from the start of the count.

/** The pause before the first answer appears. */
export const VOTE_RESULT_LEAD = 300;
/** How long the verdict stamp takes to land. */
export const VOTE_RESULT_STAMP = 260;
/** How long the landed verdict stays before the page moves on. */
export const VOTE_RESULT_LINGER = 1500;

export type VoteResultTimeline = {
  /** Gap between one answer and the next. */
  step: number;
  /** When each answer appears, in seat order. */
  answers: number[];
  /** When the verdict stamp starts to land (one step after the last answer). */
  verdict: number;
  /** When the stamp has landed. */
  landed: number;
  /** When the panel gives way to the page after the vote. */
  release: number;
};

/**
 * Each answer follows the last after `MOTION.voteStep`; with many voters the
 * gap shortens so the count, stamp included, never takes longer than
 * `MOTION.voteMax`.
 */
export function voteResultTimeline(voters: number): VoteResultTimeline {
  const n = Math.max(0, Math.floor(voters));
  const room = MOTION.voteMax - VOTE_RESULT_LEAD - VOTE_RESULT_STAMP;
  const step = n ? Math.min(MOTION.voteStep, room / n) : 0;
  const answers = Array.from(
    { length: n },
    (_, i) => VOTE_RESULT_LEAD + i * step,
  );
  const verdict = VOTE_RESULT_LEAD + n * step;
  const landed = verdict + VOTE_RESULT_STAMP;
  return {
    step,
    answers,
    verdict,
    landed,
    release: landed + VOTE_RESULT_LINGER,
  };
}
