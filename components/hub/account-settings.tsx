'use client';
import { useState } from 'react';
import { AccountPanel } from '@/components/account-panel';
import { SettingsPanel } from './settings';
import { ResetTutorials } from '@/components/tutorials/help-menu';
import { FeedbackButtons } from '@/components/feedback/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';

/** The Settings tab of the account page. */
export function AccountSettings({
  email,
  busy,
  error,
  act,
}: {
  email: string;
  busy: boolean;
  error: string;
  act: (action: string, confirm?: string) => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false),
    [confirm, setConfirm] = useState('');
  return (
    <>
      <div className="settings-layout">
        <SettingsPanel />
        <ResetTutorials />
        <section className="panel">
          <h2>Feedback</h2>
          <FeedbackButtons />
        </section>
        <section className="panel">
          <h2>Account & connections</h2>
          <p className="muted">{email}</p>
          <AccountPanel />
          <div className="stack section-gap">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => void act('signout')}
            >
              Sign out
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={() => setDeleting(true)}
            >
              Delete account
            </button>
          </div>
        </section>
      </div>
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes your profile, friends, saved seats, and
              sign-in connections, and closes games you host. Finished games
              keep your seat as an anonymous “Former player”, and star ratings
              you gave stay without your comment.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="field">
            Type DELETE to confirm
            <input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="off"
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <button
              className="danger"
              disabled={busy || confirm !== 'DELETE'}
              onClick={() => void act('delete', confirm)}
            >
              Delete account
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
