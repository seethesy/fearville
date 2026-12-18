'use client';
import { LoaderCircle } from 'lucide-react';
import { UiText } from './ui-text';
import { useEffect, useId, useState } from 'react';
import { useAccount, accountAction } from './hub/account-context';

// Guests keep one tips setting per device; signed-in players keep it on
// their account.
const guestKey = 'fearville:role-tips:account';
const changedEvent = 'fearville:role-tips-changed';

export function useRoleTipsSetting() {
  const { state, preferences, preview } = useAccount();
  const [guestEnabled, setGuestEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const account = !!state?.account;
  useEffect(() => {
    if (account) return;
    const read = () => {
      try {
        setGuestEnabled(localStorage.getItem(guestKey) !== 'false');
      } catch {
        setGuestEnabled(true);
      }
    };
    const changed = (event: Event) =>
      setGuestEnabled(
        (event as CustomEvent<{ enabled: boolean }>).detail.enabled,
      );
    read();
    window.addEventListener(changedEvent, changed);
    return () => window.removeEventListener(changedEvent, changed);
  }, [account]);
  const enabled = account ? preferences.showTips : guestEnabled;
  async function setEnabled(next: boolean) {
    if (busy) return;
    setError('');
    if (!account) {
      setGuestEnabled(next);
      try {
        localStorage.setItem(guestKey, String(next));
      } catch {
        /* storage is optional */
      }
      window.dispatchEvent(
        new CustomEvent(changedEvent, { detail: { enabled: next } }),
      );
      return;
    }
    setBusy(true);
    preview({ ...preferences, showTips: next });
    try {
      await accountAction({ action: 'roleTips', enabled: next });
    } catch (e) {
      preview({ ...preferences, showTips: enabled });
      setError(e instanceof Error ? e.message : 'Could not save tips setting.');
    } finally {
      setBusy(false);
    }
  }
  return { enabled, setEnabled, busy, error };
}

export function RoleTipsToggle() {
  const { enabled, setEnabled, busy, error } = useRoleTipsSetting();
  return (
    <div>
      <label className="check-setting">
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(event) => void setEnabled(event.target.checked)}
        />
        <span>Show role tips</span>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function RoleTipsPanel({
  tips,
  script,
  roleId,
}: {
  tips: string[];
  /** With script and role, each tip is editable official text. */
  script?: string;
  roleId?: string;
}) {
  // The button switches the saved tips setting, the same one as the
  // "Show role tips" checkbox in Settings and Help. The tips sit inline in
  // the panel around them, so with the setting off only the button remains.
  const { enabled, setEnabled, busy, error } = useRoleTipsSetting();
  const id = useId();
  if (!tips.length) return null;
  return (
    <section className="role-tips" aria-label="Role tips">
      <div className="role-tips-header">
        <button
          type="button"
          className={'secondary' + (busy ? ' action-pending' : '')}
          aria-expanded={enabled}
          aria-controls={id}
          aria-busy={busy || undefined}
          disabled={busy}
          onClick={() => void setEnabled(!enabled)}
        >
          {busy && (
            <LoaderCircle className="action-spinner" aria-hidden="true" />
          )}
          {enabled ? 'Hide tips' : 'Show tips'}
        </button>
      </div>
      <div id={id} hidden={!enabled}>
        <ul>
          {tips.map((tip, i) => (
            <li key={tip}>
              <UiText
                id={`tips.${script}.${roleId}.${i}`}
                fallback={tip}
                inline
              />
            </li>
          ))}
        </ul>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
