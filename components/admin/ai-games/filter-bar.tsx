'use client';
import { useId } from 'react';
import {
  isNarrowed,
  nameOf,
  ROLES,
  SIZES,
  STYLE_NAMES,
  type Filters,
} from '@/lib/ai-games/filters';
import { plural } from '@/lib/ai-games/figures';
import type { BotsOf } from '@/lib/ai-games/library';
import { ARCHETYPES, SKILLS } from '@/lib/game/cpu/types';

/** A dropdown under its name. '' stands for all of them. */
function Choose({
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
const ANY = ['', 'All'] as const;
/** The day a moment is on, as a date field writes it. */
function dayOf(at: number): string {
  const d = new Date(at);
  return [
    String(d.getFullYear()).padStart(4, '0'),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}
/** Midnight at the start of a day here, `later` days on. */
function start(day: string, later = 0): number | undefined {
  const [year, month, date] = day.split('-').map(Number);
  const at = new Date(year, month - 1, date + later).getTime();
  return Number.isFinite(at) && at >= 0 ? at : undefined;
}

/** What the whole page is narrowed to, and how many games that leaves. */
export function FilterBar({
  filters,
  versions,
  games,
  extra,
  onChange,
  onClear,
}: {
  filters: Filters;
  /** The versions of the bots there are games of, newest first. */
  versions: readonly BotsOf[];
  /** Null while they are counted. */
  games: number | null;
  /** Whether something else is narrowed that Clear filters clears. */
  extra: boolean;
  onChange: (filters: Filters) => void;
  onClear: () => void;
}) {
  const newest = versions[0]?.bots ?? null;
  const bots = filters.bots ?? newest;
  const set = (next: Filters) =>
    // The bots are named from then on, so that the address goes on meaning the
    // same games when newer bots have played.
    onChange({ ...filters, ...(bots !== null && { bots }), ...next });
  const pick =
    <K extends keyof Filters>(key: K) =>
    (value: string) =>
      set({ [key]: value || undefined } as Filters);
  const known = versions.some((v) => v.bots === bots) || bots === 'all';
  const notes = [
    filters.set ? 'Only the games of one set.' : '',
    filters.role ? 'A role leaves the games where somebody had it.' : '',
    filters.archetype || filters.skill
      ? 'An archetype or a skill leaves the games where at least one player had it.'
      : '',
    bots === 'all' && versions.length > 1
      ? 'Different versions of the bots are averaged together.'
      : '',
  ].filter(Boolean);
  return (
    <section className="panel" aria-label="Filters">
      <div className="ai-filters">
        <Choose
          label="Version"
          options={[ANY, ...Object.entries(nameOf.script)]}
          value={filters.script ?? ''}
          onChange={pick('script')}
        />
        <Choose
          label="Players"
          options={[ANY, ...SIZES.map((n) => [String(n), String(n)] as const)]}
          value={String(filters.players ?? '')}
          onChange={(n) => set({ players: n ? Number(n) : undefined })}
        />
        <Choose
          label="Winner"
          options={[ANY, ...Object.entries(nameOf.winner)]}
          value={filters.winner ?? ''}
          onChange={pick('winner')}
        />
        <Choose
          label="Storyteller style"
          options={[ANY, ...Object.entries(STYLE_NAMES)]}
          value={filters.style ?? ''}
          onChange={pick('style')}
        />
        <Choose
          label="Role in play"
          options={[ANY, ...ROLES.map((r) => [r.id, r.name] as const)]}
          value={filters.role ?? ''}
          onChange={pick('role')}
        />
        <Choose
          label="Archetype"
          options={[ANY, ...ARCHETYPES.map((a) => [a, a] as const)]}
          value={filters.archetype ?? ''}
          onChange={pick('archetype')}
        />
        <Choose
          label="Skill"
          options={[ANY, ...SKILLS.map((s) => [s, s] as const)]}
          value={filters.skill ?? ''}
          onChange={pick('skill')}
        />
        <Choose
          label="Bots"
          options={[
            ...(known || bots === null
              ? []
              : [[String(bots), `Version ${bots}`] as const]),
            ...versions.map(
              (v) => [String(v.bots), `Version ${v.bots}`] as const,
            ),
            ['all', 'All versions'],
          ]}
          value={String(bots ?? 'all')}
          onChange={(v) => set({ bots: v === 'all' ? v : Number(v) })}
        />
        <label className="ai-field">
          Finished from
          <input
            type="date"
            value={filters.from === undefined ? '' : dayOf(filters.from)}
            onChange={(e) => set({ from: start(e.target.value) })}
          />
        </label>
        <label className="ai-field">
          Finished until
          <input
            type="date"
            value={filters.until === undefined ? '' : dayOf(filters.until - 1)}
            onChange={(e) => set({ until: start(e.target.value, 1) })}
          />
        </label>
      </div>
      <div className="ai-matched">
        <output>
          {games === null
            ? 'Loading…'
            : `${plural(games, 'game')} ${games === 1 ? 'matches' : 'match'}`}
        </output>
        {(extra || isNarrowed(filters, newest)) && (
          <button type="button" className="secondary" onClick={onClear}>
            Clear filters
          </button>
        )}
      </div>
      {notes.length > 0 && <p className="hint">{notes.join(' ')}</p>}
    </section>
  );
}
