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
  CELESTIAL_CURSES,
  CURSES,
  cursesWith,
  keptApart,
  mayRepeat,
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

type RoleSet = { roles: string[]; curses: string[]; together?: boolean };

/** A curse taken in, used once more where the table needs more curses than
 * there are, or taken out. */
const recursed = (curses: string[], id: string, again: boolean) =>
  again || !curses.includes(id)
    ? [...curses, id]
    : curses.filter((other) => other !== id);

const toggled = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];

/** Why two chosen roles are kept apart, with the override that lets the
 * Storyteller play with both. */
function KeptApart({
  reasons,
  together,
  disabled,
  onChange,
}: {
  reasons: string[];
  together: boolean;
  disabled: boolean;
  onChange: (together: boolean) => void;
}) {
  return (
    <div className="kept-apart" aria-live="polite">
      {reasons.length > 0 && (
        <section className="panel" aria-label="Roles kept apart">
          {reasons.map((text) => (
            <p key={text}>{text}</p>
          ))}
          <label className="check-setting">
            <span>Override the rules</span>
            <input
              type="checkbox"
              checked={together}
              disabled={disabled}
              onChange={(e) => onChange(e.target.checked)}
            />
          </label>
        </section>
      )}
    </div>
  );
}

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
      together: game.roleSet?.together,
    },
    send: (set) =>
      postAction(
        actionFetch,
        { action: 'setRoleSet', ...set, version: game.version },
        'Could not save the role set.',
      ),
    refresh,
  });
  const { roles, curses, together } = value;
  const needed = game.roleDistribution;
  // A Celestial brings two more curses, at once as they are tapped.
  const own = game.ownCurses;
  const cursed = cursesWith(own, roles, needed?.townsfolk ?? 0);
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
      needed: cursed,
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
      <KeptApart
        reasons={keptApart(roles)}
        together={!!together}
        disabled={!online}
        onChange={(on) => save({ ...value, together: on })}
      />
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
                  onSelect={() =>
                    save({ ...value, roles: toggled(roles, r.id) })
                  }
                />
              ))}
          </fieldset>
        </section>
      ))}
      <section className="panel role-side">
        <h3>{title(counts.at(-1)!)}</h3>
        {roles.includes('celestial') && (
          <p className="muted">
            {CELESTIAL_CURSES} more curses with the Celestial, never Drunk.
          </p>
        )}
        <fieldset className="role-grid fit-tiles">
          <legend className="sr-only">Curses</legend>
          {CURSES.map((k) => {
            const chosen = curses.includes(k.id);
            const never = k.id === 'drunk' && !own && cursed > 0 && !chosen;
            return (
              <RoleButton
                key={k.id}
                id={k.id}
                curse
                script={game.script}
                selected={chosen}
                times={curses.filter((id) => id === k.id).length}
                disabled={!online}
                blocked={never}
                reason={
                  never
                    ? `The ${CELESTIAL_CURSES} curses a Celestial adds are never Drunk.`
                    : undefined
                }
                onSelect={() =>
                  save({
                    ...value,
                    curses: recursed(
                      curses,
                      k.id,
                      mayRepeat(k.id, curses, own, cursed),
                    ),
                  })
                }
              />
            );
          })}
        </fieldset>
      </section>
    </section>
  );
}
