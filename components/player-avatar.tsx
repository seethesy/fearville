'use client';
/* Photos are bounded local JPEG data URLs; presets are small static WebP art. */
/* oxlint-disable next/no-img-element */
import { useState } from 'react';
import {
  defaultAvatar,
  normalizeAvatar,
  parsePreset,
} from '@/lib/game/avatars';

export function PlayerAvatar({
  avatar,
  id,
  dead = false,
}: {
  avatar?: string;
  id: string;
  dead?: boolean;
}) {
  const [failed, setFailed] = useState('');
  // Retired preset ids (saved profiles, old recaps) render as their mapped preset.
  const value = normalizeAvatar(avatar);
  const photo =
    value?.startsWith('data:image/jpeg;base64,') && failed !== value
      ? value
      : undefined;
  const preset =
    parsePreset(photo ? undefined : value) ?? parsePreset(defaultAvatar(id))!;
  return (
    <span className="portrait-stage" aria-hidden="true">
      <span
        className={`player-avatar ${photo ? '' : 'is-preset'} ${dead ? 'is-dead' : ''}`}
        style={{
          color: preset.color.color,
          ...(photo ? {} : { backgroundColor: preset.color.color }),
        }}
        aria-hidden="true"
      >
        {photo ? (
          <img
            src={photo}
            alt=""
            draggable={false}
            onError={() => setFailed(photo)}
          />
        ) : (
          <img src={preset.avatar.image} alt="" draggable={false} />
        )}
      </span>
    </span>
  );
}
