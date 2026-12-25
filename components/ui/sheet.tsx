'use client';
/**
 * The bottom sheet: a gold frame that slides up from the bottom edge of a
 * phone, for a task with a list. Above 800px it opens in the middle, as a
 * popup does. It is the only sheet in the app, and its look is `.sheet` in
 * app/styles/overlays.css.
 *
 *   <Sheet
 *     open={open}
 *     onOpenChange={setOpen}
 *     title="Declare"
 *     lead={<PlayerAvatar … />}      a picture before the title
 *     tools={<SearchField />}        stays above the list, such as a search
 *     footer={<button className="primary full">Send</button>}
 *   >
 *     the list, the only part that scrolls
 *   </Sheet>
 *
 * Title, tools and footer stay in view at any height. Focus stays inside,
 * Escape, the close button and a tap on the page behind close it, and focus
 * returns to the control that opened it.
 */
import type { ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Runs once the sheet has finished opening or closing. */
  onOpenChangeComplete?: (open: boolean) => void;
  title: ReactNode;
  lead?: ReactNode;
  tools?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

export function Sheet({
  open,
  onOpenChange,
  onOpenChangeComplete,
  title,
  lead,
  tools,
  footer,
  children,
}: SheetProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
    >
      <DialogContent className="sheet">
        <DialogHeader className="sheet-head">
          {lead}
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {tools && <div className="sheet-tools">{tools}</div>}
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </DialogContent>
    </Dialog>
  );
}
