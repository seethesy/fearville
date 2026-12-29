'use client';
import { useEffect, useRef, useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { AiTableFacts } from '@/components/ai-table-facts';
import { useAccount } from '@/components/hub/account-context';
import { playSound } from '@/components/hub/sound';
import { StorytellerPicture } from '@/components/storyteller-face';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { UiText } from '@/components/ui-text';
import { useDone } from '@/hooks/use-tap';
import { goFromHere } from '@/lib/page-change';
import {
  ask,
  previewTable,
  sessionAction,
  tableTitle,
  type TablePreview,
} from '@/lib/session-client';

/**
 * Whose table it is, its script and how many are seated, then the name to
 * play under and the seat itself. With `invite` the seat is taken by
 * accepting that invitation. A table the AI Storyteller runs says what that
 * means first.
 *
 * `table` is the preview when the caller has already read it. `enter` is for
 * a caller that shows the way in itself: it is handed the request that takes
 * the seat. Without it the popup waits for the seat and opens the table.
 */
export function TakeASeat({
  code,
  invite,
  onClose,
  table: known,
  enter,
}: {
  code: string;
  invite?: string;
  onClose: () => void;
  table?: TablePreview;
  enter?: (takeSeat: () => Promise<void>) => void;
}) {
  const { state } = useAccount();
  const [read, setRead] = useState<TablePreview>();
  const table = known ?? read;
  const [typed, setTyped] = useState<string>();
  const name = typed ?? state?.profile?.lobbyName ?? '';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, finish] = useDone();
  const field = useRef<HTMLInputElement>(null);
  const seatButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (known) return;
    let live = true;
    previewTable(code).then(
      (found) => live && setRead(found),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [code, known]);

  async function takeSeat() {
    const ai = table?.notice ? { storyteller: 'ai' } : {};
    if (invite && !table?.seated)
      await ask('/api/social', {
        action: 'acceptInvite',
        invite,
        name,
        ...ai,
      });
    else await sessionAction({ action: 'join', code, name, ...ai });
    playSound('seat.claim');
  }

  async function submit() {
    if (enter) return enter(takeSeat);
    const go = goFromHere();
    setBusy(true);
    setError('');
    try {
      await takeSeat();
      await finish();
      go('/table');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        className="seat-dialog"
        initialFocus={() => (name ? seatButton.current : field.current) ?? true}
      >
        <DialogHeader>
          <DialogTitle>
            {table?.notice
              ? 'The AI Storyteller runs this table'
              : table
                ? tableTitle(table.hostName)
                : 'Take a seat'}
          </DialogTitle>
        </DialogHeader>
        {table ? (
          <div className="seat-table">
            <StorytellerPicture
              avatar={table.hostAvatar}
              backdrop={table.hostBackdrop}
            />
            <p>
              <strong>{table.scriptName}</strong>
              <span>
                {table.players} of {table.seats} seated ·{' '}
                <b className="figure">{table.code}</b>
              </span>
            </p>
          </div>
        ) : (
          !error && <output className="muted">Looking for the table…</output>
        )}
        {table?.notice && <AiTableFacts notice={table.notice} />}
        {table?.refusal ? (
          <p className="error" role="alert">
            {table.refusal}
          </p>
        ) : (
          table && (
            <form
              className="seat-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {!table.seated && (
                <label>
                  <UiText id="lobby.name" />
                  <input
                    ref={field}
                    name="name"
                    value={name}
                    onChange={(e) => {
                      setTyped(e.target.value);
                      setError('');
                    }}
                    maxLength={32}
                    enterKeyHint="go"
                    autoComplete="off"
                    required
                  />
                </label>
              )}
              <button
                ref={seatButton}
                className={
                  busy || done ? 'primary full action-pending' : 'primary full'
                }
                disabled={busy || (!table.seated && !name.trim())}
              >
                <ActionLabel
                  state={done ? 'done' : busy ? 'sending' : 'idle'}
                  sending="Joining…"
                  done="Joined"
                >
                  {table.seated ? 'Return to your seat' : 'Take a seat'}
                </ActionLabel>
              </button>
            </form>
          )
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
