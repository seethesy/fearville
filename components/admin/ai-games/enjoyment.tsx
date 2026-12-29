'use client';
import { PART_IDS, PARTS } from '@/lib/ai-games/enjoyment';
import { one } from '@/lib/ai-games/figures';
import type { Averages, GameRow, SeatRow } from '@/lib/ai-games/library';
import { Stat } from './controls';

/** Nobody played, so nobody can be asked: it is called so everywhere. */
export const ENJOYMENT = 'Enjoyment (estimate)';
export const OLD_WAY = 'Scored the old way';

/** The seven parts of a score, or of many on average. */
export const PartStats = ({ of }: { of: Averages }) => (
  <dl className="ai-stats ai-parts">
    {PART_IDS.map((p) => (
      <Stat key={p} name={PARTS[p].name} value={one(of[p])} />
    ))}
  </dl>
);

/** Every player's score with its parts, and the table's under them. */
export function PlayerEnjoyment({
  row,
  seats,
}: {
  row: GameRow;
  seats: readonly SeatRow[];
}) {
  const cells = (of: Averages) => (
    <>
      <td>{one(of.enjoyment)}</td>
      {PART_IDS.map((p) => (
        <td key={p}>{one(of[p])}</td>
      ))}
    </>
  );
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls
    <div className="statistics-table-wrap" tabIndex={0}>
      <table className="statistics-table">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">{ENJOYMENT}</th>
            {PART_IDS.map((p) => (
              <th key={p} scope="col">
                {PARTS[p].name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {seats.map((s) => (
            <tr key={s.seat}>
              <th scope="row">{s.name}</th>
              {cells(s)}
            </tr>
          ))}
          <tr>
            <th scope="row">The table</th>
            {cells(row)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
