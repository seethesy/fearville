'use client';
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import { CurseName } from '@/components/curse-mark';
import { CurseIcon, RoleIcon } from '@/components/role-icon';
import { curseName, roleName } from '@/lib/ai-games/entries';
import { curseDef } from '@/lib/game/types';
import { isFew, percent, plural } from '@/lib/ai-games/figures';
import { speedName, SPEEDS } from '@/lib/ai-games/settings';

export type Choice<T> = { id: T; name: string };
export const VERSIONS = [
  { id: 'horrors', name: 'Standard' },
  { id: 'horrorsPlus', name: 'Plus' },
] as const;
export const SPEED_CHOICES = SPEEDS.map((id) => ({
  id,
  name: speedName(id),
}));

/** One of a few choices, all of them in view. */
export function Seg<T extends string | number>({
  label,
  options,
  value,
  disabled,
  help,
  onChange,
}: {
  label: string;
  options: readonly Choice<T>[];
  value: T;
  disabled?: boolean;
  /** Stands beside the label. */
  help?: ReactNode;
  onChange: (id: T) => void;
}) {
  const name = useId();
  return (
    <fieldset
      className={`ai-seg${help ? ' is-helped' : ''}`}
      disabled={disabled}
    >
      <legend>{label}</legend>
      {help}
      <div>
        {options.map((o) => (
          <label key={o.id}>
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={o.id === value}
              onChange={() => onChange(o.id)}
            />
            <span>{o.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A whole number, typed or stepped. */
export function Count({
  label,
  value,
  least,
  most,
  onChange,
}: {
  label: string;
  value: number;
  least: number;
  most: number;
  onChange: (n: number) => void;
}) {
  const id = useId();
  // What is being typed. It counts once it is a number the game allows.
  const [typed, setTyped] = useState<string | null>(null);
  const fits = (n: number) => Number.isInteger(n) && n >= least && n <= most;
  const step = (n: number) => {
    setTyped(null);
    onChange(n);
  };
  return (
    <div className="ai-count">
      <label htmlFor={id}>{label}</label>
      <div>
        <button
          type="button"
          className="secondary"
          aria-label={`Fewer: ${label}`}
          disabled={value <= least}
          onClick={() => step(value - 1)}
        >
          <Minus />
        </button>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={typed ?? value}
          onChange={(e) => {
            const text = e.target.value.replace(/\D/g, '').slice(0, 3);
            setTyped(text);
            if (text && fits(Number(text))) onChange(Number(text));
          }}
          onBlur={() => setTyped(null)}
        />
        <button
          type="button"
          className="secondary"
          aria-label={`More: ${label}`}
          disabled={value >= most}
          onClick={() => step(value + 1)}
        >
          <Plus />
        </button>
      </div>
    </div>
  );
}

/** A dropdown. `empty` names what a value outside the options stands for. */
export function Pick<T extends string>({
  label,
  options,
  value,
  empty,
  onChange,
}: {
  label: string;
  options: readonly (Choice<T> & { taken?: boolean })[];
  value: T | '';
  empty?: string;
  onChange: (id: T) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {empty !== undefined && !options.some((o) => o.id === value) && (
        <option value={value} disabled>
          {empty}
        </option>
      )}
      {options.map((o) => (
        <option key={o.id} value={o.id} disabled={o.taken}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

/** A dropdown under its name. */
export function Choose({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [value: string, name: string])[];
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="ai-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A slider in percent. `counts` is what it comes to, where that differs. */
export function Range({
  label,
  value,
  counts = value,
  onChange,
}: {
  label: string;
  value: number;
  counts?: number;
  onChange: (n: number) => void;
}) {
  return (
    <span className="ai-range">
      <input
        type="range"
        aria-label={label}
        aria-valuetext={`${counts}%`}
        min={0}
        max={100}
        step={5}
        value={value}
        style={{ '--fill': `${value}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span aria-hidden="true">{counts}%</span>
    </span>
  );
}

/** A figure under its name, with the number of games it is from. */
export const Stat = ({
  name,
  value,
  games,
}: {
  name: string;
  value: ReactNode;
  games?: number;
}) => (
  <div>
    <dt>{name}</dt>
    <dd>
      {value}
      {games !== undefined && (
        <>
          {' '}
          <small>of {plural(games, 'game')}</small>
        </>
      )}
    </dd>
  </div>
);

/** A win rate, with the number of games it is from when they are few. */
export const WinRate = ({
  wins,
  of,
  games,
}: {
  wins: number;
  of: number;
  games: number;
}) => (
  <>
    {percent(wins, of)}
    {isFew(games) && (
      <>
        {' '}
        <span className="ai-few">({plural(games, 'game')})</span>
      </>
    )}
  </>
);

export const RoleTag = ({ id }: { id: string }) => (
  <span className="ai-tag">
    <RoleIcon role={id} tone="team" />
    {roleName(id)}
  </span>
);
export const CurseTag = ({ id }: { id: string }) => {
  const curse = curseDef(id);
  return (
    <span className="ai-tag">
      <CurseIcon curse={id} tone="team" />
      {curse ? <CurseName curse={curse} /> : curseName(id)}
    </span>
  );
};

/** The heading of a page. It takes the focus when the page opens. */
export const PageTitle = ({ children }: { children: ReactNode }) => (
  <h2 tabIndex={-1}>{children}</h2>
);
