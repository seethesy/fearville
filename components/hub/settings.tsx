'use client';
import { Fragment, useEffect, useState, type CSSProperties } from 'react';
import { useAccount, accountAction } from './account-context';
import { load, social } from '@/components/social/api';
import { defaultPrivacy, type Privacy } from '@/lib/social/privacy-options';
import { RoleTipsToggle } from '@/components/role-tips';
import { BubblePicker } from '@/components/bubble-picker';
import { ActionLabel } from '@/components/action-label';
import { useDone } from '@/hooks/use-tap';
import { useMusicElsewhere } from '@/components/table-atmosphere';
import { playSound } from './sound';
const VISIBILITY = [
  { value: 'public', label: 'Public' },
  { value: 'friends', label: 'Friends' },
  { value: 'private', label: 'Only me' },
];
const INVITES = [
  { value: 'friends', label: 'Friends' },
  { value: 'nobody', label: 'Nobody' },
];
export function SettingsPanel() {
  const { state, preferences, preview, refresh } = useAccount();
  // Privacy, online status and saving belong to an account. Signed out, the
  // dialog keeps only the settings that work on this device.
  const signedIn = !!state?.account;
  const [privacy, setPrivacy] = useState(defaultPrivacy),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  const [done, finish] = useDone();
  const musicElsewhere = useMusicElsewhere();
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    void load<{ privacy: Privacy }>('/api/social')
      .then((v) => {
        if (live) {
          setPrivacy(v.privacy);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [signedIn]);
  async function save() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await accountAction({ action: 'preferences', settings: preferences });
      await social({ action: 'privacy', privacy });
      await refresh();
      await finish();
      setMessage('Settings saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel settings-panel">
      <h2>Sound & comfort</h2>
      {(['music', 'sfx'] as const).map((key) => (
        <Fragment key={key}>
          <label className="mixer-field">
            <span>
              {key === 'music' ? 'Music' : 'Sound effects'}
              <output>{preferences[key]}%</output>
            </span>
            <input
              type="range"
              aria-label={
                key === 'music' ? 'Music volume' : 'Sound effects volume'
              }
              aria-describedby={
                key === 'music' && musicElsewhere
                  ? 'music-elsewhere'
                  : undefined
              }
              min="0"
              max="100"
              value={preferences[key]}
              style={{ '--fill': `${preferences[key]}%` } as CSSProperties}
              onChange={(e) =>
                preview({ ...preferences, [key]: Number(e.target.value) })
              }
            />
          </label>
          {key === 'music' && musicElsewhere && (
            <p className="hint" id="music-elsewhere">
              At this table, music plays only on the Storyteller’s device.
            </p>
          )}
        </Fragment>
      ))}
      {(
        [
          ['muteInBackground', 'Mute when the app is in the background'],
          ['reducedMotion', 'Reduce motion'],
          ['largerText', 'Larger text'],
          ['keepAwake', 'Keep screen awake during games'],
          ...(signedIn
            ? ([['showOnline', 'Show online status to friends']] as const)
            : []),
        ] as const
      ).map(([key, label]) => (
        <label className="check-setting" key={key}>
          <input
            type="checkbox"
            checked={preferences[key]}
            onChange={(e) => {
              preview({ ...preferences, [key]: e.target.checked });
              playSound('ui.toggle');
            }}
          />
          <span>{label}</span>
        </label>
      ))}
      <h2>Role tips</h2>
      <RoleTipsToggle />
      {state && !signedIn && (
        <p className="hint">
          Sign in to keep these settings on your account and to choose privacy
          and social options.
        </p>
      )}
      {signedIn && (
        <>
          <h2>Privacy & social</h2>
          <label className="check-setting">
            <input
              type="checkbox"
              disabled={!loaded}
              checked={privacy.stats === 'public'}
              onChange={(e) =>
                setPrivacy({
                  ...privacy,
                  stats: e.target.checked ? 'public' : 'friends',
                })
              }
            />
            <span>
              Public profile statistics
              <small>
                Controls access to your statistics. Your username remains
                searchable.
              </small>
            </span>
          </label>
          <label className="check-setting">
            <input
              type="checkbox"
              disabled={!loaded}
              checked={privacy.requests === 'everyone'}
              onChange={(e) =>
                setPrivacy({
                  ...privacy,
                  requests: e.target.checked ? 'everyone' : 'nobody',
                })
              }
            />
            <span>Receive friend requests</span>
          </label>
          {/* Bubble pickers instead of dropdowns. */}
          <BubblePicker
            label="Record visibility"
            kind="plain"
            options={VISIBILITY}
            value={privacy.stats}
            disabled={!loaded}
            onChange={(v) =>
              setPrivacy({ ...privacy, stats: v as Privacy['stats'] })
            }
          />
          <BubblePicker
            label="Game history visibility"
            kind="plain"
            options={VISIBILITY}
            value={privacy.history}
            disabled={!loaded}
            onChange={(v) =>
              setPrivacy({ ...privacy, history: v as Privacy['history'] })
            }
          />
          <BubblePicker
            label="Game invitations"
            kind="plain"
            options={INVITES}
            value={privacy.invites}
            disabled={!loaded}
            onChange={(v) =>
              setPrivacy({ ...privacy, invites: v as Privacy['invites'] })
            }
          />
          <p className="hint">
            Detailed recaps are only accessible to participants. Blocking hides
            your profile record and history in both directions.
          </p>
          <button
            className="primary"
            disabled={busy || !loaded}
            onClick={() => void save()}
          >
            <ActionLabel
              state={done ? 'done' : busy ? 'sending' : 'idle'}
              sending="Saving…"
              done="Saved"
            >
              Save settings
            </ActionLabel>
          </button>
          {message && <output className="success">{message}</output>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
