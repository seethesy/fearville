'use client';
import { useEffect, useState } from 'react';
import { PATTERNS, type Pattern } from '@/lib/rite/types';
import {
  DEFAULT_GENERATION,
  NIGHT_LEVELS,
  TUNING_FIELDS,
  checkLevelsRise,
  generationSettings,
  type GenerationSettings,
} from '@/lib/rite/generation-settings';
import { settingsLevel, tunedLevels, type Level } from '@/lib/rite/levels';
import { NIGHT_LAB_SIZE, STORED_LAB_SIZES } from '@/lib/rite/lab';
import type { StandalonePuzzle } from '@/lib/rite/puzzle';
import { answers } from '@/lib/puzzles/run';
import { PuzzlePlayer } from '@/components/puzzles/player';
type TuningResponse = {
  error?: string;
  settings: GenerationSettings;
  revision: number;
  puzzle?: StandalonePuzzle;
};

// "3 liquids of 3 units up to 8, …", smallest laboratory first.
const LAB_LIMITS = [...STORED_LAB_SIZES]
  .sort((a, b) => a.maxMoves - b.maxMoves)
  .map(
    ({ colors, units, maxMoves }) =>
      `${colors} liquids of ${units} units up to ${maxMoves}`,
  )
  .join(', ');

export function PuzzleTuning() {
  const [settings, setSettings] = useState<GenerationSettings>(),
    [revision, setRevision] = useState(0),
    [chosen, setLevel] = useState<Level>(4),
    [pattern, setPattern] = useState<Pattern>('board'),
    [seed, setSeed] = useState('workshop-1'),
    [preview, setPreview] = useState<StandalonePuzzle>(),
    [previewKey, setPreviewKey] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  // The reasoning puzzles have settings at levels 2, 4 and 6 alone.
  const level = settingsLevel(pattern, chosen);
  async function load() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/puzzles', { cache: 'no-store' });
      const data = (await response.json()) as TuningResponse;
      if (!response.ok)
        throw Error(data.error || 'Could not load puzzle settings.');
      setSettings(data.settings);
      setRevision(data.revision);
      setPreview(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load settings.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, []);
  async function submit(action: 'save' | 'preview') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const validated = generationSettings(settings);
      if (action === 'save') checkLevelsRise(validated);
      const response = await fetch('/api/admin/puzzles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          settings: validated,
          revision,
          pattern,
          level,
          seed,
        }),
      });
      const data = (await response.json()) as TuningResponse;
      if (!response.ok)
        throw Error(data.error || 'Could not update puzzle settings.');
      if (action === 'preview') {
        setPreview(data.puzzle);
        setPreviewKey((key) => key + 1);
      } else {
        setSettings(data.settings);
        setRevision(data.revision);
        setNotice(
          `Published revision ${data.revision}. New practice puzzles and newly configured Night Rites use these settings.`,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update settings.');
    } finally {
      setBusy(false);
    }
  }
  if (!settings)
    return (
      <section className="panel">
        <h2>Puzzle workshop</h2>
        <output>{error || 'Loading tuning settings…'}</output>
        {error && (
          <button onClick={() => void load()} disabled={busy}>
            Retry
          </button>
        )}
      </section>
    );
  function updateField(key: string, value: number) {
    setSettings((current) => {
      if (!current) return current;
      const next = structuredClone(current);
      (next.levels[level][pattern] as Record<string, number>)[key] = value;
      return next;
    });
    setPreview(undefined);
    setNotice('');
  }
  return (
    <section className="panel puzzle-workshop">
      <h2>Puzzle workshop</h2>
      <p>
        Revision {revision}. Preview unpublished settings, then publish a
        version for future puzzles. Existing puzzles keep their settings.
        Resetting defaults creates a new revision when published.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <output>{notice}</output>}
      <fieldset disabled={busy}>
        <legend>Generation settings</legend>
        <div className="admin-filters">
          <label className="field">
            Night Rite level
            <select
              value={settings.nightLevel}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  nightLevel: Number(e.target.value) as Level,
                })
              }
            >
              {NIGHT_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Edit level
            <select
              value={level}
              onChange={(e) => {
                setLevel(Number(e.target.value) as Level);
                setPreview(undefined);
              }}
            >
              {tunedLevels(pattern).map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Puzzle
            <select
              value={pattern}
              onChange={(e) => {
                setPattern(e.target.value as Pattern);
                setPreview(undefined);
              }}
            >
              {Object.entries(PATTERNS).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="admin-filters">
          {TUNING_FIELDS[pattern].map((field) => (
            <label className="field" key={field.key}>
              {field.label}
              <input
                type="number"
                min={field.min}
                max={field.max}
                step={1}
                value={
                  (settings.levels[level][pattern] as Record<string, number>)[
                    field.key
                  ]
                }
                onChange={(e) => updateField(field.key, e.target.valueAsNumber)}
              />
            </label>
          ))}
        </div>
        <p className="hint">
          Move ranges are exact optimal solution lengths and must rise from
          level to level. Laboratory sizes and their most pours: {LAB_LIMITS}.
          Night Rite tables always use 6 by 6 Escape boards and{' '}
          {NIGHT_LAB_SIZE.colors} liquids of {NIGHT_LAB_SIZE.units} units, with
          the move ranges of the Night Rite level. The Sphinx and the Ritual
          have settings at levels 2, 4 and 6; the levels between use the nearest
          one below, and level 1 uses level 2. Sphinx rounds are a selection
          target; every result has one solution. Ritual rules are shown to
          players in execution order.
        </p>
        <label className="field">
          Preview seed
          <input
            value={seed}
            maxLength={80}
            onChange={(e) => setSeed(e.target.value)}
          />
        </label>
        <div className="admin-actions">
          <button
            className="secondary"
            disabled={!seed.trim()}
            onClick={() => void submit('preview')}
          >
            {busy ? 'Working…' : 'Preview puzzle'}
          </button>
          <button className="primary" onClick={() => void submit('save')}>
            Publish settings
          </button>
          <button
            className="secondary"
            onClick={() => {
              setSettings(structuredClone(DEFAULT_GENERATION));
              setPreview(undefined);
              setNotice('Defaults loaded into the draft. Publish to apply.');
            }}
          >
            Load defaults
          </button>
          <button className="secondary" onClick={() => void load()}>
            Reload published settings
          </button>
        </div>
      </fieldset>
      {preview && (
        <div className="puzzle-arcade">
          <h3>
            Unpublished preview · {PATTERNS[preview.pattern]} · Level{' '}
            {preview.level}
          </h3>
          <PuzzlePlayer
            key={previewKey}
            pattern={preview.pattern}
            puzzle={preview}
            judge={(position) => answers(preview, position)}
          />
        </div>
      )}
    </section>
  );
}
