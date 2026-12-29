'use client';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { useEffect, useId, useRef, useState } from 'react';
import { Lock, Upload } from 'lucide-react';
import {
  AVATAR_BACKDROPS,
  AVATAR_COLORS,
  avatarChoices,
  defaultAvatar,
  isPresetAvatar,
  normalizeAvatar,
  parsePreset,
  presetAvatar,
  samePicture,
  validBackdrop,
  type AvatarBackdrop,
  type Picture,
} from '@/lib/game/avatars';
import type { GameView } from '@/lib/game/view';
import { jewelStyle, PlayerAvatar } from './player-avatar';
import { showNotice } from './short-notice';

export async function portrait(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw Error('Choose a JPG, PNG, or WebP photo.');
  if (file.size > 8 * 1024 * 1024)
    throw Error('Choose a photo smaller than 8 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw Error('Your browser could not prepare this photo.');
    const side = Math.min(bitmap.width, bitmap.height);
    context.fillStyle = getComputedStyle(
      document.documentElement,
    ).getPropertyValue('--slate-top');
    context.fillRect(0, 0, 128, 128);
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      128,
      128,
    );
    for (const quality of [0.85, 0.7, 0.5, 0.3]) {
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= 16000) return data;
    }
    throw Error('This photo is too detailed. Try a simpler image.');
  } finally {
    bitmap.close();
  }
}

/**
 * The scenes, each behind the chosen character in the chosen color, in a row
 * that scrolls sideways. They go by their place in the row, never by a name.
 */
function BackdropRow({
  picture,
  previewId,
  disabled,
  onChange,
}: {
  picture: Picture;
  previewId: string;
  disabled: boolean;
  onChange: (backdrop: AvatarBackdrop) => void;
}) {
  // The chosen scene is in view when the row opens.
  const row = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>(
      '[aria-pressed="true"]',
    );
    if (row.current && chosen)
      row.current.scrollLeft =
        chosen.offsetLeft - (row.current.clientWidth - chosen.offsetWidth) / 2;
  }, []);
  // A photo has no scene behind it.
  const preset = isPresetAvatar(picture.avatar);
  const chosen = picture.backdrop ?? AVATAR_BACKDROPS[0];
  return (
    <fieldset className="avatar-backdrops" aria-label="Background" ref={row}>
      {AVATAR_BACKDROPS.map((backdrop, i) => (
        <button
          type="button"
          key={backdrop}
          aria-label={`Background ${i + 1} of ${AVATAR_BACKDROPS.length}`}
          aria-pressed={preset && chosen === backdrop}
          disabled={disabled || !preset}
          onClick={() => onChange(backdrop)}
        >
          <PlayerAvatar
            avatar={preset ? picture.avatar : undefined}
            backdrop={backdrop}
            id={previewId}
          />
        </button>
      ))}
    </fieldset>
  );
}

// Pick one of four characters, one of ten scenes and one of eight colors, with
// a large preview. `takenBy` names the other seat already using a character
// and color, if any; `saved` is the stored choice, so the preview can say when
// the current one is unsaved.
export function AvatarChoices({
  value,
  saved,
  previewId,
  takenBy = () => undefined,
  disabled = false,
  preview = true,
  onChange,
}: {
  value: Picture;
  saved: Picture;
  previewId: string;
  takenBy?: (preset: string) => string | undefined;
  disabled?: boolean;
  /** Off where the page shows the choice itself. */
  preview?: boolean;
  onChange: (value: Picture) => void;
}) {
  const characterLabel = useId();
  const { current, characters, swatches, takenLine } = avatarChoices(
    value.avatar,
    takenBy,
  );
  const unsaved = !samePicture(value, saved);
  return (
    <div className="avatar-choices">
      {preview && (
        <div className="avatar-preview">
          <PlayerAvatar
            avatar={value.avatar}
            backdrop={value.backdrop}
            id={previewId}
          />
          <strong>{current ? current.avatar.name : 'Your photo'}</strong>
          <small>
            {current?.color.name}
            {current && unsaved && ' · '}
            {unsaved && 'not saved yet'}
          </small>
        </div>
      )}
      <p className="avatar-choice-label" id={characterLabel}>
        Portrait <span>@ash_leefong</span>
      </p>
      <fieldset className="avatar-options" aria-labelledby={characterLabel}>
        {characters.map(({ avatar, pair }) => (
          <button
            type="button"
            key={avatar.id}
            aria-label={avatar.name + (pair ? '' : ', all colors taken')}
            title={avatar.name}
            aria-pressed={current?.avatar.id === avatar.id}
            disabled={disabled || !pair}
            onClick={() => pair && onChange({ ...value, avatar: pair })}
          >
            <PlayerAvatar
              avatar={
                pair ??
                presetAvatar(
                  avatar.id,
                  current?.color.id ?? AVATAR_COLORS[0].id,
                )
              }
              backdrop={value.backdrop}
              id={previewId}
            />
            {!pair && <small>All colors taken</small>}
          </button>
        ))}
      </fieldset>
      <p className="avatar-choice-label">Background</p>
      <BackdropRow
        picture={value}
        previewId={previewId}
        disabled={disabled}
        onChange={(backdrop) => onChange({ ...value, backdrop })}
      />
      <p className="avatar-choice-label">Color</p>
      <fieldset className="avatar-colors" aria-label="Color">
        {swatches.map(({ color, pair, holder }) => (
          <button
            type="button"
            key={color.id}
            aria-pressed={current?.color.id === color.id}
            aria-label={`${color.name}${holder ? `, taken by ${holder}` : ''}`}
            title={holder ? `${color.name}, taken by ${holder}` : color.name}
            disabled={disabled || !pair || !!holder}
            onClick={() => pair && onChange({ ...value, avatar: pair })}
          >
            <span className="avatar-swatch" style={jewelStyle(color)} />
            {holder && <Lock className="avatar-swatch-lock" aria-hidden />}
          </button>
        ))}
      </fieldset>
      <div className="avatar-taken">
        {characters.map(
          ({ avatar, takenLine: line }) =>
            line &&
            line !== takenLine && (
              <span key={avatar.id} aria-hidden="true">
                {line}
              </span>
            ),
        )}
        <output>
          {current
            ? takenLine
            : 'Choose a character to pick a background and a color.'}
        </output>
      </div>
    </div>
  );
}

