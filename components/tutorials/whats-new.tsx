'use client';
import { useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { entryId, sortedEntries } from '@/lib/tutorials/whats-new';
import { useTutorials } from './provider';

// FEAR-46: release notes from lib/tutorials/whats-new-entries.ts, newest
// first. A dialog, so players at the table read it without leaving it.
// Opening it marks the newest entry read.

function formatDate(date: string) {
  const at = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(at.getTime())
    ? date
    : at.toLocaleDateString([], {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
}

export function WhatsNewDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { markWhatsNewRead } = useTutorials();
  useEffect(() => {
    if (open) markWhatsNewRead();
  }, [open, markWhatsNewRead]);
  const entries = sortedEntries();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="help-dialog whats-new-dialog">
        <DialogHeader>
          <DialogTitle>What’s new</DialogTitle>
          <DialogDescription>What changed in recent updates.</DialogDescription>
        </DialogHeader>
        {entries.map((entry) => (
          <section key={entryId(entry)} className="whats-new-entry">
            <h3 className="eyebrow">
              <time dateTime={entry.date}>{formatDate(entry.date)}</time>
            </h3>
            <ul>
              {entry.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}

/** The small dot that marks an unread What's new entry. */
export function UnreadDot() {
  return <span className="unread-dot" aria-hidden="true" />;
}
