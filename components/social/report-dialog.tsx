'use client';
// Report a player, chat message, rating comment, one Online Play message
// or a seat's conduct, with an optional Block action. Reports go to the
// moderation queue.
import { useState, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import { BubblePicker } from '@/components/bubble-picker';
import type { TextDelivery } from '@/lib/game/online/text';

export type ReportTarget =
  | { kind: 'player'; handle: string }
  | { kind: 'chat'; messageId: string }
  | { kind: 'rating'; ref: string }
  /** One Village Square message of the game in progress. */
  | { kind: 'square'; transcript: string; messageId: string }
  /** One Village Square message of a finished game. */
  | { kind: 'square'; game: string; messageId: string }
  /** One house message: the `text` frame this reader received. */
  | { kind: 'house'; frame: TextDelivery }
  /** A seat's conduct at an Online Play table; no message goes with it. */
  | { kind: 'conduct'; player: string };

const REASONS: [string, string][] = [
  ['harassment', 'Harassment or bullying'],
  ['hate', 'Hate speech'],
  ['sexual', 'Sexual content'],
  ['spam', 'Spam'],
  ['cheating', 'Cheating'],
  ['other', 'Something else'],
];

export function ReportDialog({
  open,
  onOpenChange,
  title,
  target,
  onBlock,
  quote,
  warning,
  ready = true,
  onSent,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  target: ReportTarget;
  onBlock?: () => Promise<void>;
  /** The one message the report is about, shown as it was read. */
  quote?: { name: string; text: string };
  /** What sending keeps, said before the button that sends. */
  warning?: string;
  /** False while something the report needs is still to be chosen. */
  ready?: boolean;
  /** The report was accepted (also when it had been made before). */
  onSent?: () => void;
  className?: string;
  /** More to choose, above the reason. */
  children?: ReactNode;
}) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  function change(next: boolean) {
    if (!next) {
      setReason('');
      setNote('');
      setError('');
      setDone('');
    }
    onOpenChange(next);
  }
  async function submit() {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...target, reason, note }),
      });
      const data = (await r.json()) as { error?: string; already?: boolean };
      if (!r.ok) throw Error(data.error || 'Unable to send the report.');
      setDone(
        data.already
          ? 'You already reported this message. It is waiting for review.'
          : 'Thanks. Your report was sent and will be reviewed within 24 hours.',
      );
      onSent?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to send the report.');
    } finally {
      setBusy(false);
    }
  }
  async function block() {
    if (!onBlock) return;
    setBusy(true);
    setError('');
    try {
      await onBlock();
      setDone('Blocked. You won’t see their messages or requests.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to block this player.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <AlertDialog open={open} onOpenChange={change}>
      <AlertDialogContent className={className}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>
            Reports are private. The reported player isn’t told who reported
            them.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {done ? (
          <output>{done}</output>
        ) : (
          <>
            {quote && (
              <article className="chat-bubble incoming report-quote">
                <small>{quote.name}</small>
                <p>{quote.text}</p>
              </article>
            )}
            {children}
            {/* A bubble picker instead of a dropdown. */}
            <BubblePicker
              label="Reason"
              kind="plain"
              options={REASONS.map(([value, label]) => ({ value, label }))}
              value={reason}
              onChange={setReason}
            />
            <label className="field">
              Note (optional)
              <textarea
                value={note}
                maxLength={500}
                rows={3}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            {warning && <p className="report-warning">{warning}</p>}
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>
            {done ? 'Close' : 'Cancel'}
          </AlertDialogCancel>
          {!done && onBlock && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => void block()}
            >
              Block player
            </button>
          )}
          {!done && (
            <button
              className="danger"
              disabled={busy || !reason || !ready}
              onClick={() => void submit()}
            >
              Send report
            </button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
