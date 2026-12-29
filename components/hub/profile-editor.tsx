'use client';
// The popup that edits a profile: name, username, character, scene, color
// and photo,
// under one Save.
import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { AvatarChoices, portrait } from '@/components/avatar-picker';
import { PlayerAvatar } from '@/components/player-avatar';
import { showNotice } from '@/components/short-notice';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useDone } from '@/hooks/use-tap';
import { HANDLE_COOLDOWN } from '@/lib/accounts/preferences';
import {
  AVATAR_BACKDROPS,
  DEFAULT_AVATAR,
  normalizeAvatar,
  samePicture,
  validBackdrop,
  type Picture,
} from '@/lib/game/avatars';
import { accountAction, useAccount } from './account-context';

const reasonOf = (e: unknown) =>
  e instanceof Error ? e.message : 'Unable to save.';

export function ProfileEditor({ onClose }: { onClose: () => void }) {
  const { state, refresh } = useAccount();
  const savedName = state?.profile?.lobbyName ?? '';
  const savedPicture: Picture = {
    avatar: normalizeAvatar(state?.profile?.avatar) ?? DEFAULT_AVATAR,
    backdrop: validBackdrop(state?.profile?.backdrop),
  };
  const savedHandle = state?.account?.handle ?? '';
  const [name, setName] = useState(savedName);
  const [handle, setHandle] = useState(savedHandle);
  const [picture, setPicture] = useState(savedPicture);
  const [handleError, setHandleError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, finish] = useDone();
  const [now] = useState(Date.now);
  const nextChange = state?.account?.handleChangedAt
    ? state.account.handleChangedAt + HANDLE_COOLDOWN
    : 0;
  const locked = nextChange > now;
  const newHandle = handle.trim().toLowerCase();

  // The field takes focus once it can be typed in again.
  const handleField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (handleError && !busy) handleField.current?.focus();
  }, [handleError, busy]);

  // The name and picture first: a refused username must not lose them.
  async function save() {
    setBusy(true);
    setError('');
    setHandleError('');
    try {
      const other =
        name.trim() !== savedName || !samePicture(picture, savedPicture);
      if (other)
        await accountAction({
          action: 'profile',
          lobbyName: name,
          avatar: picture.avatar,
          backdrop: picture.backdrop ?? AVATAR_BACKDROPS[0],
        });
      if (newHandle !== savedHandle)
        try {
          await accountAction({ action: 'handle', handle: newHandle });
        } catch (e) {
          setHandleError(
            reasonOf(e) + (other ? ' Your other changes are saved.' : ''),
          );
          if (other) await refresh();
          return;
        }
      await refresh();
      await finish();
      showNotice('Profile saved.');
      onClose();
    } catch (e) {
      setError(reasonOf(e));
    } finally {
      setBusy(false);
    }
  }
  async function upload(file: File) {
    setBusy(true);
    setError('');
    try {
      const avatar = await portrait(file);
      setPicture((now) => ({ ...now, avatar }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="profile-editor">
        <DialogHeader>
          <DialogTitle>Edit your profile</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="profile-preview">
            <PlayerAvatar
              avatar={picture.avatar}
              backdrop={picture.backdrop}
              id="profile-preview"
            />
          </div>
          <label className="field">
            Display name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={32}
              autoComplete="off"
              disabled={busy}
              required
            />
          </label>
          <p className="hint">
            Other players see this name, and you play under it unless you change
            it at the table.
          </p>
          <label className="field" htmlFor="profile-handle">
            Username
            <input
              ref={handleField}
              id="profile-handle"
              value={handle}
              onChange={(e) => {
                setHandle(e.target.value);
                setHandleError('');
              }}
              minLength={3}
              maxLength={20}
              pattern="[A-Za-z0-9_]{3,20}"
              title="3–20 letters, numbers, or underscores"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="your_username"
              disabled={busy || locked}
              required={!!savedHandle}
              aria-invalid={!!handleError || undefined}
              aria-describedby="profile-handle-hint"
            />
          </label>
          <div id="profile-handle-hint">
            {handleError && (
              <p className="error" role="alert">
                {handleError}
              </p>
            )}
            <p className="hint">
              {locked
                ? 'You can change your username again on ' +
                  new Date(nextChange).toLocaleDateString() +
                  '.'
                : 'Friends find you by it. 3–20 letters, numbers, or underscores, changed once every 30 days at most.'}
            </p>
          </div>
          <AvatarChoices
            value={picture}
            saved={savedPicture}
            previewId="profile-preview"
            preview={false}
            disabled={busy}
            onChange={setPicture}
          />
          <label className="secondary upload-button">
            <Upload size={17} aria-hidden="true" />
            Upload a photo
            <input
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void upload(file);
              }}
            />
          </label>
          <p className="hint">
            JPG, PNG, or WebP, up to 8 MB. If someone at a table already has
            your character and color, you get a free color for that table.
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="primary full" disabled={busy || !name.trim()}>
            <ActionLabel
              state={done ? 'done' : busy ? 'sending' : 'idle'}
              sending="Saving…"
              done="Saved"
            >
              Save
            </ActionLabel>
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
