'use client';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { PART_IDS, PARTS } from '@/lib/ai-games/enjoyment';
import { one, plural } from '@/lib/ai-games/figures';
import type { Figures, Line, Split } from '@/lib/ai-games/library';
import {
  MOST_FEWEST,
  PLAIN,
  rowsOf,
  sortedBy,
  SPLITS,
  type Column,
  type Rates,
} from '@/lib/ai-games/rates';
import { Count, CurseTag, RoleTag, Seg, WinRate } from './controls';
import { ENJOYMENT } from './enjoyment';

const TAGS: Partial<Record<Split, React.ComponentType<{ id: string }>>> = {
  roles: RoleTag,
  curses: CurseTag,
};

function Head({
  column,
  name,
  rates,
  onChange,
}: {
  column: Column;
  name: string;
  rates: Rates;
  onChange: (rates: Rates) => void;
}) {
  const here = rates.sort === column;
  const Arrow = rates.up ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={here ? (rates.up ? 'ascending' : 'descending') : undefined}
    >
      <button
        type="button"
        className="ai-sort"
        onClick={() => onChange(sortedBy(rates, column))}
      >
        {name}
        {here && <Arrow aria-hidden="true" />}
      </button>
    </th>
  );
}

function Row({ line, rates }: { line: Line; rates: Rates }) {
  const { text, of } = SPLITS.find((s) => s.id === rates.by)!;
  const Tag = TAGS[rates.by];
  return (
    <tr>
      <th scope="row">{Tag ? <Tag id={line.key} /> : text(line.key)}</th>
      <td>{line.games}</td>
      {of === 'players' && <td>{line.seats}</td>}
      <td>
        <WinRate wins={line.wins} of={line.seats} games={line.games} />
      </td>
      <td>
        {one(line.enjoyment)}
        {line.scored > 0 && line.scored < line.games && (
          <>
            {' '}
            <span className="ai-few">({plural(line.scored, 'game')})</span>
          </>
        )}
      </td>
      {PART_IDS.map((p) => (
        <td key={p}>{one(line[p])}</td>
      ))}
    </tr>
  );
}

/** Win rates and enjoyment by role, by style and so on. */
export function WinRates({
  figures,
  rates,
  onChange,
}: {
  figures: Figures;
  rates: Rates;
  onChange: (rates: Rates) => void;
}) {
  const split = SPLITS.find((s) => s.id === rates.by)!;
  const rows = rowsOf(figures[rates.by], rates);
  const columns: [Column, string][] = [
    ['name', split.name],
    ['games', 'Games'],
    ...(split.of === 'players'
      ? [['seats', 'Players'] as [Column, string]]
      : []),
    ['wins', split.of === 'game' ? 'Good wins' : 'Wins'],
    ['enjoyment', ENJOYMENT],
    ...PART_IDS.map((p): [Column, string] => [p, PARTS[p].name]),
  ];
  return (
    <section className="panel">
      <h3>Win rates</h3>
      <div className="ai-row">
        <Seg
          label="By"
          options={SPLITS}
          value={rates.by}
          onChange={(by) => onChange({ ...rates, by })}
        />
        <label className="ai-field">
          Search
          <input
            type="search"
            maxLength={40}
            value={rates.find}
            onChange={(e) => onChange({ ...rates, find: e.target.value })}
          />
        </label>
        <Count
          label="Fewest games"
          least={1}
          most={MOST_FEWEST}
          value={rates.fewest}
          onChange={(fewest) => onChange({ ...rates, fewest })}
        />
      </div>
      {rows.length ? (
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls
        <div className="statistics-table-wrap" tabIndex={0}>
          <table className="statistics-table">
            <thead>
              <tr>
                {columns.map(([column, name]) => (
                  <Head
                    key={column}
                    column={column}
                    name={name}
                    rates={rates}
                    onChange={onChange}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <Row key={l.key} line={l} rates={rates} />
              ))}
            </tbody>
          </table>
        </div>
      ) : figures[rates.by].length ? (
        <div className="ai-nothing">
          <p className="muted">No row matches.</p>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              onChange({ ...rates, find: PLAIN.find, fewest: PLAIN.fewest })
            }
          >
            Show all rows
          </button>
        </div>
      ) : (
        <p className="muted">No game with a winner yet.</p>
      )}
    </section>
  );
}
