'use client';
import { useId, useState } from 'react';
import { useAccount, type SwitchSetting } from './account-context';
import { whyNotSaved } from './setting-saver';
import { playSound } from './sound';

/** A control's own saves: the reason the last one failed, to show beside it. */
export function useSaving() {
  const [error, setError] = useState('');
  const save = (saving: Promise<void>) => {
    setError('');
    return saving.catch((reason: unknown) => setError(whyNotSaved(reason)));
  };
  return { error, save };
}

/** One of the player's own settings, wherever a control for it stands. */
export function useSetting(setting: SwitchSetting) {
  const { state, error: unread, preferences, changeSetting } = useAccount();
  const { error, save } = useSaving();
  return {
    on: preferences[setting],
    // Until the account answers, what shows is the default.
    ready: !!state || !!unread,
    set: (on: boolean) => save(changeSetting(setting, on)),
    error,
  };
}

/** A switch with its name, and under it why its last change went back. */
export function SwitchRow({
  label,
  note,
  on,
  disabled,
  error,
  onChange,
}: {
  label: string;
  note?: string;
  on: boolean;
  disabled?: boolean;
  error?: string;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="setting-row">
      <label className="check-setting">
        <input
          type="checkbox"
          checked={on}
          disabled={disabled}
          aria-labelledby={`${id}-name`}
          aria-describedby={note ? `${id}-note` : undefined}
          onChange={(event) => {
            onChange(event.target.checked);
            playSound('ui.toggle');
          }}
        />
        <span>
          <span id={`${id}-name`}>{label}</span>
          {note && <small id={`${id}-note`}>{note}</small>}
        </span>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** The switch of one setting, saved the moment it is tapped. */
export function SettingSwitch({
  setting,
  label,
}: {
  setting: SwitchSetting;
  label: string;
}) {
  const { on, ready, set, error } = useSetting(setting);
  return (
    <SwitchRow
      label={label}
      on={on}
      disabled={!ready}
      error={error}
      onChange={(next) => void set(next)}
    />
  );
}
