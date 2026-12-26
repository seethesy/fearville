'use client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** What the sandbox is, before it opens. */
export function SandboxDialog({
  onClose,
  onOpenSandbox,
}: {
  onClose: () => void;
  onOpenSandbox: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Practice in the sandbox</DialogTitle>
          <DialogDescription>
            Play every seat yourself. Nothing here is saved to your record.
          </DialogDescription>
        </DialogHeader>
        <button type="button" className="primary full" onClick={onOpenSandbox}>
          Open the sandbox
        </button>
      </DialogContent>
    </Dialog>
  );
}
