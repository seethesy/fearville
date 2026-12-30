'use client';
import { PlayerAvatar } from '@/components/player-avatar';
import { seatRoles } from '@/lib/ai-games/draft';
import { roleName } from '@/lib/ai-games/entries';
import { KINDS, type CpuChoice, type MixKey } from '@/lib/ai-games/mix';
import type { SeatChoice } from '@/lib/ai-games/settings';
import { Pick, Range, type Choice } from './controls';
import { What } from './key';
import type { Part } from './setup';

// A choice left to the draw is '' in the settings, which no select shows.
const RANDOM = 'random';
const orRandom = (
  options: readonly (Choice<string> & { taken?: boolean })[],
) => [{ id: RANDOM, name: 'Random' }, ...options];
const WAYS = [
  { key: 'archetype', name: 'Archetype' },
  { key: 'skill', name: 'Skill' },
] as const;
const kindsOf = (key: MixKey) =>
  orRandom(KINDS[key].map((id) => ({ id, name: id })));
const chosen = (key: MixKey, id: string) =>
  ({ [key]: id === RANDOM ? '' : id }) as Partial<CpuChoice>;

/** How each CPU plays, with a row on top that sets them all. */
export function CpuRows({ draft, change }: Part) {
  const seats = draft.seats.slice(0, draft.players);
  const open = seatRoles(draft);
  const shared = (key: MixKey) =>
    seats.every((s) => s.cpu[key] === seats[0].cpu[key])
      ? seats[0].cpu[key] || RANDOM
      : '';
  const average =
    seats.reduce((sum, s) => sum + s.cpu.randomness, 0) / seats.length;
  const everyone = (cpu: Partial<CpuChoice>) =>
    change({
      seats: draft.seats.map((s) => ({ ...s, cpu: { ...s.cpu, ...cpu } })),
    });
  const one = (i: number, part: Partial<SeatChoice>) =>
    change({
      seats: draft.seats.map((s, j) => (i === j ? { ...s, ...part } : s)),
    });
  return (
    <table className="ai-cpus" aria-label="CPU players">
      <thead>
        <tr>
          <th scope="col">Player</th>
          <th scope="col">Role</th>
          {WAYS.map(({ key, name }) => (
            <th scope="col" key={key}>
              {name}
              <What topic={key} />
            </th>
          ))}
          <th scope="col">
            Randomness
            <What topic="randomness" />
          </th>
        </tr>
      </thead>
      <tbody>
        <tr className="ai-all">
          <th scope="row" colSpan={2}>
            Everyone
          </th>
          {WAYS.map(({ key, name }) => (
            <td key={key}>
              <Pick
                label={`${name}, everyone`}
                value={shared(key)}
                empty="Mixed"
                options={kindsOf(key)}
                onChange={(id) => everyone(chosen(key, id))}
              />
            </td>
          ))}
          <td>
            <Range
              label="Randomness, everyone"
              value={Math.round(average / 5) * 5}
              onChange={(randomness) => everyone({ randomness })}
            />
          </td>
        </tr>
        {seats.map((s, i) => (
          <tr key={s.name}>
            <th scope="row">
              <span className="ai-who">
                <PlayerAvatar
                  avatar={s.avatar}
                  backdrop={undefined}
                  id={s.name}
                />
                {s.name}
              </span>
            </th>
            <td>
              <Pick
                label={`Role, ${s.name}`}
                value={s.role || RANDOM}
                options={orRandom(
                  open.map((id) => ({
                    id,
                    name: roleName(id),
                    taken: seats.some((x) => x !== s && x.role === id),
                  })),
                )}
                onChange={(id) => one(i, { role: id === RANDOM ? '' : id })}
              />
            </td>
            {WAYS.map(({ key, name }) => (
              <td key={key}>
                <Pick
                  label={`${name}, ${s.name}`}
                  value={s.cpu[key] || RANDOM}
                  options={kindsOf(key)}
                  onChange={(id) =>
                    one(i, { cpu: { ...s.cpu, ...chosen(key, id) } })
                  }
                />
              </td>
            ))}
            <td>
              <Range
                label={`Randomness, ${s.name}`}
                value={s.cpu.randomness}
                onChange={(randomness) =>
                  one(i, { cpu: { ...s.cpu, randomness } })
                }
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
