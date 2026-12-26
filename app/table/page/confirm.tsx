'use client';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/** One question before the Storyteller goes ahead: go back, or do it. */
export function Confirm({
  open,
  title,
  text,
  action,
  back = 'Go back',
  danger,
  connected,
  onClose,
  onAction,
}: {
  open: boolean;
  title: string;
  text: string;
  action: string;
  /** What the button that changes nothing says. */
  back?: string;
  danger?: boolean;
  connected: boolean;
  onClose: () => void;
  onAction: () => void;
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent className="action-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <button type="button" className="secondary" onClick={onClose}>
            {back}
          </button>
          <button
            type="button"
            className={danger ? 'danger' : 'primary'}
            disabled={!connected}
            onClick={onAction}
          >
            {action}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
