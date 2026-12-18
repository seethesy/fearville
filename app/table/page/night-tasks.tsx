'use client';
import type { ReactNode } from 'react';
import { TabsContent } from '@/components/ui/tabs';
import { type TableContext } from './display.tsx';

/** The Storyteller's Game tab at night: tonight's tasks and their actions. */
export function StorytellerNight({
  game,
  core,
  pendingDeath,
  first,
  button,
  flash,
  rite,
}: Pick<
  TableContext,
  'game' | 'core' | 'pendingDeath' | 'first' | 'button' | 'flash'
> & { rite: ReactNode }) {
  return (
    <TabsContent value="flow">
      {rite}
      <div className="workspace-grid flow-dashboard">
        <section
          className={'panel flow-panel' + (flash ? ' rite-flash' : '')}
          data-tutorial="flow-panel"
        >
          <h2>
            {pendingDeath
              ? pendingDeath.title
              : game.pendingBodyguard
                ? 'Waiting for the Bodyguard'
                : first?.name || 'The night is complete.'}
          </h2>
          <p className="muted">
            {pendingDeath
              ? 'Resolve this death before the next night task: prevention, then any triggered abilities.'
              : game.pendingBodyguard
                ? `${game.pendingBodyguard} has been told who will die and may take their place.`
                : first
                  ? game.nightConfirmation?.choice
                    ? 'The player sent their choice. Open the action to review and confirm it.'
                    : 'Waiting for the player’s choice, or open the action to enter it yourself.'
                  : 'Review the town, then announce dawn.'}
          </p>
          <ol className="night-list">
            {game.tasks.map((t, i) => (
              <li
                key={t.key}
                className={
                  t.done ? 'completed' : first?.key === t.key ? 'current' : ''
                }
              >
                <span>{t.done ? '✓' : String(i + 1).padStart(2, '0')}</span>
                {t.name}
                <small>
                  {t.done ? 'Complete' : first?.key === t.key ? 'Up next' : ''}
                </small>
              </li>
            ))}
          </ol>
          {game.hints.map((h) => (
            <p className="error" key={h}>
              {h}
            </p>
          ))}
          <div className="actions" data-tutorial="flow-actions">
            {core.map((c, i) => button(c, i === 0))}
          </div>
        </section>
      </div>
    </TabsContent>
  );
}
