'use client';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { LoaderCircle, Lock, LockOpen } from 'lucide-react';
import { BubblePicker } from '@/components/bubble-picker';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { GameView } from '@/lib/game/view';
import type {
  DirectoryHouse,
  DirectorySeat,
  HouseDoor,
} from '@/lib/game/online';
import { nameList, useHouseAction } from './house-actions.ts';
import { InvitationDialog } from './house-requests.tsx';
import { directoryNotice } from './status.ts';

/** What a door offers the viewer, and why it offers nothing. */
const DOORS: Record<
  Exclude<HouseDoor, 'inside' | 'held' | 'invited'>,
  { label: string; action?: 'enterHouse' | 'knockAtHouse'; reason?: string }
> = {
  enter: { label: 'Enter', action: 'enterHouse' },
  knock: { label: 'Knock', action: 'knockAtHouse' },
  knocked: {
    label: 'Knock',
    reason: 'You knocked. Wait for the owner’s answer.',
  },
  wait: {
    label: 'Knock',
    reason: 'Your knock was declined. You can knock again in a minute.',
  },
  barred: {
    label: 'Enter',
    reason:
      'The owner sent you back to the Village Square. You need an invitation to return.',
  },
};

/** A button that keeps its pressed look, with a spinner, while it waits. */
export function ActionButton({
  pending,
  children,
  className = 'secondary',
  ...props
}: {
  pending: boolean;
  children: ReactNode;
  className?: string;
} & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      {...props}
      className={className + (pending ? ' action-pending' : '')}
      aria-busy={pending || undefined}
    >
      {pending && (
        <LoaderCircle className="action-spinner" aria-hidden="true" />
      )}
      {children}
    </button>
  );
}

function LockChip({ locked }: { locked: boolean }) {
  const Icon = locked ? Lock : LockOpen;
  return (
    <span className="status-chip house-lock">
      <Icon aria-hidden="true" />
      {locked ? 'Locked' : 'Unlocked'}
    </span>
  );
}

/** An occupant's name with what the directory knows about them. */
const personName = (o: DirectoryHouse['occupants'][number]) =>
  o.name +
  (o.storyteller ? ' (Storyteller)' : '') +
  (o.connected ? '' : ' (disconnected)');

