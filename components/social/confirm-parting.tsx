'use client';
// The question before a friend is removed or a player blocked.
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { PublicAccount } from './api';

export type Parting = { action: 'remove' | 'block'; account: PublicAccount };

export function ConfirmParting({
  parting,
  busy,
  onCancel,
  onConfirm,
}: {
  parting: Parting | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (parting: Parting) => void;
}) {
  const block = parting?.action === 'block';
  return (
    <AlertDialog
      open={!!parting}
      onOpenChange={(open) => !open && !busy && onCancel()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {block ? 'Block' : 'Remove'} {parting?.account.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {block
              ? 'They will no longer be able to find you, send requests, or invite you to tables. Any friendship or waiting invitations are withdrawn.'
              : 'You can send a new friend request later. Games you played together stay in both records.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <button
            className="danger"
            disabled={busy}
            onClick={() => parting && onConfirm(parting)}
          >
            {block ? 'Block' : 'Remove'}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
