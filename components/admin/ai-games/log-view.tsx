'use client';
import { memo, useMemo, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import {
  answersTable,
  clock,
  entriesOf,
  KINDS,
  passedOver,
  standing,
  type Entry,
  type LogSeat,
} from '@/lib/ai-games/entries';
import type { MatchEvent, TellerOption, Weighed } from '@/lib/ai-games/events';
import { plural } from '@/lib/ai-games/figures';
import { filtered, FILTERS, type Filter } from '@/lib/ai-games/watch';
import { Seg } from './controls';

/** How many scored answers stand in view. The table holds them all. */
const TOP = 4;

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="statistics-table-wrap">
      <table className="ai-table">
        <thead>
          <tr>
            {head.map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([first, ...cells], i) => (
            <tr key={i}>
              <th scope="row">{first}</th>
              {cells.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
/** How a CPU's choice scored, and behind it what it passed over. */
function Standing({ choice }: { choice: Weighed }) {
  const others = passedOver(choice);
  if (!others) return <p className="ai-why">{standing(choice)}</p>;
  return (
    <details>
      <summary>{standing(choice)}</summary>
      <p className="ai-why">{others}</p>
    </details>
  );
}
/** The answers the AI Storyteller had. The one it gave is lit. */
function Answers({
  options,
  scored,
}: {
  options: readonly TellerOption[];
  scored: boolean;
}) {
  const best = options.toSorted(
    (a, b) =>
      Number(!!b.chosen) - Number(!!a.chosen) ||
      (b.score ?? 0) - (a.score ?? 0),
  );
  return (
    <>
      <ul className="ai-answers">
        {(scored ? best.slice(0, TOP) : best.filter((o) => o.chosen)).map(
          (o) => (
            <li key={o.label} data-chosen={!!o.chosen}>
              <i
                style={{
                  width: `${Math.min(1, Math.max(0, o.score ?? 0)) * 100}%`,
                }}
              />
              <span>{o.label}</span>
              {o.score !== undefined && <b>{o.score.toFixed(2)}</b>}
            </li>
          ),
        )}
      </ul>
      {options.length > 1 && (
        <details>
          <summary>
            {scored
              ? `All ${options.length} answers and their scores`
              : `The ${options.length} answers it was drawn from`}
          </summary>
          <Table {...answersTable(options, scored)} />
        </details>
      )}
    </>
  );
}
const Line = memo(
  function Line({ e }: { e: Entry }) {
    if (e.heading)
      return (
        <li className="ai-phase">
          <h4>{e.did}</h4>
          {e.said && <span>{e.said}</span>}
        </li>
      );
    const why = e.choice?.why ?? e.why;
    return (
      <li data-kind={e.kind ?? undefined} data-failed={e.failed}>
        <time>{clock(e.at)}</time>
        <div>
          <p>
            <strong>{e.who}</strong> {e.did} {e.said}
          </p>
          {why && <p className="ai-why">{why}</p>}
          {e.choice && <Standing choice={e.choice} />}
          {e.options && <Answers options={e.options} scored={!!e.scored} />}
          {e.table && (
            <details>
              <summary>
                {e.kind === 'vote'
                  ? `${plural(e.table.rows.length, 'vote')} and the reasons`
                  : 'Who each player suspects'}
              </summary>
              <Table {...e.table} />
            </details>
          )}
        </div>
        {e.kind && (
          <span className="ai-kind">
            {e.failed && <TriangleAlert />}
            {KINDS[e.kind]}
          </span>
        )}
      </li>
    );
  },
  // An event never changes. An entry does while the ones it takes in come.
  (a, b) =>
    a.e.n === b.e.n &&
    a.e.did === b.e.did &&
    a.e.with?.length === b.e.with?.length,
);

/** The log of a game, whole or as it grows. */
export function LogView({
  game,
  seats,
  events,
}: {
  game: number;
  seats: readonly LogSeat[];
  events: readonly MatchEvent[];
}) {
  const [show, setShow] = useState<Filter>('all');
  const entries = useMemo(
    () => filtered(entriesOf(seats, events), show),
    [seats, events, show],
  );
  return (
    <>
      <Seg label="Show" options={FILTERS} value={show} onChange={setShow} />
      {entries.length ? (
        <ol className="ai-log" key={game}>
          {entries.map((e) => (
            <Line key={e.n} e={e} />
          ))}
        </ol>
      ) : (
        <p className="muted">Nothing yet.</p>
      )}
    </>
  );
}
