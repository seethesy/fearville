'use client';
// The Setup step: one card per setup decision the role set needs before the
// first night (Horror masks, the Fractured player's second role and first
// night, the Sinful Villager, each target and ward), with a chip that turns into a check once it is
// made. Role picks are the Roles step's tiles, player picks the players'
// pictures with their roles; an option that is not allowed stays gray with
// its reason. Each pick saves at once (`saveSetup`); nothing is filled in.
import { useState } from 'react';
import { Check, CircleCheck, TriangleAlert } from 'lucide-react';
import { RoleButton } from '@/components/role-button';
import { FitName, tileRoom } from '@/components/fit-name';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import { postAction } from '@/hooks/use-live-save';
import { useTableActions } from '@/hooks/use-table-actions';
import { inRoleOrder } from '@/lib/game/role-order';
import { role, type Option } from '@/lib/game/types';
import { cn } from '@/lib/utils';
import { type TableContext } from './display.tsx';
import { OracleQuestions } from './oracle-questions.tsx';
import { setupDecisions, type SetupDecision } from './setup-decisions.ts';

// The start form has three mask fields.
const MAX_MASKS = 3;
const roleNames = (options: readonly Option[]) =>
  options.map((o) => role(o.value)?.name ?? '');

export function SetupDecisionCards({
  game,
  refresh,
  socket,
}: Pick<TableContext, 'game' | 'refresh' | 'socket'>) {
  const actionFetch = useTableActions();
  // Each card saves on its own; a card is busy only while its pick saves.
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');
  const save = game.controls.find((c) => c.action === 'saveSetup');
  const decisions = setupDecisions(game);
  const second =
    game.players.find((p) => p.curse === 'fractured')?.fractured ?? '';
  // A soft rule's override would still leave the step marked, so every
  // option the rules refuse stays refused here.
  const blockedOf = (o: Option) => !!o.disabled;

  async function send(d: SetupDecision, values: Record<string, string>) {
    if (!save || saving[d.key]) return;
    setSaving((s) => ({ ...s, [d.key]: true }));
    setError('');
    try {
      await postAction(
        actionFetch,
        {
          action: 'saveSetup',
          ...values,
          version: game.version,
          phaseToken: save.fields.find((f) => f.key === 'phaseToken')?.value,
        },
        'Could not save that pick.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that pick.');
    } finally {
      await refresh();
      setSaving((s) => ({ ...s, [d.key]: false }));
    }
  }

  if (!decisions.length)
    return (
      <section className="panel decision-none" data-tutorial="host-picks">
        <CircleCheck aria-hidden="true" />
        <p>This role set needs no setup decisions.</p>
      </section>
    );

  const roleOf = (player: string) =>
    role(game.players.find((p) => p.id === player)?.role ?? '')?.name ??
    'No role';
  const body = (d: SetupDecision) => {
    const busy = !socket.connected || !!saving[d.key];
    if (d.waiting) return <p className="muted">{d.waiting}</p>;
    if (d.kind === 'questions') {
      const sheet = game.oracleSheets?.find((x) => x.player === d.holder?.id);
      return sheet && <OracleQuestions {...{ sheet, game, refresh, socket }} />;
    }
    if (d.kind === 'masks') {
      const full = d.values.length >= MAX_MASKS;
      return (
        <fieldset
          className="role-grid fit-tiles"
          style={tileRoom(roleNames(d.options))}
        >
          <legend className="sr-only">Villager roles not in play</legend>
          {inRoleOrder(d.options, (o) => o.value).map((o) => {
            const on = d.values.includes(o.value);
            const why = on
              ? ''
              : full
                ? 'Three masks are chosen: take one off first.'
                : o.value === second
                  ? 'This is the Fractured player’s second role.'
                  : blockedOf(o)
                    ? (o.reason ?? 'Not allowed here.')
                    : '';
            return (
              <RoleButton
                key={o.value}
                id={o.value}
                script={game.script}
                kind="checkbox"
                selected={on}
                blocked={!!why}
                reason={why || undefined}
                disabled={busy}
                onSelect={() => {
                  const next = on
                    ? d.values.filter((id) => id !== o.value)
                    : [...d.values, o.value];
                  void send(
                    d,
                    Object.fromEntries(
                      ['bluff1', 'bluff2', 'bluff3'].map((key, i) => [
                        key,
                        next[i] ?? '',
                      ]),
                    ),
                  );
                }}
              />
            );
          })}
        </fieldset>
      );
    }
    if (d.kind === 'fractured' || d.kind === 'firstNight')
      return (
        <div
          className="role-grid fit-tiles"
          style={tileRoom(roleNames(d.options))}
          role="radiogroup"
          aria-label={
            d.kind === 'fractured' ? 'Villager roles not in play' : d.title
          }
        >
          {inRoleOrder(d.options, (o) => o.value).map((o) => (
            <RoleButton
              key={o.value}
              id={o.value}
              script={game.script}
              kind="radio"
              selected={d.values[0] === o.value}
              blocked={blockedOf(o)}
              reason={blockedOf(o) ? o.reason : undefined}
              disabled={busy}
              onSelect={() => void send(d, { [d.key]: o.value })}
            />
          ))}
        </div>
      );
    return (
      <PlayerTiles
        label={d.title}
        across={4}
        roles={d.options.map((o) => roleOf(o.value))}
      >
        {d.options.map((o) => {
          const p = game.players.find((q) => q.id === o.value);
          const chosen = d.values[0] === o.value;
          return (
            <PlayerTile
              key={o.value}
              player={{
                id: o.value,
                name: p?.name ?? o.label,
                avatar: p?.avatar,
                backdrop: p?.backdrop,
              }}
              chosen={chosen}
              unavailable={
                !chosen && blockedOf(o)
                  ? (o.reason ?? 'Not allowed here.')
                  : undefined
              }
              note={
                <small>
                  <FitName name={roleOf(o.value)} />
                </small>
              }
              onChoose={() => {
                if (!chosen && !busy) void send(d, { [d.key]: o.value });
              }}
            />
          );
        })}
      </PlayerTiles>
    );
  };

  return (
    <div className="setup-decisions" data-tutorial="host-picks">
      <nav className="panel decision-summary" aria-label="Setup decisions">
        <ul>
          {decisions.map((d) => (
            <li key={d.key}>
              <a href={`#decision-${d.key}`}>{d.title}</a>
              {d.done ? (
                <Check className="decision-done" aria-label="done" />
              ) : (
                <TriangleAlert
                  className="decision-open"
                  aria-label="not made yet"
                />
              )}
            </li>
          ))}
        </ul>
      </nav>
      <div className="decision-cards">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {decisions.map((d) => (
          <section
            key={d.key}
            id={`decision-${d.key}`}
            className={cn('panel decision-card', saving[d.key] && 'is-saving')}
            aria-labelledby={`decision-${d.key}-title`}
            aria-busy={saving[d.key] || undefined}
          >
            <div className="decision-head">
              <h3 id={`decision-${d.key}-title`}>{d.title}</h3>
              <span
                className="players-count decision-chip"
                data-done={d.done || undefined}
              >
                {d.done && <Check aria-hidden="true" />}
                {d.chip}
              </span>
            </div>
            {d.note && <p className="muted decision-note">{d.note}</p>}
            {!d.done && !d.waiting && (
              <p className="decision-missing">
                <TriangleAlert aria-hidden="true" />
                {d.missing}
              </p>
            )}
            {body(d)}
          </section>
        ))}
      </div>
    </div>
  );
}
