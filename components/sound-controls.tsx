'use client';
import { useId, type CSSProperties } from 'react';
import { Volume2, VolumeOff } from 'lucide-react';
import { useAccount } from './hub/account-context';
import { playSound } from './hub/sound';
import { useMusicElsewhere } from './table-atmosphere';
import {
  soundMuted,
  withMute,
  withVolume,
  type SoundKind,
} from '@/lib/accounts/preferences';

const NAMES = { music: 'Music', sfx: 'Sound effects' } as const;

/**
 * The Music and Sound effects volumes, each a slider with a mute button.
 * They act on the whole app and are kept without a Save button
 * (`changeSound` in hub/account-context.tsx), so any screen can show them.
 */
export function SoundControls() {
  return (
    <>
      <SoundControl kind="music" />
      <SoundControl kind="sfx" />
    </>
  );
}

function SoundControl({ kind }: { kind: SoundKind }) {
  const { preferences, changeSound } = useAccount();
  const elsewhere = useMusicElsewhere() && kind === 'music';
  const id = useId();
  const name = NAMES[kind];
  const volume = preferences[kind];
  const muted = soundMuted(preferences, kind);
  const Icon = muted ? VolumeOff : Volume2;
  return (
    <div className="sound-control" data-muted={muted || undefined}>
      <div className="sound-control-head">
        <label htmlFor={`${id}-slider`}>{name}</label>
        {/* The slider announces its own value. */}
        <span aria-hidden="true">{volume}%</span>
      </div>
      <input
        id={`${id}-slider`}
        type="range"
        aria-label={`${name} volume`}
        aria-valuetext={muted ? `${volume}%, muted` : `${volume}%`}
        aria-describedby={elsewhere ? `${id}-elsewhere` : undefined}
        min="0"
        max="100"
        value={volume}
        style={{ '--fill': `${volume}%` } as CSSProperties}
        onChange={(e) => {
          const next = Number(e.target.value);
          changeSound((settings) => withVolume(settings, kind, next));
        }}
      />
      <button
        type="button"
        className="icon-button"
        aria-label={`${muted ? 'Unmute' : 'Mute'} ${name.toLowerCase()}`}
        aria-describedby={`${id}-state`}
        onClick={() => {
          changeSound((settings) => withMute(settings, kind, !muted));
          playSound('ui.toggle');
        }}
      >
        <Icon size={20} aria-hidden="true" />
      </button>
      <span id={`${id}-state`} hidden>
        {name} {muted ? 'muted' : 'on'}
      </span>
      {elsewhere && (
        <p className="hint" id={`${id}-elsewhere`}>
          At this table, music plays only on the Storyteller’s device.
        </p>
      )}
    </div>
  );
}
