'use client';
// The Storyteller's Lobby tab: the seats round the fire, the way to the
// first night (four setup steps and the start), how the table plays, and
// everyone at it.
import { useId, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { GlossaryText } from '@/components/glossary-text';
import { ActionLabel } from '@/components/action-label';
import { InviteFriends } from '@/components/social/invite-friends';
import { RemovePlayer } from '@/components/remove-player';
import { AvatarPicker } from '@/components/avatar-picker';
import { StorytellerFace } from '@/components/storyteller-face';
import { TableMembership } from '@/components/table-membership';
import { TablePlayers, type SeatItem } from '@/components/table-players';
import { ThisTable } from '@/components/this-table';
import { Sheet } from '@/components/ui/sheet';
import { useDragPlace } from '@/hooks/use-drag-place';
import { useSeatOrder } from '@/hooks/use-seat-order';
import { seatedText } from '@/lib/game/seat-order';
import { cn } from '@/lib/utils';
import { type TableContext } from './display.tsx';
import { HostRing, landOnSeat, mayLand } from './host-ring.tsx';
import { SetupLanterns } from './setup-lanterns.tsx';
import { stepLines } from './setup-steps.ts';
import { useRingAtFire } from './use-ring-at-fire.ts';

// Sandbox seat controls: secondary actions with the players.
const DUMMY_ACTIONS = ['addDummy', 'removeDummy'];
// Controls that live in the setup steps, or in this tab's own parts.
const STEP_ACTIONS = [
  'setScript',
  'setRoleDistribution',
  'resetRoleDistribution',
  'saveSetup',
  'start',
];
/** The start command alone: the setup picks are saved in the Setup step. */
const START = { confirmSetup: true };

export function HostLobby({
  game,
  core,
  refresh,
  button,
  flash,
  submit,
  controlPending,
  socket,
  openSetupStep,
}: Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'core'
  | 'button'
  | 'flash'
  | 'submit'
  | 'controlPending'
  | 'socket'
  | 'openSetupStep'
>) {
  const titleId = useId();
  const table = useRef<HTMLElement>(null);
  useRingAtFire(table);
  const order = useSeatOrder({ game, refresh });
  const { area, ...drag } = useDragPlace<SeatItem>({
    onDrop: (item, place) => landOnSeat(order, item.id, place),
    accepts: (item, place) => mayLand(game, item.id, place),
    disabled: !order.able || order.busy,
  });
  const [leaving, setLeaving] = useState('');
  const removing = game.players.find((p) => p.id === leaving) ?? null;
  const addDummy = core.find((c) => c.action === 'addDummy');
  const start = core.find((c) => c.action === 'start');
  const other = core.filter(
    (c) =>
      !STEP_ACTIONS.includes(c.action) && !DUMMY_ACTIONS.includes(c.action),
  );
  return (
    <div className="host-lobby" ref={area}>
      <section
        ref={table}
        className="lobby-table lobby-fire"
        aria-label="The table"
        data-tutorial="host-players"
      >
        <HostRing
          game={game}
          order={order}
          drag={drag}
          onRemove={(p) => setLeaving(p.id)}
        />
      </section>
      <PathToNight
        {...{ game, start, flash, submit, controlPending, socket }}
        openSetupStep={openSetupStep}
      >
        {other.length > 0 && (
          <div className="actions">{other.map((c) => button(c))}</div>
        )}
      </PathToNight>
      <ThisTable {...{ game, refresh }} heading />
      <section className="panel players-panel" aria-labelledby={titleId}>
        <div className="players-heading">
          <h2 id={titleId}>Players</h2>
          <span className="players-count">{seatedText(game.players)}</span>
        </div>
        <TablePlayers
          game={game}
          order={order}
          drag={drag}
          onRemove={(p) => setLeaving(p.id)}
        />
        {addDummy && <div className="actions">{button(addDummy)}</div>}
        {!game.sandboxHost && (
          <div className="players-invite" data-tutorial="invite-friends">
            <InviteFriends code={game.code} />
          </div>
        )}
      </section>
      <HostSeat game={game} refresh={refresh} />
      <RemovePlayer
        game={game}
        player={removing}
        onClose={() => setLeaving('')}
        refresh={refresh}
      />
    </div>
  );
}

/**
 * The way to the first night: a lantern for each setup step, a line for each
 * one still dark, and the start. The start waits for the first line.
 */
function PathToNight({
  game,
  start,
  flash,
  submit,
  controlPending,
  socket,
  openSetupStep,
  children,
}: Pick<
  TableContext,
  'game' | 'flash' | 'submit' | 'controlPending' | 'socket' | 'openSetupStep'
> & {
  start: TableContext['core'][number] | undefined;
  children: React.ReactNode;
}) {
  const id = useId();
  const lines = stepLines(game);
  const blocked = lines.length > 0;
  const pending = start ? controlPending(start, START) : 'idle';
  return (
    <section
      className={cn('panel setup-path', flash && 'rite-flash')}
      aria-labelledby={id}
      data-tutorial="flow-panel"
    >
      <h2 id={id}>Before the first night</h2>
      <SetupLanterns game={game} onStep={openSetupStep} />
      {blocked && (
        <ul className="setup-lines" aria-label="Left to do">
          {lines.map(({ step, label, text }, i) => (
            <li key={step} id={i ? undefined : `${id}-first`}>
              <b>{label}</b> <GlossaryText text={text} />
            </li>
          ))}
        </ul>
      )}
      {start && (
        <div className="actions" data-tutorial="flow-actions">
          <button
            type="button"
            className={cn('primary', pending === 'sending' && 'action-pending')}
            disabled={blocked || !socket.connected || pending !== 'idle'}
            aria-describedby={blocked ? `${id}-first` : undefined}
            aria-busy={pending === 'sending' || undefined}
            onClick={() => void submit(start, START)}
          >
            <ActionLabel state={pending}>{start.title}</ActionLabel>
          </button>
        </div>
      )}
      {children}
    </section>
  );
}

/** The Storyteller as the players see them, with their name and picture to change. */
function HostSeat({ game, refresh }: Pick<TableContext, 'game' | 'refresh'>) {
  const [open, setOpen] = useState(false);
  return (
    <section className="panel host-seat" aria-label="Storyteller">
      <StorytellerFace
        name={game.hostName}
        avatar={game.hostAvatar}
        backdrop={game.hostBackdrop}
      />
      <button
        type="button"
        className="icon-button"
        aria-label="Change your name or picture"
        onClick={() => setOpen(true)}
      >
        <Pencil aria-hidden="true" />
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="Your name and picture">
        <TableMembership
          key={game.code + game.hostName}
          game={game}
          refresh={refresh}
          cosmetic
        />
        <AvatarPicker
          game={game}
          refresh={refresh}
          onSaved={() => setOpen(false)}
        />
      </Sheet>
    </section>
  );
}
