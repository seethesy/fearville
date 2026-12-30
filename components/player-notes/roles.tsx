'use client';
// The Roles tab: what this player thinks is in play. A filter with counts
// over the script's roles, four across. A tap moves a role through its three
// marks, which the tile itself shows with no symbol on it; the bar at the foot
// names the last one and opens its ability.
import { useState } from 'react';
import { roleTypeLine } from '@/components/bubble-picker-model';
import { FitName, tileRoom } from '@/components/fit-name';
import { RoleIcon } from '@/components/role-icon';
import { RoleTipsList } from '@/components/role-tips';
import { RoleAbility, useRoleName } from '@/components/role-text';
import { Sheet } from '@/components/ui/sheet';
import { inRoleOrder } from '@/lib/game/role-order';
import { rolesWith } from '@/lib/game/types';
import type { Notebook } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { TEAM_NAMES, TEAM_ORDER } from '@/lib/game/types/setup';

/** A mark's stored value, its look and its word, as the filter lists them. */
const MARKS = [
  { value: 2, look: 'in', label: 'In play' },
  { value: 1, look: 'possible', label: 'Possible' },
  { value: 0, look: 'out', label: 'Ruled out' },
] as const;
/** Every role starts as possible. */
const markOf = (notes: Notebook, role: string) => notes.roles[role] ?? 1;
const lookOf = (value: number) => MARKS.find((m) => m.value === value)!;

export function NotesRoles({
  game,
  notes,
  ready,
  update,
}: {
  game: GameView;
  notes: Notebook;
  ready: boolean;
  update: (next: Notebook) => void;
}) {
  // A role of their own or one they marked stays listed, also when the script
  // deals it no more.
  const roles = inRoleOrder(
    rolesWith(game.script, [
      ...game.formerRoles,
      game.character?.id,
      ...Object.keys(notes.roles),
    ]),
    (r) => r.id,
  );
  const nameOf = useRoleName();
  const [filter, setFilter] = useState<number[]>([]);
  // Roles marked since the filter was last changed: they stay in sight, so
  // a tile never leaves from under the finger.
  const [touched, setTouched] = useState<string[]>([]);
  const [last, setLast] = useState('');
  const [reading, setReading] = useState(false);
  const mark = (id: string, value: number) => {
    setTouched((old) => (old.includes(id) ? old : [...old, id]));
    update({ ...notes, roles: { ...notes.roles, [id]: value } });
  };
  const shown = roles.filter(
    (r) =>
      !filter.length ||
      filter.includes(markOf(notes, r.id)) ||
      touched.includes(r.id),
  );
  const current = roles.find((r) => r.id === last);
  return (
    <div
      className="notes-roles"
      style={tileRoom(roles.map((r) => nameOf(r.id, r.name)))}
    >
      <h2 className="sr-only">Roles</h2>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A row of buttons, not form fields. */}
      <div className="notes-filter" role="group" aria-label="Show roles">
        {MARKS.map(({ value, look, label }) => (
          <button
            key={value}
            type="button"
            className="chip"
            data-mark={look}
            aria-pressed={filter.includes(value)}
            onClick={() => {
              setTouched([]);
              setFilter((old) =>
                old.includes(value)
                  ? old.filter((v) => v !== value)
                  : [...old, value],
              );
            }}
          >
            <span>{label}</span>{' '}
            <b className="figure">
              {roles.filter((r) => markOf(notes, r.id) === value).length}
            </b>
          </button>
        ))}
      </div>
      {TEAM_ORDER.map((team) => {
        const listed = shown.filter((r) => r.team === team);
        return (
          listed.length > 0 && (
            <section key={team} data-team={team}>
              <h3>{TEAM_NAMES[team]}</h3>
              <div className="role-tiles fit-tiles is-four">
                {listed.map((r) => {
                  const { value, look, label } = lookOf(markOf(notes, r.id));
                  const name = nameOf(r.id, r.name);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      className="role-tile fit-box notched"
                      data-mark={look}
                      disabled={!ready}
                      aria-label={`${name}: ${label}. Change status`}
                      onFocus={() => setLast(r.id)}
                      onClick={() => {
                        setLast(r.id);
                        mark(r.id, (value + 1) % 3);
                      }}
                    >
                      <RoleIcon role={r.id} tone="team" />
                      <FitName name={name} className="role-tile-name" />
                    </button>
                  );
                })}
              </div>
            </section>
          )
        );
      })}
      {!shown.length && <p className="notes-none">No role has this mark.</p>}
      {current && (
        <div className="panel notes-last-role">
          <p>
            <strong>{nameOf(current.id, current.name)}</strong>
            <span>{lookOf(markOf(notes, current.id)).label}</span>
          </p>
          <button
            type="button"
            className="secondary button-small"
            aria-haspopup="dialog"
            onClick={() => setReading(true)}
          >
            Read ability
          </button>
        </div>
      )}
      {current && (
        <Sheet
          open={reading}
          onOpenChange={setReading}
          title={nameOf(current.id, current.name)}
          lead={
            <span className="notes-role-lead">
              <RoleIcon role={current.id} tone="team" />
            </span>
          }
          footer={
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A row of buttons, not form fields.
            <div className="notes-filter" role="group" aria-label="Your mark">
              {MARKS.map(({ value, look, label }) => (
                <button
                  key={value}
                  type="button"
                  className="chip"
                  data-mark={look}
                  aria-pressed={markOf(notes, current.id) === value}
                  onClick={() => mark(current.id, value)}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        >
          <div className="notes-role-about">
            <p className="muted">{roleTypeLine(current.id)}</p>
            <p>
              <RoleAbility id={current.id} fallback={current.description} />
            </p>
            <RoleTipsList id={current.id} script={game.script} />
          </div>
        </Sheet>
      )}
    </div>
  );
}
