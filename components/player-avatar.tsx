'use client';
/* Photos are bounded local JPEG data URLs; presets are small static WebP art. */
/* oxlint-disable next/no-img-element */
import { useState, type CSSProperties } from 'react';
import {
  AVATAR_ART_SIZE,
  AVATAR_BACKDROPS,
  AVATAR_COLORS,
  backdropImage,
  defaultAvatar,
  normalizeAvatar,
  parsePreset,
  validBackdrop,
} from '@/lib/game/avatars';

type AvatarColor = (typeof AVATAR_COLORS)[number];

/** The tones of one color, which the arch and the swatches are painted in. */
export function jewelStyle(color: AvatarColor) {
  return {
    '--avatar-base': color.base,
    '--avatar-glow': color.glow,
    '--avatar-edge': color.edge,
    '--avatar-rim': color.rim,
  } as CSSProperties;
}

/** A person's framed picture: a preset before its scene, or a photo. */
export function PlayerAvatar({
  avatar,
  backdrop,
  id,
  dead = false,
}: {
  avatar?: string;
  /** The scene behind a preset; the first one without a known id. */
  backdrop: string | undefined;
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
  if (photo)
    return (
      <span className="portrait-stage" aria-hidden="true" data-avatar-of={id}>
        <span
          className={`player-avatar ${dead ? 'is-dead' : ''}`}
          style={{ color: preset.color.rim }}
          aria-hidden="true"
        >
          <img
            src={photo}
            alt=""
            draggable={false}
            onError={() => setFailed(photo)}
          />
        </span>
      </span>
    );
  return (
    <span className="portrait-stage" aria-hidden="true" data-avatar-of={id}>
      <span
        className={`player-avatar is-preset ${dead ? 'is-dead' : ''}`}
        style={jewelStyle(preset.color)}
        aria-hidden="true"
      >
        <span className="avatar-rim">
          <span
            className="avatar-arch avatar-jewel"
            style={{
              backgroundImage: `url(${backdropImage(
                validBackdrop(backdrop) ?? AVATAR_BACKDROPS[0],
                preset.color.id,
              )})`,
            }}
          />
        </span>
        <img
          className="avatar-art"
          src={preset.avatar.image}
          alt=""
          draggable={false}
          style={
            {
              '--art-base': preset.avatar.base / AVATAR_ART_SIZE,
            } as CSSProperties
          }
        />
      </span>
    </span>
  );
}
