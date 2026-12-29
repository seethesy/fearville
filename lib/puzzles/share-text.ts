import { PATTERNS } from '../rite/types.ts';
import { clockText } from './clock.ts';
import type { AttemptState, AttemptView } from './types.ts';

/**
 * What goes out with a puzzle's link: how a solved one went and a dare, or an
 * invitation to try it. It never says who shares it.
 */
export function shareText(
  { pattern, level }: Pick<AttemptView, 'pattern' | 'level'>,
  result?: Pick<AttemptState, 'solved' | 'active' | 'score'>,
) {
  const name = PATTERNS[pattern];
  if (!result?.solved) return `Try this ${name} puzzle, Level ${level}.`;
  const { score, active } = result;
  const time = clockText(score?.duration ?? active);
  const points = score
    ? ` for ${score.total.toLocaleString('en-US')} points`
    : '';
  return `I solved ${name} Level ${level} in ${time}${points}. Can you beat it?`;
}
