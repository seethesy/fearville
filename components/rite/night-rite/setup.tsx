'use client';
import { useState } from 'react';
import { useRemoteSwitches } from '@/components/remote-switches';
import {
  offeredPatterns,
  publicEnabled,
  puzzleGamesOn,
} from '@/lib/flags/catalog';
import type { GameView } from '@/lib/game/view';
import {
  PATTERNS,
  vigilNames,
  vigilSlots,
  type Pattern,
  type Plan,
  type RiteConfig,
} from '@/lib/rite/types';
import { type Send } from './shell.tsx';
import { BubblePicker } from '@/components/bubble-picker';

/** The puzzles this Rite may use: one box for each game that is on. */
function PatternBoxes({
  games,
  patterns,
  onChange,
}: {
  games: Pattern[];
  patterns: Pattern[];
  onChange: (patterns: Pattern[]) => void;
}) {
  return (
    <fieldset>
      <legend>Puzzle patterns</legend>
      {games.map((kind) => (
        <label key={kind} className="rite-check">
          <input
            type="checkbox"
            checked={patterns.includes(kind)}
            onChange={(e) =>
              onChange(
                e.target.checked
                  ? [...patterns, kind]
                  : patterns.filter((p) => p !== kind),
              )
            }
          />
          {PATTERNS[kind]}
        </label>
      ))}
    </fieldset>
  );
}

