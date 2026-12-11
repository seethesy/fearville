'use client';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { useState } from 'react';
import {
  AVATARS,
  AVATAR_COLORS,
  defaultAvatar,
  normalizeAvatar,
  parsePreset,
  presetAvatar,
  type AvatarId,
} from '@/lib/game/avatars';
import type { GameView } from '@/lib/game/view';
import { PlayerAvatar } from './player-avatar';
import { type DeathEffectId } from '@/lib/game/cosmetics';
import { DeathEffectPicker } from './death-effect-picker';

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
    context.fillStyle = '#202b34';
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

// FEAR-44: pick one of four avatars and one of eight background colors.
// `takenBy` names the other seat already using a combination, if any.
export function AvatarChoices({
  value,
  previewId,
  takenBy = () => undefined,
  disabled = false,
  onChange,
}: {
  value: string;
  previewId: string;
  takenBy?: (preset: string) => string | undefined;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const current = parsePreset(value);
  // Keep the chosen color when switching avatar, unless that pair is taken.
  const pairFor = (avatar: AvatarId) =>
    [...(current ? [current.color] : []), ...AVATAR_COLORS]
      .map((c) => presetAvatar(avatar, c.id))
      .find((preset) => !takenBy(preset));
  return (
    <>
      <p className="avatar-choice-label">Avatar</p>
      <fieldset className="avatar-options" aria-label="Avatar">
        {AVATARS.map((a) => {
          const next = pairFor(a.id);
          return (
            <button
              type="button"
              className="secondary"
              key={a.id}
              aria-pressed={current?.avatar.id === a.id}
              disabled={disabled || !next}
              title={next ? a.name : `Every color of ${a.name} is taken`}
              onClick={() => next && onChange(next)}
            >
              <PlayerAvatar
                avatar={next ?? presetAvatar(a.id, AVATAR_COLORS[0].id)}
                id={previewId}
              />
              <span>{a.name}</span>
              {!next && <small>Every color is taken</small>}
            </button>
          );
        })}
      </fieldset>
      <p className="avatar-choice-label">Background color</p>
      <fieldset
        className="avatar-options avatar-colors"
        aria-label="Background color"
      >
        {AVATAR_COLORS.map((c) => {
          const preset = current && presetAvatar(current.avatar.id, c.id);
          const owner = preset ? takenBy(preset) : undefined;
          return (
            <button
              type="button"
              className="secondary"
              key={c.id}
              aria-pressed={current?.color.id === c.id}
              aria-label={owner ? `${c.name}, taken by ${owner}` : c.name}
              disabled={disabled || !preset || !!owner}
              title={
                owner
                  ? `Taken by ${owner}`
                  : preset
                    ? c.name
                    : 'Choose an avatar to pick its color'
              }
              onClick={() => preset && onChange(preset)}
            >
              <PlayerAvatar
                avatar={preset ?? presetAvatar(AVATARS[0].id, c.id)}
                id={previewId}
              />
              <span>{c.name}</span>
              {owner && <small>Taken by {owner}</small>}
            </button>
          );
        })}
      </fieldset>
      {!current && (
        <p className="hint">Choose an avatar to pick a background color.</p>
      )}
    </>
  );
}

export function AvatarPicker({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const me = game.players.find((p) => p.id === game.me);
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const [choice, setChoice] = useState<string | null>(null);
  const [effect, setEffect] = useState<DeathEffectId | null>(null);
  const [pendingAction, setBusy] = useState(false);
  const busy = pendingAction || !online;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  if (!me) return null;
  if (game.phase !== 'lobby')
    return (
      <section className="panel avatar-picker">
        <h2>Your appearance</h2>
        <div className="avatar-preview">
          <PlayerAvatar avatar={me.avatar} id={me.id} />
          <strong>{me.name}</strong>
        </div>
        <p className="muted">
          Appearance is locked during the game. Change your avatar and death
          effect when you return to the pregame lobby.
        </p>
      </section>
    );
  const saved = normalizeAvatar(me.avatar) ?? defaultAvatar(me.id);
  const selected = choice ?? saved;
  // Photos may repeat; an avatar and color pair belongs to one seat.
  const ownerOf = (avatar: string) =>
    parsePreset(avatar)
      ? game.players.find(
          (p) => p.id !== me.id && normalizeAvatar(p.avatar) === avatar,
        )?.name
      : undefined;
  const selectedEffect = effect ?? me.deathEffect;
  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'setAvatar',
          avatar: selected,
          deathEffect: selectedEffect,
          version: game.version,
          ...(game.sandboxHost ? { pov: game.me } : {}),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok)
        throw Error(result.error || 'Unable to save your avatar.');
      await refresh();
      setChoice(null);
      setEffect(null);
      setNotice('Appearance saved for this table.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save your avatar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel avatar-picker">
      <h2>Your appearance</h2>
      <p className="muted">
        Choose a face for the town. Players can share an avatar, but each avatar
        and color pair belongs to one seat. Appearance locks when the game
        starts.
      </p>
      <div className="avatar-preview">
        <div className="cosmetic-preview-stage">
          <PlayerAvatar avatar={selected} id={me.id} />
        </div>
        <strong>{me.name}</strong>
      </div>
      <AvatarChoices
        value={selected}
        previewId={me.id}
        takenBy={ownerOf}
        disabled={busy}
        onChange={(value) => {
          setChoice(value);
          setNotice('');
          setError('');
        }}
      />
      <label className="field">
        Upload a photo
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            setBusy(true);
            setError('');
            setNotice('');
            try {
              setChoice(await portrait(file));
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
        portrait is saved. Pick an avatar to replace your photo.
      </p>
      <fieldset>
        <legend>Death animation</legend>
        <DeathEffectPicker
          value={selectedEffect}
          onChange={(value) => {
            setEffect(value);
            setNotice('');
          }}
          avatar={selected}
          playerId={me.id}
          disabled={busy}
        />
      </fieldset>
      <button
        className="primary"
        disabled={
          busy ||
          !!ownerOf(selected) ||
          (selected === saved && selectedEffect === me.deathEffect)
        }
        onClick={() => void save()}
      >
        {busy ? 'Preparing…' : 'Save appearance'}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <output>{notice}</output>}
    </section>
  );
}
