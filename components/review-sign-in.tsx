'use client';
import { useState } from 'react';

/**
 * The App Review sign-in form. The server offers it on staging alone
 * (`reviewSignIn` in the account view). `onSignedIn` reads the account again.
 */
export function ReviewSignIn({
  onSignedIn,
}: {
  onSignedIn: () => Promise<void>;
}) {
  const [username, setUsername] = useState(''),
    [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/accounts/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!response.ok) {
        const { error: reason } = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw Error(reason || 'Sign-in failed.');
      }
      await onSignedIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed.');
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>App Review sign-in</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          Username
          <input
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            maxLength={200}
            required
          />
        </label>
        <label className="field">
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            maxLength={200}
            required
          />
        </label>
        <button className="secondary" disabled={busy}>
          Sign in
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}
