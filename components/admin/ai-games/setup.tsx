'use client';
import { useState } from 'react';
import { PlayerAvatar } from '@/components/player-avatar';
import {
  counted,
  draftIssue,
  redraft,
  runOf,
  seatRoles,
  withStyle,
  withWeight,
  type Draft,
} from '@/lib/ai-games/draft';
import { roleName } from '@/lib/ai-games/entries';
import { capital, plural } from '@/lib/ai-games/figures';
import { PLAYERS, presetsOf, rolesFor, tally } from '@/lib/ai-games/role-sets';
import { MOST_GAMES, type SeatSettings } from '@/lib/ai-games/settings';
import { ARCHETYPES, SKILLS, type CpuSettings } from '@/lib/game/cpu/types';
import {
  STYLE_PARTS,
  STYLES,
  type StyleId,
} from '@/lib/game/storyteller/styles';
import { CURSES } from '@/lib/game/types';
import {
  Count,
  CurseTag,
  PageTitle,
  Pick,
  Range,
  RoleTag,
  Seg,
  SPEED_CHOICES,
  VERSIONS,
} from './controls';
import { ask, reason } from './request';

const named = <T extends string>(ids: readonly T[]) =>
  ids.map((id) => ({ id, name: id as string }));
const FROM = [
  { id: 'random', name: 'Random' },
  { id: 'preset', name: 'Preset' },
  { id: 'picked', name: 'Choose' },
] as const;
const STYLE_CHOICES = [
  ...Object.entries(STYLES).map(([id, { name }]) => ({
    id: id as StyleId,
    name: name as string,
  })),
  { id: 'custom' as const, name: 'Custom' },
];

type Part = { draft: Draft; change: (change: Partial<Draft>) => void };

/** Every role and curse there is, team by team, with what is still needed. */
function RolePicks({ draft, change }: Part) {
  const { script, players, picked } = draft;
  const roles = rolesFor(script, players);
  const toggled = (list: readonly string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  return (
    <div className="ai-roles">
      {tally(script, players, picked).map((t) => (
        <fieldset key={t.id} data-team={t.id}>
          <legend>
            {t.name}{' '}
            <b data-ok={t.picked === t.needed}>
              {t.picked} of {t.needed}
            </b>
          </legend>
          {t.id === 'curses'
            ? CURSES.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  className="ai-chip"
                  aria-pressed={picked.curses.includes(c.id)}
                  onClick={() =>
                    change({
                      picked: {
                        ...picked,
                        curses: toggled(picked.curses, c.id),
                      },
                    })
                  }
                >
                  <CurseTag id={c.id} />
                </button>
              ))
            : roles
                .filter((r) => r.team === t.id)
                .map((r) => (
                  <button
                    type="button"
                    key={r.id}
                    className="ai-chip"
                    aria-pressed={picked.roles.includes(r.id)}
                    onClick={() =>
                      change({
                        picked: {
                          ...picked,
                          roles: toggled(picked.roles, r.id),
                        },
                      })
                    }
                  >
                    <RoleTag id={r.id} />
                  </button>
                ))}
        </fieldset>
      ))}
    </div>
  );
}

