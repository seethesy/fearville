'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { listed } from '@/lib/game/listed';
import {
  visitPair,
  visitRows,
  type NightAnswer,
} from '@/lib/game/night-answers';
import { type TableContext } from './display.tsx';
import { Names } from './night-names.tsx';

/**
 * Who a player is told visited whom, one line for each visitor. A line opens
 * to change whom they visited; so does each name among those who stayed in.
 */
export function VisitLines({
  spec,
  chosen,
  game,
  onChange,
}: {
  spec: NightAnswer;
  /** The visits told, as `visitPair`s. */
  chosen: string[];
  game: TableContext['game'];
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = useState('');
  const rows = visitRows(spec, chosen);
  const went = (id: string) => rows.find((row) => row.from.value === id);
  const home = game.players.filter((p) => p.alive && !went(p.id));
  const press = (id: string) => setOpen(open === id ? '' : id);
  const line = (id: string, name: string) =>
    open === id && (
      <Names
        label={`Whom ${name} visited`}
        options={spec.options.filter(
          (o) => o.value !== id && game.players.some((p) => p.id === o.value),
        )}
        nothing={spec.nothingLabel}
        chosen={went(id)?.to.map((o) => o.value) ?? []}
        game={game}
        onChange={(to) =>
          onChange([
            ...chosen.filter((pair) => !pair.startsWith(visitPair(id, ''))),
            ...(to ?? []).map((q) => visitPair(id, q)),
          ])
        }
      />
    );
  return (
    <div className="night-visits">
      <ul aria-label={spec.label}>
        {rows.map(({ from, to }) => (
          <li key={from.value}>
            <button
              type="button"
              className="night-visit"
              aria-expanded={open === from.value}
              onClick={() => press(from.value)}
            >
              <span>
                <strong>{from.label}</strong> visited{' '}
                {listed(to.map((o) => o.label))}
              </span>
              <ChevronDown aria-hidden="true" />
            </button>
            {line(from.value, from.label)}
          </li>
        ))}
      </ul>
      {home.length > 0 && (
        <>
          <h5>Visited nobody</h5>
          <div className="night-options">
            {home.map((p) => (
              <button
                type="button"
                key={p.id}
                aria-expanded={open === p.id}
                onClick={() => press(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
          {home.map((p) => (
            <div key={p.id}>{line(p.id, p.name)}</div>
          ))}
        </>
      )}
    </div>
  );
}
