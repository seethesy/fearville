'use client';
import AppLink from '@/components/app-link';
import { useEffect, useState } from 'react';
import { HubShell } from '@/components/hub/shell';
import { AccountPanel } from '@/components/account-panel';
import { TrustBalance } from '@/components/trust-balance';
import { useAccount, accountAction } from '@/components/hub/account-context';
import { AccountProfile } from '@/components/hub/account-profile';
import {
  AccountHistory,
  type AccountRecord,
} from '@/components/hub/account-history';
import { AccountSettings } from '@/components/hub/account-settings';
import { useSectionTutorial } from '@/components/tutorials/provider';
import { load } from '@/components/social/api';
import { goFromHere, keepAddress } from '@/lib/page-change';
/** The tab the address names. The page renders only in the browser, once the
    account is known. */
function openingTab() {
  const tab =
    typeof location === 'undefined'
      ? null
      : new URLSearchParams(location.search).get('tab');
  return tab === 'history' || tab === 'settings' ? tab : 'profile';
}
export default function Account() {
  const { state, refresh, error: accountError } = useAccount();
  const [view, setView] = useState<AccountRecord | null>(null),
    [tab, setTab] = useState(openingTab),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  // /stats opens the History tab of this page.
  useSectionTutorial(tab === 'history' ? 'stats' : 'account');
  useEffect(() => {
    const timer = setTimeout(() => {
      const problem = new URLSearchParams(location.search).get('error');
      if (problem) setError(problem);
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  const accountId = state?.account?.id;
  useEffect(() => {
    let live = true;
    if (accountId)
      void load<AccountRecord>('/api/social')
        .then((data) => {
          if (live) setView(data);
        })
        .catch((e) => {
          if (live) setError(e.message);
        });
    return () => {
      live = false;
    };
  }, [accountId]);
  async function act(action: string, seat?: string, confirm?: string) {
    const go = goFromHere();
    setBusy(true);
    setError('');
    try {
      await accountAction({ action, seat, confirm });
      if (action === 'resume') go('/table');
      else if (action === 'signout' || action === 'delete')
        location.assign('/');
      else await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update account.');
    } finally {
      setBusy(false);
    }
  }
  function selectTab(value: string) {
    setTab(value);
    keepAddress('/account?tab=' + value);
  }
  return (
    <HubShell
      active="Profile"
      place={tab === 'profile' ? 'lake' : 'far-hills'}
      title={
        tab === 'settings' ? 'Your preferences.' : 'Your place in the town.'
      }
    >
      <TrustBalance />
      <fieldset className="account-tabs tab-row" aria-label="Account sections">
        <button
          className={tab === 'profile' ? 'active' : ''}
          onClick={() => selectTab('profile')}
        >
          Profile
        </button>
        <button
          className={tab === 'history' ? 'active' : ''}
          onClick={() => selectTab('history')}
        >
          History
        </button>
        {tab === 'settings' && (
          <button className="active" onClick={() => selectTab('settings')}>
            Settings
          </button>
        )}
      </fieldset>
      {(error || accountError) && (
        <p className="error" role="alert">
          {error || accountError}
        </p>
      )}
      {!state ? (
        <output>Loading your account…</output>
      ) : !state.account ? (
        <section className="panel">
          <h2>Make yourself at home.</h2>
          <AccountPanel />
          <AppLink className="quiet-link" href="/">
            Continue as guest →
          </AppLink>
        </section>
      ) : (
        <>
          {tab === 'profile' && (
            <AccountProfile
              key={state.account.id}
              account={state.account.id}
              view={view}
            />
          )}
          {tab === 'history' && (
            <AccountHistory state={state} view={view} busy={busy} act={act} />
          )}
          {tab === 'settings' && (
            <AccountSettings
              email={state.account.email}
              busy={busy}
              error={error}
              act={(action, confirm) => act(action, undefined, confirm)}
            />
          )}
        </>
      )}
    </HubShell>
  );
}
