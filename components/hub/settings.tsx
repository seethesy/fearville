'use client';
import { useEffect, useId, useState } from 'react';
import { LogOut } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { accountAction, useAccount } from './account-context';
import { turnOffPush, turnOnPush, usePush } from './push';
import { SettingSwitch, SwitchRow, useSaving } from './setting-switch';
import { BubblePicker } from '@/components/bubble-picker';
import { KeepAwakeToggle } from '@/components/keep-awake-toggle';
import { RoleTipsToggle } from '@/components/role-tips';
import { SoundControls } from '@/components/sound-controls';
import { defaultPrivacy, type Privacy } from '@/lib/social/privacy-options';

const VISIBILITY = [
  { value: 'public', label: 'Public' },
  { value: 'friends', label: 'Friends' },
  { value: 'private', label: 'Only me' },
];

/** A titled group of settings: one row each, on its own frame on a page. */
export function SettingsGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className="settings-group" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <div className="settings-rows">{children}</div>
    </section>
  );
}

/**
 * The player's own settings: on the account page, and in the Settings dialog
 * of every page and of the table. Each change is saved by itself the moment
 * it is made. A guest gets the ones that need no account.
 */
export function SettingsPanel() {
  const { state, error } = useAccount();
  const signedIn = !!state?.account;
  return (
    <>
      {!state && error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <SettingsGroup title="Sound">
        <SoundControls />
        <SettingSwitch
          setting="muteInBackground"
          label="Mute when the app is in the background"
        />
        <SettingSwitch setting="vibration" label="Vibration" />
        <div className="setting-row">
          <p className="hint">
            When time is up at a table in person, players’ phones ring at full
            volume, whatever is set here.
          </p>
        </div>
      </SettingsGroup>
      <SettingsGroup title="Display">
        <SettingSwitch setting="reducedMotion" label="Reduce motion" />
        <SettingSwitch setting="largerText" label="Larger text" />
        <KeepAwakeToggle />
        <RoleTipsToggle />
        <SettingSwitch
          setting="askOnce"
          label="Ask before one-time abilities"
        />
      </SettingsGroup>
      <PushSettings />
      {signedIn && <PrivacySettings />}
      {state && !signedIn && (
        <p className="hint">
          Sign in to keep these settings on your account and to choose privacy
          and social options.
        </p>
      )}
    </>
  );
}

/** In the iPhone app, for a signed-in player: whether this phone is called. */
function PushSettings() {
  const { state } = usePush();
  const { error, save } = useSaving();
  const [busy, setBusy] = useState(false);
  if (state === 'none') return null;
  async function change(on: boolean) {
    setBusy(true);
    await save(on ? turnOnPush().then(() => {}) : turnOffPush());
    setBusy(false);
  }
  return (
    <SettingsGroup title="Notifications">
      <SwitchRow
        label="Notifications on this phone"
        note={
          state === 'blocked'
            ? 'Off for Fearville in your iPhone’s Settings, under Notifications. Turn them on there first.'
            : 'When night falls, a vote opens, it is your turn or a friend invites you.'
        }
        on={state === 'on'}
        disabled={busy || state === 'blocked'}
        error={error}
        onChange={(on) => void change(on)}
      />
    </SettingsGroup>
  );
}

export function SignOutButton({ disabled = false }: { disabled?: boolean }) {
  const { state } = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!state?.account) return null;
  async function signOut() {
    setBusy(true);
    setError('');
    try {
      await accountAction({ action: 'signout' });
      location.replace('/');
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : 'Unable to sign out.');
    }
  }
  return (
    <div className="setting-row setting-actions">
      <button
        type="button"
        className={busy ? 'secondary action-pending' : 'secondary'}
        disabled={disabled || busy}
        onClick={() => void signOut()}
      >
        <ActionLabel state={busy ? 'sending' : 'idle'} sending="Signing out…">
          <LogOut size={18} aria-hidden="true" />
          Sign out
        </ActionLabel>
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function PrivacySettings() {
  const { load } = useAccount().privacy;
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    void load().catch((reason) => {
      if (live)
        setError(
          reason instanceof Error ? reason.message : 'Could not load these.',
        );
    });
    return () => {
      live = false;
    };
  }, [load]);
  return (
    <SettingsGroup title="Privacy">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <SettingSwitch
        setting="showOnline"
        label="Show online status to friends"
      />
      <PrivacySwitch
        choice="requests"
        on="everyone"
        label="Receive friend requests"
      />
      <PrivacySwitch
        choice="invites"
        on="friends"
        label="Receive game invitations"
        note="From friends only. Turning this off withdraws the ones waiting for you."
      />
      <VisibilityPicker
        choice="stats"
        label="Record visibility"
        note="Public also lists you on the Global Leaderboard in the Puzzle Room. Anyone can still find your username."
      />
      <VisibilityPicker
        choice="history"
        label="Game history visibility"
        note="Only the players of a game can open its detailed recap. Blocking someone hides your record and history from each other."
      />
    </SettingsGroup>
  );
}

function PrivacySwitch<K extends 'requests' | 'invites'>({
  choice,
  on,
  ...row
}: {
  choice: K;
  /** The choice that means on; off is nobody. */
  on: Privacy[K];
  label: string;
  note?: string;
}) {
  const { choices, change } = useAccount().privacy;
  const { error, save } = useSaving();
  return (
    <SwitchRow
      {...row}
      on={(choices ?? defaultPrivacy)[choice] === on}
      disabled={!choices}
      error={error}
      onChange={(next) =>
        void save(change(choice, next ? on : ('nobody' as Privacy[K])))
      }
    />
  );
}

function VisibilityPicker({
  choice,
  label,
  note,
}: {
  choice: 'stats' | 'history';
  label: string;
  note: string;
}) {
  const { choices, change } = useAccount().privacy;
  const { error, save } = useSaving();
  return (
    <div className="setting-row">
      <BubblePicker
        label={label}
        kind="plain"
        options={VISIBILITY}
        value={(choices ?? defaultPrivacy)[choice]}
        disabled={!choices}
        onChange={(next) =>
          void save(change(choice, next as Privacy[typeof choice]))
        }
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="hint">{note}</p>
    </div>
  );
}
