'use client';
import AppLink from '@/components/app-link';
import { useEffect, useState } from 'react';
import type { ProfileDefaults } from '@/lib/accounts/preferences';
import { ReviewSignIn } from '@/components/review-sign-in';
import { TrustBalance } from '@/components/trust-balance';
import { useAccount } from '@/components/hub/account-context';
import { signIn } from '@/lib/accounts/sign-in';
export type AccountView = {
  account: {
    role?: 'admin' | 'player';
    id: string;
    name: string;
    email: string;
    handle: string | null;
    handleChangedAt: number | null;
  } | null;
  items?: string[];
  warning?: string;
  profile?: ProfileDefaults;
  providers: { google: boolean; apple: boolean };
  /** Whether a signed-out visitor is offered the App Review form (staging). */
  reviewSignIn?: boolean;
  connections: string[];
  seats: {
    role?: 'admin' | 'player';
    id: string;
    code: string;
    player: string;
    host: number;
    phase: string;
    hostName: string;
    script?: string;
    /** How many players are seated. */
    players?: number;
  }[];
  pending: { puzzles?: number; requests: number; invites: number };
  /** Whether this environment sends notifications to the iPhone app. */
  push?: boolean;
  /** Present while the admin browses the normal UI. */
  adminView?: { viewer: string };
};
async function readAccount() {
  const r = await fetch('/api/accounts', { cache: 'no-store' });
  return r.ok ? ((await r.json()) as AccountView) : null;
}
export function AccountPanel({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<AccountView | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const { refresh } = useAccount();
  useEffect(() => {
    let live = true;
    void readAccount()
      .then((view) => {
        if (view && live) setState(view);
      })
      .catch(() => {
        if (live)
          setError(
            'Account service is unavailable. Guest play is still available.',
          );
      });
    return () => {
      live = false;
    };
  }, []);
  // The page around this panel reads the shared account state.
  async function showAccount() {
    const [view] = await Promise.all([readAccount(), refresh()]);
    if (!view?.account)
      throw Error('Could not load your account. Please try again.');
    setState(view);
  }
  async function signin(provider: 'google' | 'apple') {
    setBusy(true);
    setError('');
    try {
      const outcome = await signIn(provider, !!state?.account);
      // The browser is leaving for the provider: the buttons stay disabled.
      if (outcome === 'leaving') return;
      if (outcome === 'signed-in') await showAccount();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed.');
    }
    setBusy(false);
  }
  return (
    <div className="account-panel">
      {!state?.account && (
        <p>
          <strong>Sign in or create an account</strong>
        </p>
      )}
      {state?.account ? (
        <>
          {state.warning && (
            <p role="alert">Account warning: {state.warning}</p>
          )}
          <p>
            Signed in as <strong>{state.account.name}</strong>
            {state.account.handle && (
              <span className="muted"> · @{state.account.handle}</span>
            )}
          </p>
          <div className="social-links">
            <TrustBalance accountId={state.account.id} />
            <AppLink href="/account" className="quiet-link">
              Account & saved games →
            </AppLink>
            <AppLink href="/friends" className="quiet-link">
              Friends
              {state.pending.invites + state.pending.requests > 0 && (
                <span className="count">
                  {state.pending.invites + state.pending.requests}
                </span>
              )}{' '}
              →
            </AppLink>
            <AppLink href="/stats" className="quiet-link">
              Your record →
            </AppLink>
          </div>
          {state.pending.invites > 0 && (
            <p className="invite-callout">
              <AppLink href="/friends">
                {state.pending.invites === 1
                  ? 'A friend invited you to a table.'
                  : `${state.pending.invites} friends invited you to tables.`}{' '}
                Join →
              </AppLink>
            </p>
          )}
        </>
      ) : (
        <>
          <p className="muted">
            Create an account or sign in to recover your games across devices.
          </p>
          <div className="provider-buttons">
            {(['google', 'apple'] as const).map((provider) => (
              <button
                className="secondary"
                key={provider}
                disabled={busy || !state?.providers[provider]}
                onClick={() => void signin(provider)}
              >
                Continue with {provider === 'google' ? 'Google' : 'Apple'}
              </button>
            ))}
          </div>
          <p className="hint">
            By continuing you agree to the{' '}
            <AppLink href="/terms">terms and community rules</AppLink>.
            Fearville has no tolerance for abusive or objectionable content.
          </p>
          {state && !state.providers.google && !state.providers.apple && (
            <p className="hint">
              Account sign-in is not available yet. You can play as a guest
              below.
            </p>
          )}
          {state?.reviewSignIn && <ReviewSignIn onSignedIn={showAccount} />}
        </>
      )}
      {!compact && state?.account && (
        <div className="provider-buttons">
          {(['google', 'apple'] as const).map((provider) => (
            <button
              key={provider}
              className="secondary"
              disabled={
                busy ||
                state.connections.includes(provider) ||
                !state.providers[provider]
              }
              onClick={() => void signin(provider)}
            >
              {state.connections.includes(provider)
                ? 'Connected to '
                : 'Connect '}
              {provider === 'google' ? 'Google' : 'Apple'}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
