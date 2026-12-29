'use client';
// The Night Rite step of the Storyteller's setup: one switch, the settings,
// and who is in which vigil. Every change saves at once (`configureRite`,
// the whole setup each time), and only while the table is in the lobby: a
// game keeps the settings it started with. Nobody is placed in a vigil here
// except by the Storyteller's own move or the Shuffle button.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Pencil, Shuffle } from 'lucide-react';
import { useRemoteSwitches } from '@/components/remote-switches';
import { PlayerAvatar } from '@/components/player-avatar';
import { Sheet } from '@/components/ui/sheet';
import { useDragPlace } from '@/hooks/use-drag-place';
import { useLiveSave } from '@/hooks/use-live-save';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import {
  offeredPatterns,
  publicEnabled,
  puzzleGamesOn,
} from '@/lib/flags/catalog';
import type { GameView } from '@/lib/game/view';
import type { RiteView } from '@/lib/rite/view';
import {
  PATTERNS,
  vigilNames,
  vigilSlots,
  type Pattern,
  type Plan,
  type RiteConfig,
} from '@/lib/rite/types';
import { moveMember, vigilRoom } from './vigil-moves.ts';
import { RiteSettings } from './settings.tsx';

type Player = GameView['players'][number];
type Setup = { config: RiteConfig; plans?: Plan[]; redeal?: boolean };
/** A player picked up: `from` is the vigil they leave, or '' for none. */
type Member = { id: string; from: string };

