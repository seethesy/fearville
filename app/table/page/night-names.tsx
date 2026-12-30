'use client';
import { X } from 'lucide-react';
import { BubblePicker } from '@/components/bubble-picker';
import type { Option } from '@/lib/game/types';
import { type TableContext } from './display.tsx';
import { playerOptions } from './night-form.ts';
import { PickTiles } from './night-picks.tsx';

/** Any number of players or roles, or outright nobody. */
export function Names({
  label,
  options,
  nothing,
  chosen,
  game,
  onChange,
}: {
  label: string;
  options: Option[];
  nothing: string;
  chosen: string[] | null;
  game: TableContext['game'];
  onChange: (values: string[] | null) => void;
}) {
  const none = (
    <button
      type="button"
      aria-pressed={chosen?.length === 0}
      onClick={() => onChange(chosen?.length === 0 ? null : [])}
    >
      {nothing}
    </button>
  );
  const change = (values: string[]) => onChange(values.length ? values : null);
  const seats = playerOptions(
    { key: '', label, type: 'select', options },
    game,
  );
  if (seats)
    return (
      <>
        <PickTiles
          label={label}
          most={Infinity}
          options={seats}
          chosen={chosen ?? []}
          override={false}
          players={game.players}
          onChange={change}
        />
        <div className="night-options">{none}</div>
      </>
    );
  const picked = chosen ?? [];
  return (
    <>
      <BubblePicker
        label={label}
        options={options.filter((o) => !picked.includes(o.value))}
        value=""
        placeholder={picked.length ? 'Add another…' : 'Choose…'}
        onChange={(value) => value && change([...picked, value])}
        players={game.players}
        script={game.script}
        storyteller
      />
      <div className="night-options">
        {picked.map((value) => {
          const text = options.find((o) => o.value === value)?.label ?? value;
          return (
            <button
              type="button"
              key={value}
              aria-pressed="true"
              aria-label={`Remove ${text}`}
              onClick={() => change(picked.filter((x) => x !== value))}
            >
              {text}
              <X aria-hidden="true" />
            </button>
          );
        })}
        {none}
      </div>
    </>
  );
}