/** The owner picks one or several players to invite. */
function InviteDialog({
  open,
  onClose,
  house,
  connected,
}: {
  open: boolean;
  onClose: () => void;
  house: DirectoryHouse;
  connected: boolean;
}) {
  const { run, pending, error } = useHouseAction();
  const [picked, setPicked] = useState<string[]>([]);
  const options = (house.guests ?? []).map((guest) => ({
    value: guest.id,
    label: guest.name,
    ...(guest.reason ? { disabled: true, reason: guest.reason } : {}),
  }));
  // A player who can no longer be asked drops out of the pick.
  const chosen = picked.filter((id) =>
    options.some((o) => o.value === id && !o.disabled),
  );
  const busy = !!pending || !connected;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="action-dialog">
        <DialogHeader>
          <DialogTitle>Invite players</DialogTitle>
          <DialogDescription>
            Each player sees that you invite them, your house and who is inside,
            then accepts or declines. Nobody is moved for them. An invitation
            lasts 30 seconds.
          </DialogDescription>
        </DialogHeader>
        {options.length ? (
          <BubblePicker
            label="Players to invite"
            kind="plain"
            options={options}
            value=""
            values={chosen}
            disabled={busy}
            onChange={(id) =>
              setPicked(
                chosen.includes(id)
                  ? chosen.filter((p) => p !== id)
                  : [...chosen, id],
              )
            }
          />
        ) : (
          <p className="muted">Nobody else is at the table.</p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <ActionButton
            className="primary"
            pending={!!pending}
            disabled={busy || !chosen.length}
            onClick={async () => {
              const sent = await run({
                action: 'inviteToHouse',
                players: chosen,
              });
              if (sent === null) return;
              setPicked([]);
              onClose();
            }}
          >
            {chosen.length > 1 ? 'Send invitations' : 'Send invitation'}
          </ActionButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The house directory of an Online Play table during Discovery, inside the
 * Village Square pane: where the viewer is, with Leave; their own house's
 * door if they hold it; every other house with Enter or Knock; and who is
 * in the Square. `session` is the open connection, which a visit belongs to:
 * a place held after a lost connection, or a visit on another tab, shows
 * **Continue here** instead of the house's controls. The Storyteller has
 * **Close house** on every house, behind a confirmation; while the
 * Storyteller has called everyone to the Square the directory says so and
 * offers no house.
 */
export function Houses({
  game,
  session,
  connected,
  onReportConduct,
}: {
  game: GameView;
  session?: string;
  connected: boolean;
  /** Open a written report about one seat's conduct. */
  onReportConduct?: (seat: string) => void;
}) {
  const { run, pending, error } = useHouseAction();
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<DirectorySeat | null>(null);
  const [closing, setClosing] = useState<DirectoryHouse | null>(null);
  const [answering, setAnswering] = useState('');
  const [dismissed, setDismissed] = useState('');
  const reasons = useId();
  const online = game.online;
  const directory = online?.directory;
  if (!online || !directory) return null;
  const here = directory.houses.find(
    (h) => h.door === 'inside' || h.door === 'held',
  );
  const others = directory.houses.filter((h) => h !== here);
  // A visit belongs to one connection: this one, or another of the seat's.
  const live = !!online.visit && online.visit.session === session;
  // The seat's connection to the house was lost: its place is held.
  const held = here?.door === 'held';
  const owner = here?.owner.id === game.me;
  const away =
    here && !owner && here.occupants.find((o) => o.id === here.owner.id);
  const busy = !!pending || !connected;
  const place = here ? (owner ? 'your house' : here.name) : '';
  const handedKey = here?.handed ? `${here.id}:${here.owner.id}` : '';
  // The Storyteller's hand in the directory: a recall, or a closed house.
  const notice = directoryNotice(online, game.me, game.host);
  const recalled = !!directory.recalled;
  const dialogOpen = !!removing || !!closing;
  return (
    <section className="houses" aria-labelledby="houses-title">
      <div className="houses-head">
        <h3 id="houses-title">Houses</h3>
        {!game.host && !owner && (
          <ActionButton
            pending={pending === 'own'}
            disabled={busy || recalled}
            aria-describedby={recalled ? reasons + 'notice' : undefined}
            onClick={() => void run({ action: 'enterOwnHouse' }, 'own')}
          >
            Enter my house
          </ActionButton>
        )}
      </div>
      <p className="hint" id={reasons + 'notice'}>
        <output>
          {!here
            ? notice || 'You are in the Village Square.'
            : live
              ? `You are in ${place}.`
              : !session
                ? `Reconnecting to ${place}… After a lost connection your place is held for 30 seconds.`
                : held
                  ? `Your connection to ${place} was lost. Your place is held for 30 seconds, and nothing said there reaches you until you return.`
                  : `You are in ${place} on another tab or device. Nothing said there reaches this one.`}
          {game.host &&
            !recalled &&
            ' You can enter any house, locked or not. Everyone inside sees you there.'}
        </output>
      </p>
      {error && !dialogOpen && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {here && (
        <div className="house-room">
          <div className="house-row-head">
            <strong className="house-name">{here.name}</strong>
            <LockChip locked={here.locked} />
          </div>
          {here.handed && dismissed !== handedKey && (
            <div className="notice" aria-live="polite">
              <span>
                {here.handed.name} left.{' '}
                {owner
                  ? 'This house is yours now: you hold its door.'
                  : `This is now ${here.name}.`}
              </span>
              <button
                onClick={() => setDismissed(handedKey)}
                aria-label="Dismiss update"
              >
                Dismiss
              </button>
            </div>
          )}
          <ul className="house-occupants" aria-label={`In ${here.name}`}>
            {here.occupants.map((o) => (
              <li key={o.id}>
                <span className="house-person">
                  {personName(o)}
                  {o.id === game.me && ' (you)'}
                  {o.id === here.owner.id && <small> Owner</small>}
                </span>
                {owner && live && o.id !== game.me && !o.storyteller && (
                  <button
                    type="button"
                    className="row-action"
                    disabled={busy}
                    aria-label={`Send ${o.name} to the Village Square`}
                    aria-haspopup="dialog"
                    onClick={() => setRemoving(o)}
                  >
                    Send to Square
                  </button>
                )}
                {onReportConduct && o.id !== game.me && (
                  <button
                    type="button"
                    className="row-action"
                    aria-label={`Report ${o.name}’s conduct`}
                    aria-haspopup="dialog"
                    onClick={() => onReportConduct(o.id)}
                  >
                    Report
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="house-actions">
            {!live && (
              <ActionButton
                pending={pending === 'here'}
                disabled={busy}
                onClick={() =>
                  void run(
                    held
                      ? { action: 'returnToHouse' }
                      : { action: 'enterHouse', house: here.id },
                    'here',
                  )
                }
              >
                Continue here
              </ActionButton>
            )}
            {owner && live && (
              <>
                <ActionButton
                  pending={pending === 'lock'}
                  disabled={busy}
                  onClick={() =>
                    void run(
                      { action: 'lockHouse', locked: !here.locked },
                      'lock',
                    )
                  }
                >
                  {here.locked ? 'Unlock the door' : 'Lock the door'}
                </ActionButton>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  aria-haspopup="dialog"
                  onClick={() => setInviting(true)}
                >
                  Invite players
                </button>
              </>
            )}
            <ActionButton
              pending={pending === 'leave'}
              disabled={busy}
              onClick={() => void run({ action: 'leaveHouse' }, 'leave')}
            >
              Leave house
            </ActionButton>
            {game.host && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                aria-haspopup="dialog"
                onClick={() => setClosing(here)}
              >
                Close this house
              </button>
            )}
          </div>
          {owner && (
            <p className="hint">
              When you leave, the house passes to the player who has been inside
              longest, or closes if no player is.
            </p>
          )}
          {away && !away.connected && (
            <p className="hint">
              {away.name} lost their connection. The house is held for them for
              30 seconds. If they are not back by then, it passes to the player
              who has been inside longest.
            </p>
          )}
        </div>
      )}
      {others.length > 0 ? (
        <ul className="house-list">
          {others.map((house) => {
            const door =
              house.door === 'inside' ||
              house.door === 'held' ||
              house.door === 'invited'
                ? null
                : DOORS[house.door];
            const reason = reasons + house.id;
            return (
              <li key={house.id} className="house-row">
                <div className="house-row-head">
                  <strong className="house-name">{house.name}</strong>
                  <LockChip locked={house.locked} />
                  {house.door === 'invited' && (
                    <button
                      type="button"
                      className="secondary"
                      aria-haspopup="dialog"
                      aria-label={`Answer the invitation to ${house.name}`}
                      onClick={() =>
                        setAnswering(
                          directory.invitations.find(
                            (i) => i.house === house.id,
                          )?.id ?? '',
                        )
                      }
                    >
                      Answer invitation
                    </button>
                  )}
                  {door && (
                    <ActionButton
                      pending={pending === house.id}
                      disabled={busy || !door.action}
                      aria-label={`${door.label === 'Knock' ? 'Knock at' : 'Enter'} ${house.name}`}
                      aria-describedby={door.reason ? reason : undefined}
                      onClick={() =>
                        door.action &&
                        void run(
                          { action: door.action, house: house.id },
                          house.id,
                        )
                      }
                    >
                      {door.label}
                    </ActionButton>
                  )}
                  {game.host && (
                    <button
                      type="button"
                      className="row-action"
                      disabled={busy}
                      aria-haspopup="dialog"
                      aria-label={`Close ${house.name}`}
                      onClick={() => setClosing(house)}
                    >
                      Close house
                    </button>
                  )}
                </div>
                <p className="house-people">
                  {nameList(house.occupants.map(personName))}
                </p>
                {door?.reason && (
                  <p id={reason} className="option-reason">
                    {door.reason}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        !here && (
          <p className="muted">
            No house is open.
            {!game.host &&
              !recalled &&
              ' Enter yours to start one: it opens locked.'}
          </p>
        )
      )}
      <p className="house-people">
        <strong>In the Village Square:</strong>{' '}
        {directory.square.length
          ? nameList(
              directory.square.map(
                (s) => s.name + (s.id === 'host' ? ' (Storyteller)' : ''),
              ),
            )
          : 'nobody'}
      </p>
      {here && owner && (
        <InviteDialog
          open={inviting}
          onClose={() => setInviting(false)}
          house={here}
          connected={connected}
        />
      )}
      <InvitationDialog
        game={game}
        invitation={directory.invitations.find((i) => i.id === answering)}
        onClose={() => setAnswering('')}
        connected={connected}
      />
      <AlertDialog
        open={!!removing}
        onOpenChange={(next) => {
          if (!next && !pending) setRemoving(null);
        }}
      >
        <AlertDialogContent className="action-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Send {removing?.name} to the Village Square?
            </AlertDialogTitle>
            <AlertDialogDescription>
              They leave your house now and need a new invitation to come back,
              also while the door is unlocked.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!pending}>Cancel</AlertDialogCancel>
            <ActionButton
              className="danger"
              pending={pending === 'remove'}
              disabled={busy}
              onClick={async () => {
                if (!removing) return;
                const sent = await run(
                  { action: 'sendToSquare', player: removing.id },
                  'remove',
                );
                if (sent !== null) setRemoving(null);
              }}
            >
              Send to Square
            </ActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={!!closing}
        onOpenChange={(next) => {
          if (!next && !pending) setClosing(null);
        }}
      >
        <AlertDialogContent className="action-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Close {closing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Everyone inside returns to the Village Square now and is told that
              you closed the house. The invitations and knocks at its door end.
              Other houses are not affected, and {closing?.owner.name} can open
              a house again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!pending}>Cancel</AlertDialogCancel>
            <ActionButton
              className="danger"
              pending={pending === 'close'}
              disabled={busy}
              onClick={async () => {
                if (!closing) return;
                const sent = await run(
                  {
                    action: 'closeHouse',
                    house: closing.id,
                    transcript: online.transcript,
                  },
                  'close',
                );
                if (sent !== null) setClosing(null);
              }}
            >
              Close house
            </ActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