export function RiteSetup({
  game,
  rite,
  refresh,
}: {
  game: GameView;
  rite: Extract<RiteView, { host: true }>;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const { value, save, error } = useLiveSave<Setup>({
    saved: { config: rite.config, plans: rite.plans },
    send: async (setup) => {
      const response = await actionFetch('/api/rite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'configureRite',
          config: setup.config,
          // The server deals a shuffle itself.
          ...(setup.redeal ? { redeal: true } : { plans: setup.plans }),
          version: game.version,
          phaseToken: `${game.day}:${game.night}:${game.phase}`,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok)
        throw Error(data.error || 'Could not save the Night Rite.');
    },
    refresh,
  });
  // Switched-off puzzles leave new-game setup (the server refuses them).
  const switches = useRemoteSwitches();
  const games = puzzleGamesOn(switches);
  const available = publicEnabled(switches, 'rite') && games.length > 0;
  const config: RiteConfig = {
    ...value.config,
    patterns: games.length
      ? offeredPatterns(switches, value.config.patterns)
      : value.config.patterns,
  };
  const on = config.enabled;
  const seated = game.players
    .filter((p) => !p.departed)
    .sort((a, b) => a.seat - b.seat);
  const teams =
    on && games.length > 0 && seated.length >= 2
      ? vigilSlots(
          (value.plans ?? []).map((t) => ({
            ...t,
            members: t.members.filter((id) => seated.some((p) => p.id === id)),
          })),
          seated.length,
          config.patterns,
        )
      : [];
  /**
   * Saves the settings with the vigils as they stand, off a puzzle that the
   * new settings leave out.
   */
  const configure = (next: RiteConfig) =>
    save({
      config: next,
      ...(teams.length && next.enabled
        ? { plans: vigilSlots(teams, seated.length, next.patterns) }
        : {}),
    });
  return (
    <section
      className="rite-setup"
      aria-label="Night Rite"
      data-tutorial="rite-setup"
    >
      <div className="panel rite-top">
        <button
          type="button"
          role="switch"
          className="rite-switch"
          aria-checked={on}
          disabled={!online || (!on && !available)}
          onClick={() => configure({ ...config, enabled: !on && available })}
        >
          <span className="rite-switch-label">Night Rite</span>
          <span className="rite-switch-state">{on ? 'On' : 'Off'}</span>
          <span className="rite-switch-track" aria-hidden="true">
            <i />
          </span>
        </button>
        {on && games.length > 0 && (
          <RiteSettings
            config={config}
            games={games}
            disabled={!online}
            onChange={configure}
          />
        )}
        {!available && (
          <p className="hint">
            {games.length
              ? 'The Night Rite is unavailable right now.'
              : 'Every puzzle is turned off right now, so new games have no Night Rite.'}
          </p>
        )}
        <p className="hint">
          {on
            ? 'These settings are fixed once the game starts.'
            : 'With the Night Rite off, the game shows no vigils or Night Rite controls. Everyone at the table can open a puzzle of their own from the menu.'}
        </p>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {teams.length > 0 && (
        <Vigils
          teams={teams}
          seated={seated}
          patterns={config.patterns}
          disabled={!online || !!value.redeal}
          onChange={(plans) => save({ config, plans })}
          onShuffle={() => save({ config, plans: teams, redeal: true })}
        />
      )}
    </section>
  );
}

/** The vigils as cards, with the players who still need one above them. */
function Vigils({
  teams,
  seated,
  patterns,
  disabled,
  onChange,
  onShuffle,
}: {
  teams: Plan[];
  seated: Player[];
  patterns: Pattern[];
  disabled: boolean;
  onChange: (teams: Plan[]) => void;
  onShuffle: () => void;
}) {
  const hint = useId();
  const [held, setHeld] = useState<Member | null>(null);
  const [puzzleOf, setPuzzleOf] = useState('');
  const names = vigilNames(teams);
  const loose = seated.filter(
    (p) => !teams.some((t) => t.members.includes(p.id)),
  );
  const nameOf = (id: string) => seated.find((p) => p.id === id)?.name ?? '';
  const room = (t: Plan) => vigilRoom(t, seated.length, teams.length);
  const move = (member: Member, to: string, swap = '') => {
    setHeld(null);
    onChange(moveMember(teams, member.id, to, swap));
  };
  // A place is a vigil (`vigil:id`), a player in one (`member:id`), whom a
  // full vigil swaps out, or the players without one (`none`).
  const landing = (member: Member, place: string) => {
    if (place === 'none') return member.from ? { to: '', swap: '' } : null;
    const [kind, id] = [
      place.slice(0, place.indexOf(':')),
      place.slice(place.indexOf(':') + 1),
    ];
    const team = teams.find((t) =>
      kind === 'vigil' ? t.id === id : t.members.includes(id),
    );
    if (!team || team.id === member.from) return null;
    if (room(team)) return { to: team.id, swap: '' };
    return kind === 'member' ? { to: team.id, swap: id } : null;
  };
  const { area, ...drag } = useDragPlace<Member>({
    disabled,
    accepts: (member, place) => !!landing(member, place),
    onDrop: (member, place) => {
      const at = landing(member, place);
      if (at) move(member, at.to, at.swap);
    },
  });
  // Escape lets go of a player held by a tap.
  useEffect(() => {
    if (!held) return;
    const letGo = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHeld(null);
    };
    document.addEventListener('keydown', letGo);
    return () => document.removeEventListener('keydown', letGo);
  }, [held]);

  const chip = (id: string, from: string) => {
    const mine = held?.id === id;
    const team = teams.find((t) => t.id === from);
    // A tap on a player of a full vigil swaps the held one in.
    const swap = !!held && !mine && !!team && held.from !== from && !room(team);
    const player = seated.find((p) => p.id === id);
    const place = 'member:' + id;
    return (
      <button
        key={id}
        type="button"
        className={'place-chip is-player' + (swap ? ' is-target' : '')}
        {...drag.source({ id, from })}
        data-drag-item=""
        data-drop={from ? place : undefined}
        data-over={drag.over === place || undefined}
        data-lifted={drag.dragging?.id === id || undefined}
        aria-pressed={swap ? undefined : mine}
        aria-describedby={hint}
        aria-label={
          swap
            ? `Swap ${nameOf(held.id)} with ${nameOf(id)}`
            : `${nameOf(id)}, ${team ? `in ${names[teams.indexOf(team)]}` : 'not in a vigil'}`
        }
        disabled={disabled}
        onClick={() => {
          if (swap) move(held, from, id);
          else setHeld(mine ? null : { id, from });
        }}
      >
        <PlayerAvatar
          id={id}
          avatar={player?.avatar}
          backdrop={player?.backdrop}
        />
        <span>{nameOf(id)}</span>
      </button>
    );
  };
  const placeHere = (label: string, onClick: () => void, text: ReactNode) => (
    <button
      type="button"
      className="place-here"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {text}
    </button>
  );
  const changing = teams.find((t) => t.id === puzzleOf);
  return (
    <div className="rite-vigils" ref={area}>
      <div className="rite-vigils-head">
        <button
          type="button"
          className="secondary"
          disabled={disabled}
          onClick={onShuffle}
        >
          <Shuffle aria-hidden="true" />
          Shuffle vigils
        </button>
        <p className="hint" id={hint}>
          {held
            ? `Choose a vigil for ${nameOf(held.id)}, or tap them again to let go.`
            : 'Drag a player to a vigil, or tap the player and then the vigil.'}
        </p>
      </div>
      {/* Always there, so nothing moves under a finger that picks one up. */}
      <section
        className="panel rite-loose"
        aria-label="Not in a vigil"
        data-drop="none"
        data-over={drag.over === 'none' || undefined}
      >
        <h3>
          Not in a vigil <span className="figure">{loose.length}</span>
        </h3>
        <div className="place-chips">
          {loose.map((p) => chip(p.id, ''))}
          {held?.from
            ? placeHere(
                `Take ${nameOf(held.id)} out of the vigil`,
                () => move(held, ''),
                'Take them out',
              )
            : !loose.length && (
                <span className="place-empty">Everyone is in a vigil</span>
              )}
        </div>
      </section>
      <ul className="rite-vigil-list">
        {teams.map((t, i) => {
          const open = !!held && held.from !== t.id && room(t) > 0;
          return (
            <li key={t.id}>
              <section
                className="panel rite-vigil"
                aria-label={names[i]}
                data-pattern={t.kind}
                data-drop={'vigil:' + t.id}
                data-over={drag.over === 'vigil:' + t.id || undefined}
              >
                <header>
                  <h3>{names[i]}</h3>
                  <span
                    className="figure"
                    data-full={!room(t) || undefined}
                    aria-label={`${t.members.length} players, room for ${room(t)} more`}
                  >
                    {t.members.length}
                    <i>/{t.members.length + room(t)}</i>
                  </span>
                  {patterns.length > 1 && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Change the puzzle of ${names[i]}`}
                      disabled={disabled}
                      onClick={() => setPuzzleOf(t.id)}
                    >
                      <Pencil aria-hidden="true" />
                    </button>
                  )}
                </header>
                <div className="place-chips">
                  {t.members.map((id) => chip(id, t.id))}
                  {open
                    ? placeHere(
                        `Put ${nameOf(held.id)} in ${names[i]}`,
                        () => move(held, t.id),
                        'Place here',
                      )
                    : !t.members.length && (
                        <span className="place-empty">No one yet</span>
                      )}
                </div>
                {held && !open && held.from !== t.id && (
                  <p className="hint">Full. Tap a player here to swap.</p>
                )}
              </section>
            </li>
          );
        })}
      </ul>
      <Sheet
        open={!!changing}
        onOpenChange={(open) => {
          if (!open) setPuzzleOf('');
        }}
        title={changing && names[teams.indexOf(changing)]}
      >
        <div className="rite-puzzles">
          {patterns.map((kind) => (
            <button
              key={kind}
              type="button"
              className="secondary"
              data-pattern={kind}
              aria-pressed={changing?.kind === kind}
              onClick={() => {
                onChange(
                  teams.map((t) => (t.id === puzzleOf ? { ...t, kind } : t)),
                );
                setPuzzleOf('');
              }}
            >
              {PATTERNS[kind]}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
