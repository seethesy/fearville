'use client';
// The four setup steps as lanterns along a path, on the Storyteller's Lobby
// and above every step's page. A lantern burns once the server reports
// nothing left to do for its step; a tap opens the step.
import { Lantern } from '@/components/table-marks/lanterns';
import type { GameView } from '@/lib/game/view';
import { STEPS, checksByStep, type SetupStep } from './setup-steps.ts';

/** The way from the page's edge past the four lanterns and on. */
const PATH =
  'M-14 96C8 82 24 77 45 77S106 63 134 63s62 16 90 16 60-13 89-14 40-14 60-26';

export function SetupLanterns({
  game,
  current,
  onStep,
}: {
  game: Pick<GameView, 'setupChecks'>;
  /** The step whose page is open. */
  current?: SetupStep;
  onStep: (step: SetupStep) => void;
}) {
  const by = checksByStep(game.setupChecks);
  return (
    <nav className="setup-steps" aria-label="Setup steps">
      <svg viewBox="0 0 358 124" preserveAspectRatio="none" aria-hidden="true">
        <path d={PATH} className="path-edge" />
        <path d={PATH} className="path-dots" />
      </svg>
      <ol>
        {STEPS.map((s) => {
          const done = !by[s.key].length;
          return (
            <li key={s.key}>
              <button
                type="button"
                aria-label={`${s.label}, ${done ? 'done' : 'something left to do'}`}
                aria-current={s.key === current ? 'step' : undefined}
                data-step={s.key}
                data-tutorial={current ? s.tutorial : undefined}
                onClick={() => onStep(s.key)}
              >
                <Lantern lit={done} />
                <span>{s.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