/**
 * A person's picture at this table: a player's, or the Storyteller's own,
 * which takes no character and color from the seats.
 */
export function AvatarPicker({
  game,
  refresh,
  onSaved,
}: {
  game: GameView;
  refresh: () => Promise<void>;
  /** Runs once a new picture is saved. */
  onSaved?: () => void;
}) {
  const me = game.host
    ? {
        id: 'host',
        name: game.hostName,
        avatar: game.hostAvatar,
        backdrop: game.hostBackdrop,
      }
    : game.players.find((p) => p.id === game.me);
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const [choice, setChoice] = useState<Picture | null>(null);
  const [pendingAction, setBusy] = useState(false);
  const busy = pendingAction || !online;
  const [error, setError] = useState('');
  if (!me) return null;
  const saved: Picture = {
    avatar: normalizeAvatar(me.avatar) ?? defaultAvatar(me.id),
    backdrop: validBackdrop(me.backdrop),
  };
  const selected = choice ?? saved;
  // Photos may repeat; an avatar and color pair belongs to one seat, whatever
  // the scene behind it.
  const ownerOf = (avatar: string) =>
    !game.host && parsePreset(avatar)
      ? game.players.find(
          (p) => p.id !== me.id && normalizeAvatar(p.avatar) === avatar,
        )?.name
      : undefined;
  async function save() {
    setBusy(true);
    setError('');
    try {
      const response = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'setAvatar',
          avatar: selected.avatar,
          backdrop: selected.backdrop ?? AVATAR_BACKDROPS[0],
          version: game.version,
          ...(game.sandboxHost ? { pov: game.me } : {}),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok)
        throw Error(result.error || 'Unable to save your avatar.');
      await refresh();
      setChoice(null);
      if (onSaved) onSaved();
      else showNotice('Appearance saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save your avatar.');
    } finally {
      setBusy(false);
    }
  }
  const changed = !samePicture(selected, saved);
  return (
    <section className="avatar-picker" aria-label="Your appearance">
      <AvatarChoices
        value={selected}
        saved={saved}
        previewId={me.id}
        takenBy={ownerOf}
        disabled={busy}
        onChange={(value) => {
          setChoice(value);
          setError('');
        }}
      />
      <label className="secondary upload-button">
        <Upload size={17} aria-hidden="true" />
        Upload a photo
        <input
          className="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            setBusy(true);
            setError('');
            try {
              setChoice({ ...selected, avatar: await portrait(file) });
            } catch (e) {
              setError(
                e instanceof Error ? e.message : 'Unable to read this photo.',
              );
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      <p className="hint">
        JPG, PNG, or WebP, up to 8 MB. Photos are center-cropped; only the small
        portrait is saved. Pick a character to replace your photo.
      </p>
      <p className="hint">
        {game.host
          ? 'Players see this picture beside your name, on your messages and when they rate the game. It locks when the game starts.'
          : 'Players can share a character, but each character and color pair belongs to one seat. You can change yours at any time, during a game too.'}
      </p>
      {(changed || error) && (
        <div className="panel avatar-save">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button
            className="primary full"
            disabled={busy || !!ownerOf(selected.avatar) || !changed}
            onClick={() => void save()}
          >
            {busy ? 'Preparing…' : 'Save appearance'}
          </button>
        </div>
      )}
    </section>
  );
}