export function RiteSetup({
  game,
  config,
  plans,
  issues = [],
  send,
  busy,
}: {
  game: GameView;
  config: RiteConfig;
  plans: Plan[];
  issues?: string[];
  send: Send;
  busy: boolean;
}) {
  const [stored, setDraft] = useState(config),
    [storedTeams, setTeams] = useState(plans);
  const update = (key: keyof RiteConfig, value: unknown) =>
    setDraft((d) => ({ ...d, [key]: value }));
  // Switched-off puzzles leave new-game setup (the server refuses them).
  const switches = useRemoteSwitches();
  const games = puzzleGamesOn(switches);
  const riteAvailable = publicEnabled(switches, 'rite') && games.length > 0;
  const kept = offeredPatterns(switches, stored.patterns);
  const draft: RiteConfig = {
    ...stored,
    patterns: games.length ? kept : stored.patterns,
    enabled: stored.enabled && riteAvailable && kept.length > 0,
  };
  // Settings that only the Divination reads leave with it.
  const divination = games.includes('ritual');
  // The Storyteller places every seat; unplaced seats start blank.
  const seated = game.players
    .filter((p) => !p.departed)
    .sort((a, b) => a.seat - b.seat);
  const teams =
    draft.enabled && seated.length >= 2
      ? vigilSlots(
          storedTeams.map((t) => ({
            ...t,
            members: t.members.filter((id) => seated.some((p) => p.id === id)),
          })),
          seated.length,
          draft.patterns,
        )
      : [];
  // Each vigil is named after its puzzle; the seat pickers use short names.
  const names = vigilNames(teams),
    short = vigilNames(teams, true);
  // The switch saves at once, so the rest of the game follows it.
  const on = config.enabled;
  return (
    <form
      className="rite-setup"
      data-tutorial="rite-setup"
      onSubmit={(e) => {
        e.preventDefault();
        void send('configureRite', {
          config: draft,
          ...(teams.length ? { plans: teams } : {}),
        });
      }}
    >
      <button
        type="button"
        role="switch"
        className="rite-switch"
        aria-checked={on}
        disabled={busy || (!on && !riteAvailable)}
        onClick={() =>
          void send('configureRite', {
            config: { ...draft, enabled: !on && riteAvailable },
          })
        }
      >
        <span className="rite-switch-label">Night Rite</span>
        <span className="rite-switch-state">{on ? 'On' : 'Off'}</span>
        <span className="rite-switch-track" aria-hidden="true">
          <i />
        </span>
      </button>
      {!riteAvailable && (
        <p className="hint">
          {games.length
            ? 'The Night Rite is unavailable right now.'
            : 'Every puzzle is turned off right now, so new games have no Night Rite.'}
        </p>
      )}
      {!on && (
        <p className="hint rite-off-note">
          With the Night Rite off, the game shows no vigils, puzzles or Night
          Rite controls. The Puzzle Room stays open from the Game tab.
        </p>
      )}
      {on && games.length > 0 && (
        <>
          <label className="rite-check">
            <input
              type="checkbox"
              checked={!!draft.timed}
              onChange={(e) => update('timed', e.target.checked)}
            />{' '}
            Use timed windows and 5-second turns
          </label>
          {draft.timed && (
            <div className="rite-settings">
              <label className="field">
                Character task window (seconds)
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={draft.lockSeconds}
                  onChange={(e) =>
                    update('lockSeconds', Number(e.target.value))
                  }
                />
              </label>
              <label className="field">
                Puzzle window (seconds)
                <input
                  type="number"
                  min={60}
                  max={300}
                  value={draft.windowSeconds}
                  onChange={(e) =>
                    update('windowSeconds', Number(e.target.value))
                  }
                />
              </label>
            </div>
          )}
          <PatternBoxes
            games={games}
            patterns={draft.patterns}
            onChange={(patterns) => update('patterns', patterns)}
          />
          <div className="rite-settings">
            {[
              { key: 'opensNight', title: 'Opening night', min: 2, max: 20 },
              ...(divination
                ? [
                    {
                      key: 'ritualFirstNight',
                      title: 'Divination first attempt',
                      min: 2,
                      max: 20,
                    },
                  ]
                : []),
              {
                key: 'forgedPerEvil',
                title: 'Forged clues per Evil player',
                min: 0,
                max: 4,
              },
            ].map((f) => (
              <label className="field" key={f.key}>
                {f.title}
                <input
                  type="number"
                  min={f.min}
                  max={f.max}
                  value={Number(draft[f.key as keyof RiteConfig])}
                  onChange={(e) =>
                    update(f.key as keyof RiteConfig, Number(e.target.value))
                  }
                />
              </label>
            ))}
            <label className="field">
              Vigils needed (%)
              <input
                type="number"
                min="1"
                max="100"
                value={Math.round(draft.threshold * 100)}
                onChange={(e) =>
                  update('threshold', Number(e.target.value) / 100)
                }
              />
            </label>
          </div>
          <label className="rite-check">
            <input
              type="checkbox"
              checked={draft.notifyCompletion}
              onChange={(e) => update('notifyCompletion', e.target.checked)}
            />{' '}
            Privately notify completed vigils
          </label>
          {teams.length > 0 && (
            <fieldset>
              <legend>Vigil membership</legend>
              <p className="hint">
                Place every seat in a vigil. Keep teams as equal as possible
                (two to four players). Dead players keep their team.
                {divination && ' Divination needs exactly three.'}
              </p>
              {/* Bubble pickers, named exactly as the old selects. */}
              {teams.map((t, i) => (
                <div className="bubble-field-wrap" key={t.id}>
                  <BubblePicker
                    label={`${names[i]} vigil’s puzzle`}
                    kind="plain"
                    options={draft.patterns.map((p) => ({
                      value: p,
                      label: PATTERNS[p],
                    }))}
                    value={t.kind}
                    onChange={(kind) =>
                      setTeams(() =>
                        teams.map((q) =>
                          q.id === t.id
                            ? { ...q, kind: kind as Plan['kind'] }
                            : q,
                        ),
                      )
                    }
                  />
                  <span className="hint">
                    {t.members.length}{' '}
                    {t.members.length === 1 ? 'player' : 'players'}
                  </span>
                </div>
              ))}
              {seated.map((p) => (
                <BubblePicker
                  key={p.id}
                  label={`${p.name}’s vigil`}
                  kind="plain"
                  options={[
                    { value: '', label: 'Not placed' },
                    ...teams.map((t, i) => ({
                      value: t.id,
                      label: short[i],
                    })),
                  ]}
                  value={teams.find((t) => t.members.includes(p.id))?.id ?? ''}
                  onChange={(id) =>
                    setTeams(() =>
                      teams.map((t) => ({
                        ...t,
                        members:
                          t.id === id
                            ? [...t.members.filter((m) => m !== p.id), p.id]
                            : t.members.filter((m) => m !== p.id),
                      })),
                    )
                  }
                />
              ))}
              {issues.map((issue) => (
                <p key={issue} className="hint">
                  {issue}
                </p>
              ))}
            </fieldset>
          )}
          <div className="rite-buttons">
            <button className="secondary" disabled={busy}>
              Save Rite setup
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy || !draft.enabled || seated.length < 2}
              onClick={() =>
                void send('configureRite', { config: draft, redeal: true })
              }
            >
              Shuffle vigils
            </button>
          </div>
          <p className="hint">
            Shuffle places every seat at random only when you press it; you can
            still move any seat afterward.
          </p>
          <p className="hint">
            Completion refreshes spent abilities for all alignments. Starting
            information returns the next night. There is no night-8 hard cap.
          </p>
        </>
      )}
    </form>
  );
}
