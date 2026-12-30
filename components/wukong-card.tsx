'use client';
// What Wukong's own card says beside their role: the abilities and lives they
// have gained, and the way to send in everybody's roles.
import { RoleIcon } from '@/components/role-icon';
import { RoleName } from '@/components/role-text';
import { role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';

export type Holdings = NonNullable<GameView['wukong']>;

const usesLeft = (left: number | null) => {
  if (left === null) return 'No limit';
  if (!left) return 'Used';
  return left === 1 ? '1 use' : `${left} uses`;
};

export function WukongCard({
  held,
  onNameRoles,
}: {
  held: Holdings;
  /** Opens the list of everybody's roles. */
  onNameRoles?: () => void;
}) {
  const { lives, abilities, misses, dayUsed, canGuess, list } = held;
  return (
    <>
      <section className="role-reveal-told">
        <h3>What you hold</h3>
        <p>
          {lives
            ? `${lives} extra ${lives === 1 ? 'life' : 'lives'}. Each one saves you from one death.`
            : 'No extra lives.'}
        </p>
        {abilities.length ? (
          <ul className="role-reveal-dead">
            {abilities.map((a) => (
              <li key={a.role}>
                <RoleIcon role={a.role} tone="team" />
                <strong>
                  <RoleName id={a.role} fallback={role(a.role)?.name ?? ''} />
                </strong>
                <span>{usesLeft(a.left)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>No abilities to use yet.</p>
        )}
        {misses !== null && (
          <p>
            Your wrong guesses as Dreameater: {misses}. From the third on, each
            one kills you.
          </p>
        )}
        {dayUsed && <p>You have used an ability today.</p>}
      </section>
      {(canGuess || list) && (
        <section className="role-reveal-told">
          <h3>Name every role</h3>
          <p>
            {list?.right
              ? 'Every role is right. You have won.'
              : list
                ? 'Your last list was not right.'
                : 'Name the role of every other player, the dead included, and you win.'}
          </p>
          {canGuess && !list?.right && onNameRoles && (
            <button
              type="button"
              className="secondary full"
              onClick={onNameRoles}
            >
              Name every role
            </button>
          )}
        </section>
      )}
    </>
  );
}
