'use client';
import { useState, type ReactNode } from 'react';
import { Check, LoaderCircle, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { GameView } from '@/lib/game/view';
import type { HouseDirectory } from '@/lib/game/online';
import { nameList, useHouseAction } from './house-actions.ts';
import { useHouseReturn } from './house-return.ts';
import { answerableKnocks } from './status.ts';

type Invitation = HouseDirectory['invitations'][number];
type Knock = HouseDirectory['knocks'][number];

/** Who is inside a house, as a sentence. */
function insideNow(house: HouseDirectory['houses'][number]) {
  return `Inside now: ${nameList(house.occupants.map((o) => o.name))}.`;
}

/**
 * A request's answer: No on the left, Yes on the right, each named by what
 * it does. Nothing happens until one is pressed.
 */
function AnswerDialog({
  open,
  onClose,
  title,
  children,
  no,
  yes,
  answer,
  error,
  connected,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  no: string;
  yes: string;
  /** Resolves true once the server took the answer. */
  answer: (accept: boolean) => Promise<boolean>;
  /** Why the server refused the answer. */
  error: string;
  connected: boolean;
}) {
  const [sending, setSending] = useState<'' | 'no' | 'yes'>('');
  const send = async (accept: boolean) => {
    setSending(accept ? 'yes' : 'no');
    try {
      if (await answer(accept)) onClose();
    } finally {
      setSending('');
    }
  };
  const busy = !!sending || !connected;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="action-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{children}</DialogDescription>
        </DialogHeader>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="confirmation-actions house-answer">
          <button
            type="button"
            className={
              'confirmation-no' + (sending === 'no' ? ' action-pending' : '')
            }
            aria-busy={sending === 'no' || undefined}
            disabled={busy}
            onClick={() => void send(false)}
          >
            {sending === 'no' ? (
              <LoaderCircle className="action-spinner" aria-hidden="true" />
            ) : (
              <X aria-hidden="true" />
            )}
            {no}
          </button>
          <button
            type="button"
            className={
              'confirmation-yes' + (sending === 'yes' ? ' action-pending' : '')
            }
            aria-busy={sending === 'yes' || undefined}
            disabled={busy}
            onClick={() => void send(true)}
          >
            {sending === 'yes' ? (
              <LoaderCircle className="action-spinner" aria-hidden="true" />
            ) : (
              <Check aria-hidden="true" />
            )}
            {yes}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * An invitation, answered: who asks, where to and who is inside, before
 * Accept or Decline. Accepting moves the seat on this connection; declining
 * and closing the dialog move nobody.
 */
export function InvitationDialog({
  game,
  invitation,
  onClose,
  connected,
}: {
  game: GameView;
  /** The invitation being answered, or undefined to keep the dialog shut. */
  invitation: Invitation | undefined;
  onClose: () => void;
  connected: boolean;
}) {
  const { run, error } = useHouseAction();
  const houses = game.online?.directory?.houses ?? [];
  const house = houses.find((h) => h.id === invitation?.house);
  const here = houses.find((h) => h.door === 'inside');
  return (
    <AnswerDialog
      open={!!invitation && !!house}
      onClose={onClose}
      title={house ? `Invitation to ${house.name}` : 'Invitation'}
      no="Decline"
      yes="Accept"
      error={error}
      connected={connected}
      answer={async (accept) =>
        !!invitation &&
        (await run({
          action: 'answerInvite',
          request: invitation.id,
          accept,
        })) !== null
      }
    >
      {invitation && house && (
        <>
          {invitation.from.name} invites you in. {insideNow(house)}{' '}
          {here
            ? `Accepting takes you out of ${here.name}.`
            : 'You stay in the Village Square unless you accept.'}{' '}
          The invitation lasts 30 seconds.
        </>
      )}
    </AnswerDialog>
  );
}

/** A knock at the viewer's own house: let the knocker in, or turn them away. */
function KnockDialog({
  game,
  knock,
  onClose,
  onAnswered,
  connected,
}: {
  game: GameView;
  knock: Knock | undefined;
  onClose: () => void;
  /** Called with what the server did when the knocker was let in. */
  onAnswered: (summary: string) => void;
  connected: boolean;
}) {
  const { run, error } = useHouseAction();
  const house = game.online?.directory?.houses.find((h) => h.door === 'inside');
  return (
    <AnswerDialog
      open={!!knock && !!house}
      onClose={onClose}
      title={knock ? `${knock.from.name} is knocking` : 'A knock'}
      no="Turn away"
      yes="Let in"
      error={error}
      connected={connected}
      answer={async (accept) => {
        if (!knock) return false;
        const summary = await run({
          action: 'answerKnock',
          request: knock.id,
          accept,
        });
        if (summary !== null && accept) onAnswered(summary);
        return summary !== null;
      }}
    >
      {knock && house && (
        <>
          {knock.from.name} asks to come into your house. {insideNow(house)} The
          knock lasts 30 seconds.
        </>
      )}
    </AnswerDialog>
  );
}

/**
 * The requests waiting for this seat's answer during Discovery:
 * invitations into a house, on every tab of the table, and knocks at the
 * seat's own door, on the tab that is inside the house. Each opens a
 * dialog with the details and the two answers. It also
 * brings this tab back to its house after a lost connection, and says so
 * when the place was not kept. `session` is the open connection's id.
 */
export function HouseRequests({
  game,
  session,
  connected,
}: {
  game: GameView;
  session?: string;
  connected: boolean;
}) {
  const [answering, setAnswering] = useState('');
  const [note, setNote] = useState('');
  const place = useHouseReturn(game, session);
  const directory = game.online?.directory;
  if (!directory) return null;
  const { invitations, houses } = directory;
  const knocks = answerableKnocks(game.online!, session);
  const rows = [
    ...invitations.map((invitation) => ({
      id: invitation.id,
      text: `${invitation.from.name} invites you to ${
        houses.find((h) => h.id === invitation.house)?.name ?? 'a house'
      }.`,
      label: `Answer ${invitation.from.name}’s invitation`,
    })),
    ...knocks.map((knock) => ({
      id: knock.id,
      text: `${knock.from.name} is knocking at your house.`,
      label: `Answer ${knock.from.name}’s knock`,
    })),
  ];
  return (
    <>
      {rows.length > 0 && (
        <output className="night-choice-notice house-calls">
          {rows.map((row, index) => (
            <span key={row.id} className="house-call">
              <strong>{row.text}</strong>
              <button
                type="button"
                className={index ? 'secondary' : 'primary'}
                aria-label={row.label}
                aria-haspopup="dialog"
                onClick={() => {
                  setNote('');
                  setAnswering(row.id);
                }}
              >
                Answer
              </button>
            </span>
          ))}
        </output>
      )}
      {note && (
        <div className="notice" aria-live="polite">
          <span>{note}</span>
          <button onClick={() => setNote('')} aria-label="Dismiss update">
            Dismiss
          </button>
        </div>
      )}
      {place.lost && (
        <div className="notice" aria-live="polite">
          <span>
            Your place in the house was not kept while you were disconnected.
            You are in the Village Square.
          </span>
          <button onClick={place.dismiss} aria-label="Dismiss update">
            Dismiss
          </button>
        </div>
      )}
      <InvitationDialog
        game={game}
        invitation={invitations.find((i) => i.id === answering)}
        onClose={() => setAnswering('')}
        connected={connected}
      />
      <KnockDialog
        game={game}
        knock={knocks.find((k) => k.id === answering)}
        onClose={() => setAnswering('')}
        onAnswered={setNote}
        connected={connected}
      />
    </>
  );
}
