'use client';
import { useState } from 'react';
import {
  counted,
  draftIssue,
  redraft,
  orderOf,
  roleNote,
  seatRoles,
  withStyle,
  withWeight,
  type Draft,
} from '@/lib/ai-games/draft';
import { roleName } from '@/lib/ai-games/entries';
import { capital, plural } from '@/lib/ai-games/figures';
import { PLAYERS, presetsOf, rolesFor, tally } from '@/lib/ai-games/role-sets';
import { roughly, takes } from '@/lib/ai-games/pace';
import { FAST, MOST_GAMES } from '@/lib/ai-games/settings';
import {
  STYLE_PARTS,
  STYLES,
  type StyleId,
} from '@/lib/game/storyteller/styles';
import { CURSES } from '@/lib/game/types';
import { AgainPanel } from './again';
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
import { CpuRows } from './cpu-rows';
import { What } from './key';
import { ask, reason } from './request';
import { TableMix } from './table-mix';
import { Templates } from './templates';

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

export type Part = { draft: Draft; change: (change: Partial<Draft>) => void };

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

/** Everything AI games are started with. What it shows is what is started. */
export function Setup({
  draft,
  setDraft,
  onStarted,
  onCancel,
}: {
  draft: Draft;
  setDraft: (draft: Draft) => void;
  /** `waiting` when other sets are played first. */
  onStarted: (run: string, waiting: boolean) => void;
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
      const { id, waiting } = await ask<{ id: string; waiting: boolean }>(
        '',
        orderOf(draft),
      );
      onStarted(id, waiting);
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
      <AgainPanel draft={draft} setDraft={setDraft} />
      <Templates draft={draft} setDraft={setDraft} />
      {!!draft.notes?.length && (
        <section className="panel">
          <h3>What changed</h3>
          <output>
            <ul className="ai-notes">
              {draft.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </output>
        </section>
      )}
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
            help={<What topic="speed" />}
            options={SPEED_CHOICES}
            value={draft.speed}
            onChange={(speed) => change({ speed })}
          />
        </div>
        <output className="hint">
          {plural(draft.games, 'game')}: {roughly(takes(draft))}, an estimate.
          {draft.speed === FAST &&
            ' Nobody can follow a game at Fast. Its log opens when it is over.'}
        </output>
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
        <output className="ai-refit">{roleNote(draft)}</output>
        {draft.from === 'picked' && <RolePicks draft={draft} change={change} />}
      </section>
      <section className="panel">
        <h3>AI Storyteller</h3>
        <Seg
          label="Style"
          help={<What topic="style" />}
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
      <TableMix draft={draft} change={change} />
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
