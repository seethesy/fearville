'use client';
// The Storyteller's Seats step: the To place card with the role set's roles
// and curses that no seat holds, and every seat in seat order with its role
// and curse. Tap a role or curse and then a seat's Place button (or the
// chip already on that seat), or drag it onto a seat; both work from the
// keyboard too, and Escape lets go. A role placed on a seat that has one
// swaps: a role moved from another seat takes that seat's role with it, and
// one from To place sends the old one back there (`assignRole`). Curses go
// on Villagers and are saved as setup picks (`saveSetup`, `curse_<id>`). The
// seat order changes here as on the Lobby tab; nobody is removed here.
import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  PLACE_DRAG,
  PlaceChip,
  ToPlace,
  placeName,
  type PlaceItem,
} from '@/components/role-assignment-palette';
import { TablePlayers, type RowDrop } from '@/components/table-players';
import { useTableActions } from '@/hooks/use-table-actions';
import { CURSES } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';

type Player = GameView['players'][number];

export function LobbySeatGrid({
  game,
  refresh,
  assignSeatRole,
  actionPending,
  socket,
  roleError,
}: Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'assignSeatRole'
  | 'actionPending'
  | 'socket'
  | 'roleError'
>) {
  const actionFetch = useTableActions();
  const [held, setHeld] = useState<PlaceItem | null>(null);
  const [over, setOver] = useState('');
  // The seat whose curse waits for its ack.
  const [cursing, setCursing] = useState('');
  const [error, setError] = useState('');
  // The chip to focus once the placed view arrives.
  const refocus = useRef('');
  const players = game.players.filter((p) => !p.departed);
  const set = game.roleSet;
  const save = game.controls.find((c) => c.action === 'saveSetup');
  const roleOn = new Set<string>(players.flatMap((p) => p.role || []));
  const curseOn = new Set<string>(players.flatMap((p) => p.curse || []));
  const roles = (set?.roles ?? []).filter((id) => !roleOn.has(id));
  const curses = (set?.curses ?? []).filter((id) => !curseOn.has(id));
  const offline = !socket.connected;

  useEffect(() => {
    const key = refocus.current;
    if (!key) return;
    const chip = document.querySelector<HTMLElement>(
      `.seat-placement [data-place-chip="${key}"]`,
    );
    if (chip) {
      chip.focus();
      refocus.current = '';
    }
  }, [game]);

  // Escape lets go of the held chip; focus returns to it.
  useEffect(() => {
    if (!held) return;
    const key = `${held.kind}:${held.id}`;
    const letGo = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setHeld(null);
      document
        .querySelector<HTMLElement>(
          `.seat-placement [data-place-chip="${key}"]`,
        )
        ?.focus();
    };
    document.addEventListener('keydown', letGo);
    return () => document.removeEventListener('keydown', letGo);
  }, [held]);

  /**
   * Why the held chip can't go on this seat ('x' when the seat is where it
   * came from), or ''. A curse's reason comes from the server's setup picks.
   */
  function blockOf(item: PlaceItem, p: Player) {
    if (item.from === p.id) return 'x';
    if (item.kind === 'role') return '';
    const option = save?.fields
      .find((f) => f.key === 'curse_' + item.id)
      ?.options?.find((o) => o.value === p.id);
    return option?.disabled ? (option.reason ?? 'Curses go on Villagers.') : '';
  }

  async function placeCurse(item: PlaceItem, p: Player) {
    if (!save) return;
    setCursing(p.id);
    setError('');
    // Every curse keeps its holder except the one moved and, on a seat that
    // had another curse, that one: it goes where the moved one came from.
    const values: Record<string, string> = Object.fromEntries(
      CURSES.map((k) => [
        'curse_' + k.id,
        players.find((q) => q.curse === k.id)?.id ?? '',
      ]),
    );
    values['curse_' + item.id] = p.id;
    if (p.curse && p.curse !== item.id) values['curse_' + p.curse] = item.from;
    try {
      const response = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'saveSetup',
          ...values,
          // The Fractured curse keeps its second role wherever it goes.
          fracturedRole:
            players.find((q) => q.curse === 'fractured')?.fractured ?? '',
          version: game.version,
          phaseToken: save.fields.find((f) => f.key === 'phaseToken')?.value,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw Error(data.error || 'Could not place the curse.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not place the curse.');
    } finally {
      await refresh();
      setCursing('');
    }
  }

  function place(item: PlaceItem, p: Player) {
    if (offline || blockOf(item, p)) return;
    setHeld(null);
    setOver('');
    refocus.current = `${item.kind}:${item.id}`;
    if (item.kind === 'role') void assignSeatRole(p.id, item.id);
    else void placeCurse(item, p);
  }

  const busy = (p: Player) =>
    cursing === p.id ||
    actionPending('assignRole', { player: p.id }) !== 'idle';
  const same = (a: PlaceItem | null, b: PlaceItem) =>
    !!a && a.kind === b.kind && a.id === b.id;

  // The chip being dragged. The page keeps its layout during a drag (only
  // the seat under the pointer is outlined), so nothing moves under it.
  const dragged = useRef<PlaceItem | null>(null);
  function dragStart(event: DragEvent<HTMLButtonElement>, item: PlaceItem) {
    if (offline) return event.preventDefault();
    event.dataTransfer.setData(PLACE_DRAG, JSON.stringify(item));
    event.dataTransfer.effectAllowed = 'move';
    dragged.current = item;
  }
  const dragEnd = () => {
    dragged.current = null;
    setOver('');
  };

  /** A chip: tap to hold it (again to let go), or tap with another held to place that one here. */
  const chip = (item: PlaceItem, p?: Player) => {
    const isHeld = same(held, item);
    // A held chip of the same kind lands on this chip's seat.
    const onto = p && held && held.kind === item.kind && !isHeld ? held : null;
    const blocked = !!onto && !!p && !!blockOf(onto, p);
    const name = placeName(item);
    const what = item.kind === 'curse' ? `${name} curse` : name;
    return (
      <PlaceChip
        key={`${item.kind}:${item.id}`}
        item={item}
        held={isHeld}
        target={!!onto && !blocked}
        pending={!!p && busy(p)}
        disabled={offline || (!!p && busy(p)) || blocked}
        label={
          onto && p && !blocked
            ? `Place ${placeName(onto)} on ${p.name}`
            : `${what}, ${p ? `on ${p.name}` : 'not placed'}`
        }
        onClick={() => {
          if (onto && p) place(onto, p);
          else setHeld(isHeld ? null : item);
        }}
        onDragStart={(event) => dragStart(event, item)}
        onDragEnd={dragEnd}
      />
    );
  };

  /** Each seat's role and curse, or the Place button for the held one. */
  const slot = (p: Player) => {
    const block = held ? blockOf(held, p) : 'x';
    const placing =
      held && !block && (held.kind === 'role' ? !p.role : !p.curse)
        ? held
        : null;
    return (
      <span className="place-slot">
        {p.role ? (
          chip({ kind: 'role', id: p.role, from: p.id }, p)
        ) : placing?.kind !== 'role' ? (
          <span className="place-empty">No role</span>
        ) : null}
        {p.curse && chip({ kind: 'curse', id: p.curse, from: p.id }, p)}
        {placing && (
          <button
            type="button"
            className={'place-here' + (busy(p) ? ' action-pending' : '')}
            aria-label={`Place ${placeName(placing)} on ${p.name}`}
            disabled={offline || busy(p)}
            onClick={() => place(placing, p)}
          >
            Place {placeName(placing)}
          </button>
        )}
        {block && block !== 'x' && <span className="sr-only">{block}</span>}
      </span>
    );
  };

  const rowDrop = (p: Player): RowDrop => {
    const block = held ? blockOf(held, p) : '';
    return {
      className:
        (over === p.id ? 'is-over' : '') +
        (held && block && block !== 'x' ? ' is-blocked' : ''),
      onDragOver: (event) => {
        if (!event.dataTransfer.types.includes(PLACE_DRAG)) return;
        if (dragged.current && blockOf(dragged.current, p)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (over !== p.id) setOver(p.id);
      },
      onDragLeave: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setOver((current) => (current === p.id ? '' : current));
      },
      onDrop: (event) => {
        const raw = event.dataTransfer.getData(PLACE_DRAG);
        if (!raw) return;
        event.preventDefault();
        setOver('');
        place(JSON.parse(raw) as PlaceItem, p);
      },
    };
  };

  const hint = held
    ? held.kind === 'curse'
      ? `Choose a Villager’s seat for the ${placeName(held)} curse, or tap it again to let go.`
      : `Choose a seat for the ${placeName(held)}, or tap it again to let go.`
    : undefined;

  return (
    <div className="seat-placement">
      <ToPlace
        roles={roles}
        curses={curses}
        placedRoles={(set?.roles ?? []).length - roles.length}
        placedCurses={(set?.curses ?? []).length - curses.length}
        hasSet={!!set}
        chip={(item) => chip(item)}
      />
      <section className="panel seat-placement-seats" aria-label="Seats">
        {(roleError || error) && (
          <p className="error" role="alert">
            {roleError || error}
          </p>
        )}
        <TablePlayers
          game={game}
          refresh={refresh}
          mode="order"
          slot={slot}
          rowDrop={rowDrop}
          hint={hint}
        />
      </section>
    </div>
  );
}
