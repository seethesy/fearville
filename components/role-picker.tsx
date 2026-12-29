'use client';
// The Roles step's role set: the balance of its two sides, how many of each
// are chosen, and a tile for every character and curse of the script. A tap
// chooses or drops one and saves the set at once (`setRoleSet`). A character
// taken out leaves its seat. Nothing here places one.
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { postAction, useLiveSave } from '@/hooks/use-live-save';
import {
  scriptRoles,
  playerRange,
  role,
  CURSES,
  TEAM_ORDER,
  TEAM_NAMES,
} from '@/lib/game/types';
import { inRoleOrder } from '@/lib/game/role-order';
import type { GameView } from '@/lib/game/view';
import { toneOf } from './bubble-picker-model';
import { tileRoom } from './fit-name';
import { RoleButton } from './role-button';
import { useRoleName } from './role-text';
import { RoleCounts, type RoleCount } from './role-counts';
import { BalanceCard } from './balance-card';

type RoleSet = { roles: string[]; curses: string[] };

const toggled = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];

export function RolePicker({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const nameOf = useRoleName();
  const all = inRoleOrder(scriptRoles(game.script), (r) => r.id);
  const { value, save, error } = useLiveSave<RoleSet>({
    saved: {
      // Only what has a tile here: a saved set may hold a role this
      // version does not deal, and the next tap saves the set without it.
      roles: (game.roleSet?.roles ?? game.players.map((p) => p.role)).filter(
        (id): id is string => all.some((r) => r.id === id),
      ),
      curses: game.roleSet?.curses ?? [],
    },
    send: (set) =>
      postAction(
        actionFetch,
        { action: 'setRoleSet', ...set, version: game.version },
        'Could not save the role set.',
      ),
    refresh,
  });
  const { roles, curses } = value;
  const needed = game.roleDistribution;
  const teams = TEAM_ORDER.filter((t) => all.some((r) => r.team === t));
  const counts: RoleCount[] = [
    ...teams.map((team) => ({
      key: team,
      name: TEAM_NAMES[team],
      team: toneOf(team) as RoleCount['team'],
      chosen: roles.filter((id) => role(id)?.team === team).length,
      needed: needed ? needed[team] : null,
    })),
    {
      key: 'curse',
      name: 'Curses',
      team: 'curse',
      chosen: curses.length,
      needed: game.cursedCount,
    },
  ];
  const title = ({ name, chosen, needed: want }: RoleCount) =>
    `${name} · ${chosen}${want === null ? '' : ` / ${want}`}`;
  return (
    <section
      className="role-picker"
      aria-label="Role set"
      style={tileRoom([
        ...all.map((r) => nameOf(r.id, r.name)),
        ...CURSES.map((k) => k.name),
      ])}
    >
      <BalanceCard
        script={game.script}
        players={game.players.length}
        roles={roles}
        curses={curses}
      />
      {!needed && (
        <p className="muted">
          Join {playerRange(game.script)} players to deal a balanced setup.
        </p>
      )}
      <RoleCounts counts={counts} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {teams.map((team, i) => (
        <section key={team} className="panel role-side">
          <h3>{title(counts[i])}</h3>
          <fieldset className="role-grid fit-tiles">
            <legend className="sr-only">{TEAM_NAMES[team]}</legend>
            {all
              .filter((r) => r.team === team)
              .map((r) => (
                <RoleButton
                  key={r.id}
                  id={r.id}
                  script={game.script}
                  selected={roles.includes(r.id)}
                  disabled={!online}
                  onSelect={() => save({ roles: toggled(roles, r.id), curses })}
                />
              ))}
          </fieldset>
        </section>
      ))}
      <section className="panel role-side">
        <h3>{title(counts.at(-1)!)}</h3>
        <fieldset className="role-grid fit-tiles">
          <legend className="sr-only">Curses</legend>
          {CURSES.map((k) => (
            <RoleButton
              key={k.id}
              id={k.id}
              curse
              script={game.script}
              selected={curses.includes(k.id)}
              disabled={!online}
              onSelect={() => save({ roles, curses: toggled(curses, k.id) })}
            />
          ))}
        </fieldset>
      </section>
    </section>
  );
}
