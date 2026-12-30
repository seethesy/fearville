'use client';
// The Storyteller's Seats step: every player in seat order with their role
// and curse, and the tray with those still to place. Drag a role or a curse
// to a player, or tap it and then the player; both work from the keyboard
// too, and Escape lets go. A role placed on a player who has one swaps: a
// role moved from another player goes the other way, and one from the tray
// sends the old one back there (`assignRole`). The tray takes a role or a
// curse back. Curses go on Villagers and are saved as setup picks
// (`saveSetup`, `curse_<id>`). The seat order changes here as on the Lobby
// tab; nobody is removed here.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { curseLabel } from '@/components/curse-mark';
import { CurseWarning } from '@/components/curse-warning';
import {
  PlaceChip,
  ToPlace,
  TRAY,
  placeName,
  type PlaceItem,
} from '@/components/role-assignment-palette';
import {
  TablePlayers,
  isSeat,
  seatPlace,
  type SeatItem,
} from '@/components/table-players';
import { useDragPlace } from '@/hooks/use-drag-place';
import { useSeatOrder } from '@/hooks/use-seat-order';
import { postAction } from '@/hooks/use-live-save';
import { useTableActions } from '@/hooks/use-table-actions';
import {
  CURSE_PICKS,
  curseDef,
  curseKey,
  curseKeys,
  type Curse,
  SECOND_ROLES,
} from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { landOnSeat, mayLand } from './host-ring.tsx';
import { toPlace } from './setup-steps.ts';

type Player = GameView['players'][number];
type Held = PlaceItem | SeatItem;

/** What a phone's fixed parts leave of the page, for a drag near an edge. */
function edges() {
  const dock = document
    .querySelector('.seat-placement .to-place')
    ?.getBoundingClientRect();
  const top = document
    .querySelector('.table-top')
    ?.getBoundingClientRect().bottom;
  const floats = !!dock && dock.top > window.innerHeight / 2;
  return {
    top: Math.max(0, Math.min(top ?? 0, 120)),
    bottom: floats ? dock.top : window.innerHeight,
  };
}

