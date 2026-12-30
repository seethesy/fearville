'use client';
import {
  KINDS,
  leftWords,
  numbersFor,
  planOf,
  withShare,
  type Share,
} from '@/lib/ai-games/mix';
import { Choose } from './controls';
import type { Part } from './setup';

const GROUPS = [
  { key: 'archetype', name: 'Archetypes' },
  { key: 'skill', name: 'Skills' },
] as const;

/** How many of each archetype and skill the whole table is to have. */
export function TableMix({ draft, change }: Part) {
  const seats = draft.seats.slice(0, draft.players).map((s) => s.cpu);
  return (
    <section className="panel">
      <h3>Table mix</h3>
      <p className="hint">
        Exact numbers are filled first. The other seats are drawn from what is
        in the mix, or from everything when nothing is.
      </p>
      {GROUPS.map(({ key, name }) => (
        <fieldset key={key} className="ai-mix">
          <legend>{name}</legend>
          <div>
            {KINDS[key].map((kind) => {
              const share = (draft.mix[key] as Partial<Record<string, Share>>)[
                kind
              ];
              const numbers = numbersFor(key, kind, seats, draft.mix);
              // One that no longer fits is shown until it is changed.
              if (typeof share === 'number' && !numbers.includes(share))
                numbers.push(share);
              return (
                <Choose
                  key={kind}
                  label={kind}
                  value={String(share ?? '')}
                  options={[
                    ['', 'Off'],
                    ['in', 'In the mix'],
                    ...numbers.map((n) => [String(n), String(n)] as const),
                  ]}
                  onChange={(value) =>
                    change({
                      mix: withShare(
                        draft.mix,
                        key,
                        kind,
                        value === 'in' ? 'in' : Number(value) || undefined,
                      ),
                    })
                  }
                />
              );
            })}
          </div>
          <output
            className="hint"
            data-wrong={!!planOf(key, seats, draft.mix).issue}
          >
            {leftWords(key, seats, draft.mix)}
          </output>
        </fieldset>
      ))}
    </section>
  );
}
