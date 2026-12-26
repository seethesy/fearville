'use client';
import { useState } from 'react';
import { AccountPanel } from '@/components/account-panel';
import { SettingsGroup, SettingsPanel } from './settings';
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
        <div>
          <SettingsPanel />
        </div>
        <div>
          <SettingsGroup title="Tutorials and help">
            <ResetTutorials />
            <div className="setting-row">
              <FeedbackButtons />
            </div>
          </SettingsGroup>
          <SettingsGroup title="Account">
            <div className="setting-row">
              <p className="muted">{email}</p>
              <AccountPanel />
            </div>
            <div className="setting-row setting-actions">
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
                onClick={() => {
                  setConfirm('');
                  setDeleting(true);
                }}
              >
                Delete account
              </button>
            </div>
          </SettingsGroup>
        </div>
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
