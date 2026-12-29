import { PlayerAvatar } from '@/components/player-avatar';
import type { LogSeat } from '@/lib/ai-games/entries';
import { CurseTag, RoleTag } from './controls';

/** Who sits where, with what they were dealt and how they play. */
export function Seats({
  seats,
}: {
  seats: readonly (LogSeat & { alive: boolean; end?: string })[];
}) {
  const target = (id: string) => seats.find((s) => s.id === id)?.name;
  return (
    <ul className="ai-seats">
      {seats.map((s) => (
        <li key={s.id} data-dead={!s.alive}>
          <PlayerAvatar
            avatar={s.avatar}
            backdrop={undefined}
            id={s.name}
            dead={!s.alive}
          />
          <div>
            <strong>{s.name}</strong>
            {!s.alive && <span className="ai-dead">{s.end ?? 'Dead'}</span>}
            <span className="ai-tags">
              <RoleTag id={s.role} />
              {s.curse && <CurseTag id={s.curse} />}
            </span>
            <small>
              {s.charge && `Target: ${target(s.charge)} · `}
              {s.archetype} · {s.skill} · {s.randomness}% random
            </small>
          </div>
        </li>
      ))}
    </ul>
  );
}
