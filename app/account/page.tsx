'use client';
import { LoadingList, LoadingProfile, LoadError } from '@/components/loading';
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
  const [record, setRecord] = useState<{
      owner: string;
      view?: AccountRecord;
      error?: string;
    }>(),
    [attempt, setAttempt] = useState(0),
    [tab, setTab] = useState(openingTab),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  // The stats route shares the profile and its record.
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
  const own = record?.owner === accountId ? record : undefined;
  const view = own?.view;
  useEffect(() => {
    let live = true;
    if (accountId)
      void load<AccountRecord>('/api/social')
        .then((data) => {
          if (live) setRecord({ owner: accountId, view: data });
        })
        .catch((e) => {
          if (live)
            setRecord({
              owner: accountId,
              error: e.message || 'Could not load your games.',
            });
        });
    return () => {
      live = false;
    };
  }, [accountId, attempt]);
  async function act(action: string, seat?: string, confirm?: string) {
    const go = goFromHere();
    setBusy(true);
    setError('');
    try {
      await accountAction({ action, seat, confirm });
      if (action === 'resume') go('/table');
      else if (action === 'delete') location.assign('/');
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
        {state && (!account || tab === 'profile') && (
          <div className="account-standing">
            {view && <Level stats={view.stats} />}
            <TrustBalance announce={!!view || !!own?.error} />
          </div>
        )}
      </div>
      {state && (error || accountError) && (
        <p className="error" role="alert">
          {error || accountError}
        </p>
      )}
      {!state && accountError ? (
        <LoadError message={accountError} retry={refresh} />
      ) : state && !state.account ? (
        <section className="panel">
          <h2>Make yourself at home.</h2>
          <AccountPanel />
          <AppLink className="quiet-link" href="/">
            Continue as guest →
          </AppLink>
        </section>
      ) : !state?.account || (!view && tab !== 'settings') ? (
        own?.error ? (
          <LoadError
            message={own.error}
            retry={() => {
              setRecord(undefined);
              setAttempt((n) => n + 1);
            }}
          />
        ) : tab === 'history' ? (
          <div className="history-page">
            <section>
              <h2>Games</h2>
              <LoadingList />
            </section>
          </div>
        ) : tab === 'settings' ? (
          <LoadingList />
        ) : (
          <LoadingProfile />
        )
      ) : (
        <>
          {tab === 'profile' && view && (
            <AccountProfile key={state.account.id} state={state} view={view} />
          )}
          {tab === 'history' && view && (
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
