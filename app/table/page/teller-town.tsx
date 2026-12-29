'use client';
import { PlayerAvatar } from '@/components/player-avatar';
import { RoleIcon } from '@/components/role-icon';
import { role } from '@/lib/game/types';
import { type TableContext } from './display.tsx';
import { seatControl } from './seat-form.ts';

/**
 * The town at a glance: how many live, how many are dead and what an
 * execution needs, then every player in seat order with their role, a gray
 * picture once dead, and every state the Storyteller tracks for them. A tap
 * opens the player's sheet. Storyteller only: it reads roles and states.
 */
export function TellerTown({
  game,
  open,
}: Pick<TableContext, 'game' | 'open'>) {
  const living = game.players.filter((p) => p.alive).length;
  return (
    <section className="panel teller-town" aria-label="The town">
      <dl className="teller-town-figures">
        {[
          ['Living', living],
          ['Dead', game.players.length - living],
          ['Votes needed', Math.ceil(living / 2)],
        ].map(([label, count]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="figure">{count}</dd>
          </div>
        ))}
      </dl>
      <ul className="teller-town-grid">
        {game.players.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className="teller-town-player"
              data-dead={p.alive ? undefined : ''}
              aria-label={[
                p.name,
                role(p.role ?? '')?.name,
                p.alive ? 'alive' : 'dead',
                ...(p.statuses ?? []).map((s) => s.label),
              ]
                .filter(Boolean)
                .join(', ')}
              onClick={() => {
                const edit = seatControl(game, p.id);
                if (edit) open(edit);
              }}
            >
              <span className="teller-town-picture">
                <PlayerAvatar
                  avatar={p.avatar}
                  backdrop={p.backdrop}
                  id={p.id}
                  dead={!p.alive}
                />
                {p.role && (
                  <span className="teller-town-role">
                    <RoleIcon role={p.role} />
                  </span>
                )}
              </span>
              <strong>{p.name}</strong>
              {(p.statuses ?? []).map((s) => (
                <small key={s.label} data-curse={s.curse ? '' : undefined}>
                  {s.label}
                </small>
              ))}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
