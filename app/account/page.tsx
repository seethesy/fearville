'use client';
import AppLink from '@/components/app-link';
import { History, Settings, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { HubShell } from '@/components/hub/shell';
import { AccountPanel } from '@/components/account-panel';
import { TrustBalance } from '@/components/trust-balance';
import { useAccount, accountAction } from '@/components/hub/account-context';
import { Level, sailorOf } from '@/components/hub/profile-head';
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
const TABS = [
  { id: 'profile', name: 'Profile', Icon: UserRound },
  { id: 'history', name: 'History', Icon: History },
  { id: 'settings', name: 'Account settings', Icon: Settings },
];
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
  const account = state?.account;
  const accountId = account?.id;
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
      sailor={
        account
          ? sailorOf(state.profile?.avatar, account.id, view?.stats)
          : undefined
      }
    >
      <div className="account-head">
        <h1 className="sr-only">{TABS.find(({ id }) => id === tab)!.name}</h1>
        {account && (
          <fieldset className="account-tabs" aria-label="Account pages">
            {TABS.map(({ id, name, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                aria-label={name}
                onClick={() => selectTab(id)}
              >
                <Icon size={24} aria-hidden="true" />
                <span aria-hidden="true">{name}</span>
              </button>
            ))}
          </fieldset>
        )}
        {(!account || tab === 'profile') && (
          <div className="account-standing">
            {view && <Level stats={view.stats} />}
            <TrustBalance />
          </div>
        )}
      </div>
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
            <AccountProfile key={state.account.id} state={state} view={view} />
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
