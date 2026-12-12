'use client';
import { useEffect, useState } from 'react';
import { load, social } from './api';
import { defaultPrivacy, type Privacy } from '@/lib/social/privacy-options';
import { BubblePicker } from '@/components/bubble-picker';

const VISIBILITY = [
  { value: 'public', label: 'Public' },
  { value: 'friends', label: 'Friends' },
  { value: 'private', label: 'Private' },
];
const REQUESTS = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'nobody', label: 'Nobody' },
];
const INVITES = [
  { value: 'friends', label: 'Friends' },
  { value: 'nobody', label: 'Nobody' },
];

export function PrivacySettings() {
  const [settings, setSettings] = useState<Privacy>(defaultPrivacy);
  const [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void load<{ privacy: Privacy }>('/api/social')
      .then((v) => {
        if (active) {
          setSettings(v.privacy);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  async function save() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await social({ action: 'privacy', privacy: settings });
      setMessage('Privacy settings saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save settings.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel privacy-settings">
      <p className="eyebrow">PROFILE PRIVACY</p>
      <h2>Choose what you share.</h2>
      <p className="muted">
        Public means any signed-in player. Friends means accepted friends.
        Private means only you. Blocking hides your record and history in both
        directions.
      </p>
      {/* FEAR-68: bubble pickers instead of dropdowns. */}
      {(['stats', 'history'] as const).map((key) => (
        <BubblePicker
          key={key}
          label={key === 'stats' ? 'Statistics, level & Elo' : 'Match history'}
          kind="plain"
          options={VISIBILITY}
          value={settings[key]}
          disabled={!loaded || busy}
          onChange={(v) => {
            setMessage('');
            setSettings({ ...settings, [key]: v as Privacy[typeof key] });
          }}
        />
      ))}
      <BubblePicker
        label="Friend requests"
        kind="plain"
        options={REQUESTS}
        value={settings.requests}
        disabled={!loaded || busy}
        onChange={(v) =>
          setSettings({ ...settings, requests: v as Privacy['requests'] })
        }
      />
      <BubblePicker
        label="Game invitations"
        kind="plain"
        options={INVITES}
        value={settings.invites}
        disabled={!loaded || busy}
        onChange={(v) =>
          setSettings({ ...settings, invites: v as Privacy['invites'] })
        }
      />
      <button
        className="primary"
        disabled={!loaded || busy}
        onClick={() => void save()}
      >
        {busy ? 'Saving…' : 'Save privacy settings'}
      </button>
      {message && <output>{message}</output>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