export function LobbySeatGrid({
  game,
  refresh,
  assignSeatRole,
  actionPending,
  socket,
  roleError,
  foot,
}: Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'assignSeatRole'
  | 'actionPending'
  | 'socket'
  | 'roleError'
> & {
  /** The step's foot, which the tray stands on. */
  foot: ReactNode;
}) {
  const actionFetch = useTableActions();
  const order = useSeatOrder({ game, refresh });
  const [held, setHeld] = useState<PlaceItem | null>(null);
  // Why the held chip cannot go on the player tapped last.
  const [refused, setRefused] = useState('');
  // The player whose curse waits for its ack.
  const [cursing, setCursing] = useState('');
  const [error, setError] = useState('');
  // The chip to focus once the placed view arrives.
  const refocus = useRef('');
  const players = game.players.filter((p) => !p.departed);
  const save = game.controls.find((c) => c.action === 'saveSetup');
  const left = toPlace(game);
  const offline = !socket.connected;

  const hold = (item: PlaceItem | null) => {
    setHeld(item);
    setRefused('');
    order.pick('');
  };

  useEffect(() => {
    const key = refocus.current;
    if (!key) return;
    const chip = document.querySelector<HTMLElement>(
      `.seat-placement [data-place-chip="${key}"]`,
    );
    if (chip) {
      chip.focus({ preventScroll: true });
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
      setRefused('');
      document
        .querySelector<HTMLElement>(
          `.seat-placement [data-place-chip="${key}"]`,
        )
        ?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', letGo);
    return () => document.removeEventListener('keydown', letGo);
  }, [held]);

  /**
   * Why a chip can't go on this player, or ''. A curse's reason comes from
   * the server's setup picks.
   */
  function blockOf(item: PlaceItem, p: Player) {
    if (item.kind === 'role') return '';
    const option = save?.fields
      .find((f) => f.key === curseKey(item.id))
      ?.options?.find((o) => o.value === p.id);
    return option?.disabled ? (option.reason ?? 'Curses go on Villagers.') : '';
  }

  /** Puts a curse on a player, or takes it off them ('' for nobody). */
  async function placeCurse(item: PlaceItem, to: string) {
    if (!save) return;
    setCursing(to || item.from);
    setError('');
    // Every curse keeps its holder except the one moved and, on a player who
    // had another curse, that one: it goes where the moved one came from.
    const old = players.find((q) => q.id === to)?.curse;
    const second = (id: string) =>
      players.find((q) => q.id === id)?.fractured ?? '';
    const held = players.flatMap((q) =>
      !q.curse || q.id === to || q.id === item.from
        ? []
        : [{ curse: q.curse, player: q.id, second: second(q.id) }],
    );
    // The Fractured curse keeps its second role wherever it goes.
    if (to)
      held.push({
        curse: item.id as Curse,
        player: to,
        second: second(item.from),
      });
    if (old && item.from)
      held.push({ curse: old, player: item.from, second: second(to) });
    const keys = curseKeys(held.map((h) => h.curse));
    const values = Object.fromEntries([
      ...CURSE_PICKS.map(({ key }) => [key, '']),
      ...SECOND_ROLES.map((key) => [key, '']),
      ...held.map((h, i) => [keys[i], h.player]),
      ...held
        .filter((h) => h.curse === 'fractured')
        .map((h, i) => [SECOND_ROLES[i], h.second]),
    ]);
    try {
      await postAction(
        actionFetch,
        {
          action: 'saveSetup',
          ...values,
          version: game.version,
          phaseToken: save.fields.find((f) => f.key === 'phaseToken')?.value,
        },
        'Could not place the curse.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not place the curse.');
    } finally {
      await refresh();
      setCursing('');
    }
  }

  /** Lands a chip on a player, or back in the tray (''). */
  function place(item: PlaceItem, to: string) {
    if (offline || item.from === to) return;
    hold(null);
    refocus.current = `${item.kind}:${item.id}`;
    if (item.kind === 'curse') void placeCurse(item, to);
    else if (to) void assignSeatRole(to, item.id);
    else void assignSeatRole(item.from, '');
  }

  const { area, ...drag } = useDragPlace<Held>({
    disabled: offline,
    edges,
    accepts: (item, spot) => {
      if (isSeat(item)) return !order.busy && mayLand(game, item.id, spot);
      if (spot === TRAY) return !!item.from;
      const p = players.find((q) => seatPlace(q.id) === spot);
      return !!p && item.from !== p.id && !blockOf(item, p);
    },
    onDrop: (item, spot) => {
      if (isSeat(item)) landOnSeat(order, item.id, spot);
      else place(item, spot === TRAY ? '' : spot.slice(seatPlace('').length));
    },
  });
  // A dragged chip dims the players it cannot go on, as a held one does.
  const dragged = isSeat(drag.dragging) ? null : drag.dragging;
  const inHand = dragged ?? held;

  const busy = (p: Player) =>
    cursing === p.id ||
    actionPending('assignRole', { player: p.id }) !== 'idle';
  const same = (a: PlaceItem | null, b: PlaceItem) =>
    !!a && a.kind === b.kind && a.id === b.id;

  /** A chip: tap to hold it (again to let go), or tap with another held to place that one here. */
  const chip = (item: PlaceItem, p?: Player) => {
    const isHeld = same(held, item);
    // A held chip of the same kind lands on this chip's player, and a held
    // curse on the role of a player who has none.
    const onto =
      p &&
      held &&
      held.from !== p.id &&
      (held.kind === item.kind || (held.kind === 'curse' && !p.curse))
        ? held
        : null;
    const block = onto && p ? blockOf(onto, p) : '';
    const name = placeName(item);
    const curse = item.kind === 'curse' ? curseDef(item.id) : undefined;
    const what = curse ? curseLabel(curse) : name;
    return (
      <PlaceChip
        key={`${item.kind}:${item.id}`}
        item={item}
        held={isHeld}
        target={!!onto && !block}
        blocked={!!block}
        lifted={same(dragged, item)}
        pending={!!p && busy(p)}
        disabled={offline || (!!p && busy(p))}
        drag={drag.source(item)}
        label={
          onto && p
            ? block
              ? `${placeName(onto)} can’t go on ${p.name}: ${block}`
              : `Place ${placeName(onto)} on ${p.name}`
            : `${what}, ${p ? `on ${p.name}` : 'not placed'}`
        }
        onClick={() => {
          if (block) setRefused(block);
          else if (onto && p) place(onto, p.id);
          else hold(isHeld ? null : item);
        }}
      />
    );
  };

  /** Where a role goes on a player without one: a button while a chip is held. */
  const empty = (p: Player) => {
    if (!held || held.from === p.id)
      return <span className="place-empty">No role</span>;
    const block = blockOf(held, p);
    return (
      <button
        type="button"
        className={
          'place-here' +
          (block ? ' is-blocked' : '') +
          (busy(p) ? ' action-pending' : '')
        }
        aria-label={
          block
            ? `${placeName(held)} can’t go on ${p.name}: ${block}`
            : `Place ${placeName(held)} on ${p.name}`
        }
        disabled={offline || busy(p)}
        onClick={() => (block ? setRefused(block) : place(held, p.id))}
      >
        {block ? 'No role' : 'Place here'}
      </button>
    );
  };

  /** Each player's role with the curse under it, and what speaks against it. */
  const slot = (p: Player) => (
    <>
      <span className="place-slot">
        {p.role ? chip({ kind: 'role', id: p.role, from: p.id }, p) : empty(p)}
        {p.curse && chip({ kind: 'curse', id: p.curse, from: p.id }, p)}
      </span>
      <CurseWarning
        warnings={game.curseWarnings}
        curse={p.curse}
        role={p.role}
      />
    </>
  );

  const say =
    refused ||
    (held &&
      (held.kind === 'curse'
        ? `Choose a Villager for the ${placeName(held)} curse.`
        : `Choose a player for the ${placeName(held)}.`)) ||
    '';

  return (
    <div className="seat-placement" ref={area}>
      <section className="panel seat-placement-seats" aria-label="Seats">
        {(roleError || error) && (
          <p className="error" role="alert">
            {roleError || error}
          </p>
        )}
        <TablePlayers
          game={game}
          order={order}
          drag={drag}
          slot={slot}
          rowState={(p) =>
            !inHand || inHand.from === p.id
              ? undefined
              : blockOf(inHand, p)
                ? 'blocked'
                : 'open'
          }
        />
      </section>
      <div className="seat-dock">
        {(left.roles.length > 0 ||
          left.curses.length > 0 ||
          !!held ||
          !!dragged) && (
          <ToPlace
            roles={left.roles}
            curses={left.curses}
            over={drag.over === TRAY}
            say={say}
            chip={(item) => chip(item)}
            takeOff={
              (held?.from || dragged?.from) && (
                <button
                  type="button"
                  className="place-here"
                  aria-label={
                    held
                      ? `Take ${placeName(held)} off ${players.find((p) => p.id === held.from)?.name}`
                      : undefined
                  }
                  onClick={() => held && place(held, '')}
                >
                  Take it back
                </button>
              )
            }
          />
        )}
        {foot}
      </div>
    </div>
  );
}
