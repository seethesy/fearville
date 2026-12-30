'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { CometLine } from '@/components/comet-line';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import type { DawnChoices, DawnEvent, DawnPlan } from '@/lib/game/dawn-plan';
import { listed } from '@/lib/game/listed';
import { role, type Control, type Field } from '@/lib/game/types';
import {
  announceLabel,
  answered,
  dies,
  pressed,
  untouched,
} from './dawn-form.ts';
import { type TableContext } from './display.tsx';
import { FieldInput } from './fields.tsx';
import { playerOptions } from './night-form.ts';
import { TargetTiles } from './new-target.tsx';
import { PickTiles } from './night-picks.tsx';
import { usePreview } from './use-preview.ts';

const ANNOUNCE: Control = {
  action: 'announceDawn',
  title: 'Announce dawn',
  description: '',
  fields: [],
};

/**
 * The dawn: who dies tonight, on one screen. Those the night's actions kill
 * stand chosen; a press adds or removes a death. Under a player's tile stand
 * the reason and whatever their death asks. One button announces it all to
 * the whole table, gray with the reason until everything is settled.
 */
export function DawnScreen({
  game,
  base,
  choices,
  setChoices,
  onBack,
  name,
  socket,
  submit,
  controlPending,
  error,
}: Pick<
  TableContext,
  'game' | 'name' | 'socket' | 'submit' | 'controlPending' | 'error'
> & {
  /** The night's deaths before any change. */
  base: DawnPlan;
  choices: DawnChoices;
  setChoices: (choices: DawnChoices) => void;
  onBack: () => void;
}) {
  const command = {
    action: ANNOUNCE.action,
    night: game.night,
    deaths: [] as string[],
    ...choices,
  };
  const asked = !untouched(choices);
  const { preview, last, check } = usePreview(
    socket,
    game.version,
    asked ? command : null,
    JSON.stringify(base),
  );
  const plan = (asked && (preview ?? last)?.dawn) || base;
  const settled = !asked || !!preview?.dawn;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);
  const [sent, setSent] = useState(false);
  const pending = controlPending(ANNOUNCE);
  const reason = preview?.refused ?? plan.missing ?? (sent && error) ?? '';
  const announce = async () => {
    const now = settled ? plan : (await check())?.dawn;
    if (!now || now.missing) return;
    setSent(true);
    void submit(ANNOUNCE, {
      night: game.night,
      ...choices,
      deaths: now.announced,
    } as never);
  };
  const count = settled
    ? plan.announced.length
    : game.players.filter((p) => dies(plan, choices, p.id, false)).length;
  return (
    <div className="dawn-screen">
      <h2 ref={heading} tabIndex={-1}>
        Dawn
      </h2>
      <p className="dawn-lead">
        Tap a player to add or remove a death. Nobody is told anything before
        you announce it.
      </p>
      <PlayerTiles label="Who dies tonight" across={4}>
        {game.players.map((p) => {
          // Someone who died earlier tonight is announced with the rest.
          const gone = !p.alive && plan.announced.includes(p.id);
          if (!p.alive && !gone) return null;
          const dead = !gone && dies(plan, choices, p.id, settled);
          const shield = plan.shields[p.id];
          return [
            <PlayerTile
              key={p.id}
              player={{
                id: p.id,
                name: p.name,
                avatar: p.avatar,
                backdrop: p.backdrop,
                dead: gone,
              }}
              chosen={dead}
              unavailable={gone ? 'Died tonight' : undefined}
              note={
                dead ? (
                  <small className="dawn-dies">Dies</small>
                ) : (
                  <small>
                    {shield
                      ? `Protected: ${shield}`
                      : (role(p.role ?? '')?.name ?? '')}
                  </small>
                )
              }
              onChoose={() => setChoices(pressed(plan, choices, p.id, dead))}
            />,
            ...plan.events
              .filter((e) => e.player === p.id)
              .map((event, i) => (
                <DeathNote
                  key={`${p.id}-${String(i)}`}
                  event={event}
                  game={game}
                  name={name}
                  onAnswer={(key, value) =>
                    setChoices(answered(choices, p.id, key, value))
                  }
                />
              )),
          ];
        })}
      </PlayerTiles>
      {plan.targets?.map(({ player, ask, title, text }) => (
        <section
          key={player + ask.key}
          className="dawn-note"
          data-open={!ask.value || undefined}
          aria-label={title ?? `New target for ${name(player)}`}
        >
          <p>
            <strong>{name(player)}</strong>{' '}
            {text ?? 'is the Executioner and their target is gone.'}
          </p>
          <TargetTiles
            ask={ask}
            value={String(ask.value ?? '')}
            players={game.players}
            onChange={(id) =>
              setChoices(answered(choices, player, ask.key, id))
            }
          />
        </section>
      ))}
      {plan.comets?.map((found) => (
        <section className="dawn-note" key={found.player} aria-label="Comet">
          <p>Read this out after the deaths:</p>
          <CometLine found={found} />
        </section>
      ))}
      {plan.returns.length > 0 && (
        <p className="dawn-line">
          {listed(plan.returns.map(name))}{' '}
          {plan.returns.length === 1 ? 'is' : 'are'} alive again at dawn.
        </p>
      )}
      {plan.winner && !plan.missing && (
        <output className="frame-quiet dawn-wins">
          <strong>{plan.winner} wins with this dawn.</strong> Announce the dawn
          first, then the winners.
        </output>
      )}
      <div className="night-go dawn-go" data-tutorial="flow-actions">
        {reason && <p role={sent && error ? 'alert' : undefined}>{reason}</p>}
        <div>
          <button
            type="button"
            className="secondary"
            aria-label="Back to the night"
            onClick={onBack}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className={
              'primary full' + (pending === 'sending' ? ' action-pending' : '')
            }
            aria-busy={pending === 'sending' || undefined}
            disabled={
              !socket.connected ||
              pending !== 'idle' ||
              !!plan.missing ||
              !!preview?.refused
            }
            onClick={() => void announce()}
          >
            <ActionLabel state={pending}>{announceLabel(count)}</ActionLabel>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Under a tile: why the player faces death, and what it asks first. */
function DeathNote({
  event,
  game,
  name,
  onAnswer,
}: {
  event: DawnEvent;
  onAnswer: (key: string, value: string) => void;
} & Pick<TableContext, 'game' | 'name'>) {
  return (
    <section
      className="dawn-note"
      data-open={!!event.missing || undefined}
      aria-label={name(event.player)}
    >
      <p>
        <strong>{name(event.player)}</strong> {event.why}
        {event.despite && ` despite ${event.despite}`}.
        {event.lives && ` Lives: ${event.lives}.`}
        {event.instead && ` ${name(event.instead)} dies instead.`}
      </p>
      {event.asks.map((ask) => (
        <DeathAsk
          key={ask.key}
          ask={ask}
          game={game}
          onAnswer={(value) => onAnswer(ask.key, value)}
        />
      ))}
      {event.notes.map((note) => (
        <p className="dawn-more" key={note}>
          {note}
        </p>
      ))}
    </section>
  );
}

function DeathAsk({
  ask,
  game,
  onAnswer,
}: {
  ask: Field;
  onAnswer: (value: string) => void;
} & Pick<TableContext, 'game'>) {
  const options = ask.options ?? [];
  const seated = options.filter((o) =>
    game.players.some((p) => p.id === o.value),
  );
  const tiles = playerOptions({ ...ask, options: seated }, game);
  const rest = options.filter((o) => !seated.includes(o));
  const value = String(ask.value ?? '');
  // A long list of roles is a picker; two or three answers stand side by side.
  if (!tiles && rest.length > 3)
    return (
      <FieldInput
        field={ask}
        value={value}
        onChange={(v) => onAnswer(String(v))}
        players={game.players}
        script={game.script}
        storyteller
      />
    );
  return (
    <fieldset className="night-choices">
      {!tiles && <legend>{ask.label}</legend>}
      {tiles && (
        <PickTiles
          label={ask.label}
          most={1}
          options={tiles}
          chosen={value ? [value] : []}
          override={false}
          players={game.players}
          onChange={([id]) => onAnswer(id ?? '')}
        />
      )}
      {rest.length > 0 && (
        <div>
          {rest.map((o) => (
            <button
              type="button"
              key={o.value}
              aria-pressed={o.value === value}
              onClick={() => onAnswer(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
