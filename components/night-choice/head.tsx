'use client';
import type { ReactNode } from 'react';
import { Timer } from 'lucide-react';
import { RoleIcon } from '@/components/role-icon';
import { useRoleName } from '@/components/role-text';
import { role } from '@/lib/game/types';
import { formatTimer } from '@/lib/game/timer-format';
import { Fuse, type ChoiceClock } from './fuse.tsx';

/** The role's icon beside the night choice's title, named for assistive
 * technology: the role the player's own view gives the choice. Neutral, so
 * the screen looks the same for every role from across the table. */
function ChoiceRoleIcon({ id }: { id: string }) {
  const name = useRoleName()(id, role(id)?.name ?? '');
  return (
    <span className="choice-role" data-role={id}>
      <RoleIcon role={id} />
      <span className="sr-only">{name}</span>
    </span>
  );
}

/**
 * The gold frame a night choice opens with: the title, the question, the
 * fuse and the time left in figures, red in the last 20 seconds. `figures`
 * is off when the same time already stands at the top of the page. `roleId`
 * puts the role's icon beside the title; a masked choice (an Amnesiac's)
 * passes none.
 */
export function ChoiceHead({
  clock,
  figures = true,
  roleId = null,
  title = 'Your night choice',
  children,
  body,
  foot,
}: {
  clock: ChoiceClock | null;
  figures?: boolean;
  roleId?: string | null;
  title?: string;
  /** The question, under the title. */
  children?: ReactNode;
  /** Under both, over the frame's full width. */
  body?: ReactNode;
  /** After the fuse. */
  foot?: ReactNode;
}) {
  const caption = clock?.seconds ? 'left to choose' : 'Time is up';
  return (
    <div className="panel frame-gold choice-head">
      {roleId && <ChoiceRoleIcon id={roleId} />}
      <div className="choice-words">
        <h2>{title}</h2>
        {children}
      </div>
      {clock && figures && (
        <div
          role="timer"
          className={'choice-timer' + (clock.urgent ? ' timer-urgent' : '')}
          aria-label={`${formatTimer(clock.seconds)} ${caption}`}
        >
          <Timer aria-hidden="true" />
          <strong className="figure">{formatTimer(clock.seconds)}</strong>
        </div>
      )}
      {body && <div className="choice-body">{body}</div>}
      {clock && clock.seconds > 0 && <Fuse clock={clock} />}
      {foot}
    </div>
  );
}
