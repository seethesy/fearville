import { clockText } from './clock.ts';
import { GAME_NAMES } from './games.ts';
import type { AttemptState, AttemptView } from './types.ts';

type Shared = Pick<AttemptView, 'pattern' | 'level' | 'stage'>;

/** A campaign's levels are its stages, whatever the difficulty of each. */
export const levelText = ({ level, stage }: Shared) =>
  stage ? `Campaign Level ${stage}` : `Level ${level}`;

/**
 * What goes out with a puzzle's link: how a solved one went and a dare, or an
 * invitation to try it. It never says who shares it.
 */
export function shareText(
  view: Shared,
  result?: Pick<AttemptState, 'solved' | 'active' | 'score'>,
) {
  const name = GAME_NAMES[view.pattern];
  const where = levelText(view);
  if (!result?.solved) return `Try this ${name} puzzle, ${where}.`;
  const { score, active } = result;
  const time = clockText(score?.duration ?? active);
  const points = score
    ? ` for ${score.total.toLocaleString('en-US')} points`
    : '';
  return `I solved ${name} ${where} in ${time}${points}. Can you beat it?`;
}
