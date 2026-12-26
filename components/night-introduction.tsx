'use client';
import { GlossaryText } from '@/components/glossary-text';
import { useEffect, useState } from 'react';
import { useTutorialBlocker } from '@/components/tutorials/provider';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

export function NightIntroduction({
  information,
  onRead,
  finalFocus,
}: {
  information: { id: string; text: string };
  /** The player has read it: their character card keeps it from then on. */
  onRead: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const [open, setOpen] = useState(true);
  // Private night information: hold tutorial popups while it is open.
  useTutorialBlocker('night-introduction', open);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) setOpen(false);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);
  return (
    <section className="panel night-choice-panel">
      <h2>Your first-night task</h2>
      <p>
        The Storyteller sent your team introduction. Read it privately. It is
        also on your character card and in Messages.
      </p>
      <button className="primary" onClick={() => setOpen(true)}>
        Read team introduction
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="action-dialog" finalFocus={finalFocus}>
          <DialogHeader>
            <DialogTitle>Your team introduction</DialogTitle>
            <DialogDescription>
              Private information from your Storyteller. Keep this screen to
              yourself.
            </DialogDescription>
          </DialogHeader>
          <p className="night-team-information">
            <GlossaryText text={information.text} />
          </p>
          <button
            className="primary"
            onClick={() => {
              setOpen(false);
              onRead();
            }}
          >
            I understand
          </button>
        </DialogContent>
      </Dialog>
    </section>
  );
}
