'use client';
import { useState } from 'react';
import { BubblePicker } from '@/components/bubble-picker';
import { useAccount } from '@/components/hub/account-context';
import {
  ReportDialog,
  type ReportTarget,
} from '@/components/social/report-dialog';
import type { GameView } from '@/lib/game/view';
import { CONDUCT_REPORT_NOTE, reportableSeats } from './status.ts';

/** One message a reader chose to report, as the dialog needs it. */
export type ReportedMessage = {
  /** The copy's mark (`reportMark`), to show it as reported once it is. */
  id: string;
  /** The author's seat. */
  from: string;
  target: Extract<ReportTarget, { kind: 'square' | 'house' }>;
  quote: { name: string; text: string };
  /** What sending keeps, for a message nothing else keeps. */
  warning?: string;
};

/**
 * Report one message of an Online Play conversation. The dialog holds the
 * message for as long as it is open and for no longer: closing it, with or
 * without a report, drops it.
 */
export function MessageReportDialog({
  code,
  message,
  onClose,
  onSent,
}: {
  /** The table, for blocking the author's seat; unset after play. */
  code?: string;
  message: ReportedMessage;
  onClose: () => void;
  onSent: (id: string) => void;
}) {
  const { state: account } = useAccount();
  return (
    <ReportDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Report this message"
      className="action-dialog"
      target={message.target}
      quote={message.quote}
      warning={message.warning}
      onSent={() => onSent(message.id)}
      onBlock={
        code && account?.account
          ? async () => {
              const r = await fetch('/api/social', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'blockSeat',
                  code,
                  player: message.from,
                }),
              });
              const data = (await r.json()) as { error?: string };
              if (!r.ok) throw Error(data.error || 'Unable to block.');
            }
          : undefined
      }
    />
  );
}

/**
 * A written report about how someone at the table behaves: who, why, and
 * the reporter's own note. Nothing said or heard goes with it.
 */
export function ConductReportDialog({
  game,
  about,
  onClose,
}: {
  game: GameView;
  /** The seat the report was opened for, if it was opened from one. */
  about?: string;
  onClose: () => void;
}) {
  const [player, setPlayer] = useState(about ?? '');
  const seats = reportableSeats(game);
  return (
    <ReportDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Report conduct"
      className="action-dialog"
      target={{ kind: 'conduct', player }}
      ready={seats.some((seat) => seat.value === player)}
      warning={CONDUCT_REPORT_NOTE}
    >
      {seats.length ? (
        <BubblePicker
          label="Who is this about?"
          kind="plain"
          options={seats}
          value={player}
          onChange={setPlayer}
        />
      ) : (
        <p className="muted">Nobody else is at the table.</p>
      )}
    </ReportDialog>
  );
}