/** How each CPU plays, with a row on top that sets them all. */
function CpuRows({ draft, change }: Part) {
  const seats = draft.seats.slice(0, draft.players);
  const open = seatRoles(draft);
  const shared = (key: 'archetype' | 'skill') =>
    seats.every((s) => s.cpu[key] === seats[0].cpu[key])
      ? seats[0].cpu[key]
      : '';
  const average =
    seats.reduce((sum, s) => sum + s.cpu.randomness, 0) / seats.length;
  // The seats beyond the table keep how they play too, for a larger game.
  const everyone = (cpu: Partial<CpuSettings>) =>
    change({
      seats: draft.seats.map((s) => ({ ...s, cpu: { ...s.cpu, ...cpu } })),
    });
  const one = (i: number, part: Partial<SeatSettings>) =>
    change({
      seats: draft.seats.map((s, j) => (i === j ? { ...s, ...part } : s)),
    });
  return (
    <table className="ai-cpus" aria-label="CPU players">
      <thead>
        <tr>
          <th scope="col">Player</th>
          <th scope="col">Role</th>
          <th scope="col">Archetype</th>
          <th scope="col">Skill</th>
          <th scope="col">Randomness</th>
        </tr>
      </thead>
      <tbody>
        <tr className="ai-all">
          <th scope="row" colSpan={2}>
            Everyone
          </th>
          <td>
            <Pick
              label="Archetype, everyone"
              value={shared('archetype') as CpuSettings['archetype'] | ''}
              empty="Mixed"
              options={named(ARCHETYPES)}
              onChange={(archetype) => everyone({ archetype })}
            />
          </td>
          <td>
            <Pick
              label="Skill, everyone"
              value={shared('skill') as CpuSettings['skill'] | ''}
              empty="Mixed"
              options={named(SKILLS)}
              onChange={(skill) => everyone({ skill })}
            />
          </td>
          <td>
            <Range
              label="Randomness, everyone"
              value={Math.round(average / 5) * 5}
              onChange={(randomness) => everyone({ randomness })}
            />
          </td>
        </tr>
        {seats.map((s, i) => (
          <tr key={s.name}>
            <th scope="row">
              <span className="ai-who">
                <PlayerAvatar
                  avatar={s.avatar}
                  backdrop={undefined}
                  id={s.name}
                />
                {s.name}
              </span>
            </th>
            <td>
              <Pick
                label={`Role, ${s.name}`}
                value={s.role || 'random'}
                options={[
                  { id: 'random', name: 'Random' },
                  ...open.map((id) => ({
                    id,
                    name: roleName(id),
                    taken: seats.some((x) => x !== s && x.role === id),
                  })),
                ]}
                onChange={(id) => one(i, { role: id === 'random' ? '' : id })}
              />
            </td>
            <td>
              <Pick
                label={`Archetype, ${s.name}`}
                value={s.cpu.archetype}
                options={named(ARCHETYPES)}
                onChange={(archetype) =>
                  one(i, { cpu: { ...s.cpu, archetype } })
                }
              />
            </td>
            <td>
              <Pick
                label={`Skill, ${s.name}`}
                value={s.cpu.skill}
                options={named(SKILLS)}
                onChange={(skill) => one(i, { cpu: { ...s.cpu, skill } })}
              />
            </td>
            <td>
              <Range
                label={`Randomness, ${s.name}`}
                value={s.cpu.randomness}
                onChange={(randomness) =>
                  one(i, { cpu: { ...s.cpu, randomness } })
                }
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Everything AI games are started with. What it shows is what is started. */
export function Setup({
  draft,
  setDraft,
  onStarted,
  onCancel,
}: {
  draft: Draft;
  setDraft: (draft: Draft) => void;
  onStarted: (run: string) => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (part: Partial<Draft>) => setDraft(redraft(draft, part));
  const { script, players } = draft;
  const [least, most] = PLAYERS[script];
  const issue = draftIssue(draft);
  const weights = counted(draft);
  async function start() {
    setBusy(true);
    setError('');
    try {
      const { id } = await ask<{ id: string }>('', runOf(draft));
      onStarted(id);
    } catch (e) {
      setError(reason(e));
      setBusy(false);
    }
  }
  return (
    <>
      <div className="ai-top">
        <PageTitle>New AI game</PageTitle>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <section className="panel">
        <h3>Game</h3>
        <div className="ai-row">
          <Seg
            label="Version"
            options={VERSIONS}
            value={script}
            onChange={(id) => change({ script: id })}
          />
          <Count
            label="Players"
            value={players}
            least={least}
            most={most}
            onChange={(n) => change({ players: n })}
          />
          <Count
            label="Games"
            value={draft.games}
            least={1}
            most={MOST_GAMES}
            onChange={(games) => change({ games })}
          />
          <Seg
            label="Speed"
            options={SPEED_CHOICES}
            value={draft.speed}
            onChange={(speed) => change({ speed })}
          />
        </div>
      </section>
      <section className="panel">
        <h3>Roles</h3>
        <Seg
          label="Roles in play"
          options={FROM}
          value={draft.from}
          onChange={(from) => change({ from })}
        />
        {draft.from === 'random' && (
          <p className="hint">Every game draws its own roles and curses.</p>
        )}
        {draft.from === 'preset' && (
          <div className="ai-preset">
            <Pick
              label="Preset"
              value={draft.preset}
              empty="Choose a preset"
              options={presetsOf(script, players)}
              onChange={(preset) => change({ preset })}
            />
            <p className="hint">{seatRoles(draft).map(roleName).join(', ')}</p>
          </div>
        )}
        {draft.from === 'picked' && <RolePicks draft={draft} change={change} />}
      </section>
      <section className="panel">
        <h3>AI Storyteller</h3>
        <Seg
          label="Style"
          options={STYLE_CHOICES}
          value={draft.style}
          onChange={(style) => setDraft(withStyle(draft, style))}
        />
        <div className="ai-weights">
          {STYLE_PARTS.map((part) => (
            <div key={part}>
              <span>{capital(part)}</span>
              <Range
                label={capital(part)}
                value={draft.weights[part]}
                counts={weights[part]}
                onChange={(n) => setDraft(withWeight(draft, part, n))}
              />
            </div>
          ))}
        </div>
        <p className="hint">
          {draft.style === 'neutral'
            ? 'Neutral scores nothing: it draws every open answer at random.'
            : 'How much each part counts in an answer’s score. They always add up to 100%.'}
        </p>
      </section>
      <section className="panel">
        <h3>CPU players</h3>
        <CpuRows draft={draft} change={change} />
      </section>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="ai-start">
        <output>{issue}</output>
        <button
          type="button"
          className="primary"
          disabled={busy || !!issue}
          onClick={() => void start()}
        >
          {draft.games === 1
            ? 'Start the game'
            : `Start ${plural(draft.games, 'game')}`}
        </button>
      </div>
    </>
  );
}
