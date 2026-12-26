'use client';
// The Night Rite's settings: one line that says how it is played, and the
// sheet with all of them. Each change is handed on at once.
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Sheet } from '@/components/ui/sheet';
import { PATTERNS, type Pattern, type RiteConfig } from '@/lib/rite/types';

/** "From night 2, half the vigils, 90 seconds". */
export function settingsLine(config: RiteConfig) {
  const share = Math.round(config.threshold * 100);
  return [
    `From night ${config.opensNight}`,
    share === 100
      ? 'every vigil'
      : share === 50
        ? 'half the vigils'
        : `${share}% of the vigils`,
    ...(config.timed ? [`${config.windowSeconds} seconds`] : []),
  ].join(', ');
}

/** A whole number: a change counts once it is within its range. */
function NumberField({
  title,
  value,
  min,
  max,
  onChange,
}: {
  title: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="field">
      {title}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text ?? value}
        onChange={(e) => {
          setText(e.target.value);
          const next = Number(e.target.value);
          if (
            e.target.value &&
            Number.isInteger(next) &&
            next >= min &&
            next <= max &&
            next !== value
          )
            onChange(next);
        }}
        onBlur={() => setText(null)}
      />
    </label>
  );
}

export function RiteSettings({
  config,
  games,
  disabled,
  onChange,
}: {
  config: RiteConfig;
  /** The puzzles that are on in the app. */
  games: Pattern[];
  disabled: boolean;
  onChange: (config: RiteConfig) => void;
}) {
  const [open, setOpen] = useState(false);
  const update = (change: Partial<RiteConfig>) =>
    onChange({ ...config, ...change });
  const check = (title: string, checked: boolean, change: () => void) => (
    <label className="rite-check">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={change}
      />
      {title}
    </label>
  );
  const number = (
    title: string,
    key:
      | 'opensNight'
      | 'ritualFirstNight'
      | 'forgedPerEvil'
      | 'lockSeconds'
      | 'windowSeconds',
    min: number,
    max: number,
  ) => (
    <NumberField
      title={title}
      value={config[key]}
      min={min}
      max={max}
      onChange={(value) => update({ [key]: value })}
    />
  );
  return (
    <>
      <button
        type="button"
        className="rite-chosen"
        aria-label={`Night Rite settings: ${settingsLine(config)}`}
        onClick={() => setOpen(true)}
      >
        <span>{settingsLine(config)}</span>
        <Pencil aria-hidden="true" />
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="Night Rite settings">
        <div className="rite-sheet">
          <fieldset>
            <legend>Puzzle patterns</legend>
            {games.map((kind) => {
              const chosen = config.patterns.includes(kind);
              return (
                <div key={kind}>
                  {check(PATTERNS[kind], chosen, () => {
                    const patterns = chosen
                      ? config.patterns.filter((p) => p !== kind)
                      : [...config.patterns, kind];
                    // The Rite needs a puzzle: the last one stays.
                    if (patterns.length) update({ patterns });
                  })}
                </div>
              );
            })}
          </fieldset>
          <div className="rite-settings">
            {number('Opening night', 'opensNight', 2, 20)}
            <NumberField
              title="Vigils needed (%)"
              value={Math.round(config.threshold * 100)}
              min={1}
              max={100}
              onChange={(value) => update({ threshold: value / 100 })}
            />
            {/* Only the Divination reads this one. */}
            {games.includes('ritual') &&
              number('Divination first attempt', 'ritualFirstNight', 2, 20)}
            {number('Forged clues per Evil player', 'forgedPerEvil', 0, 4)}
          </div>
          {check('Use timed windows and 5-second turns', !!config.timed, () =>
            update({ timed: !config.timed }),
          )}
          {config.timed && (
            <div className="rite-settings">
              {number('Character task window (seconds)', 'lockSeconds', 0, 120)}
              {number('Puzzle window (seconds)', 'windowSeconds', 60, 300)}
            </div>
          )}
          {check(
            'Privately notify completed vigils',
            config.notifyCompletion,
            () => update({ notifyCompletion: !config.notifyCompletion }),
          )}
          <p className="hint">
            Completion refreshes spent abilities for all alignments. Starting
            information returns the next night. There is no night-8 hard cap.
          </p>
        </div>
      </Sheet>
    </>
  );
}
