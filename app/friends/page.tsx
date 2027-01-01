'use client';
import { LoadingList, LoadError } from '@/components/loading';
import { useCallback, useEffect, useState } from 'react';
import AppLink from '@/components/app-link';
import { useAccount } from '@/components/hub/account-context';
import { HubShell } from '@/components/hub/shell';
import { AddFriend } from '@/components/social/add-friend';
import { load, social } from '@/components/social/api';
import { Campfire } from '@/components/social/campfire';
import {
  ConfirmParting,
  type Parting,
} from '@/components/social/confirm-parting';
import { FriendCard } from '@/components/social/friend-card';
import {
  FriendList,
  Letters,
  lettersIn,
  OtherPlayers,
  type SocialView,
} from '@/components/social/social-lists';
import { PushOffer } from '@/components/push-offer';
import { TakeASeat } from '@/components/take-a-seat';
import { useSectionTutorial } from '@/components/tutorials/provider';
import type { IncomingInvite } from '@/lib/social/invites';

/** How often the page asks again who is there. */
const REFRESH = 15_000;

/** The player's social picture and what time it is told for, kept fresh. */
function useSocial(account: string | undefined) {
  const [read, setRead] = useState<{ view: SocialView; now: number }>();
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      const view = await load<SocialView>('/api/social');
      // Friends who are here come first; the rest keep their order.
      view.friends.sort((a, b) => Number(b.online) - Number(a.online));
      setRead({ view, now: Date.now() });
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load.');
    }
  }, []);
  useEffect(() => {
    if (!account) return;
    const first = setTimeout(() => void refresh(), 0);
    const id = setInterval(() => void refresh(), REFRESH);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [account, refresh]);
  return { ...read, error, refresh };
}

export default function Friends() {
  useSectionTutorial('friends');
  const { state, error: accountError, refresh: retryAccount } = useAccount();
  const account = state?.account;
  const { view, now = 0, error, refresh } = useSocial(account?.id);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string>();
  const [joining, setJoining] = useState<IncomingInvite>();
  const [parting, setParting] = useState<Parting | null>(null);
  const friend = view?.friends.find(({ id }) => id === open);
  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setFailed('');
    try {
      await social(body);
      await refresh();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(false);
      setParting(null);
    }
  }
  const others = {
    busy,
    act: (body: Record<string, unknown>) => void act(body),
  };
  return (
    <HubShell active="Social">
      <h1 className="sr-only">Social</h1>
      {state && !account && (
        <>
          <div className="campfire" />
          <section className="panel entry-panel campfire-page">
            <h2>Friends sit here</h2>
            <p className="muted">
              Sign in to choose a username, add friends and invite them to your
              tables.
            </p>
            <AppLink className="primary full" href="/account">
              Sign in
            </AppLink>
          </section>
        </>
      )}
      {(!state || (account && !view)) && (
        <>
          <div className="campfire" />
          <div className="campfire-page">
            {!state && accountError ? (
              <LoadError message={accountError} retry={retryAccount} />
            ) : error ? (
              <LoadError message={error} retry={refresh} />
            ) : (
              <LoadingList />
            )}
          </div>
        </>
      )}
      {account && view && (
        <>
          <Campfire
            me={{
              id: account.id,
              avatar: state.profile?.avatar,
              backdrop: state.profile?.backdrop,
            }}
            friends={view.friends}
            now={now}
            onOpen={({ id }) => setOpen(id)}
          />
          <div className="campfire-page">
            {(failed || error) && (
              <p className="error" role="alert">
                {failed || error}
              </p>
            )}
            <Letters
              {...others}
              view={view}
              onJoin={setJoining}
              onPart={setParting}
            />
            <FriendList
              friends={view.friends}
              now={now}
              first={!lettersIn(view)}
              onOpen={({ id }) => setOpen(id)}
              onAdd={() => setAdding(true)}
            />
            <PushOffer>
              Your phone can tell you when a friend invites you to a table.
            </PushOffer>
            <OtherPlayers
              {...others}
              title="Requests sent"
              accounts={view.outgoing}
              action="dismiss"
              label="Cancel"
            />
            <OtherPlayers
              {...others}
              title="Blocked"
              accounts={view.blocked}
              action="unblock"
              label="Unblock"
            />
          </div>
        </>
      )}
      {friend && (
        <FriendCard
          friend={friend}
          now={now}
          onClose={() => setOpen(undefined)}
        />
      )}
      {adding && (
        <AddFriend
          handle={account?.handle ?? null}
          onClose={() => setAdding(false)}
          onAdded={refresh}
        />
      )}
      {joining && (
        <TakeASeat
          code={joining.code}
          invite={joining.id}
          onClose={() => setJoining(undefined)}
        />
      )}
      <ConfirmParting
        parting={parting}
        busy={busy}
        onCancel={() => setParting(null)}
        onConfirm={({ action, account: { id } }) =>
          void act({ action, account: id })
        }
      />
    </HubShell>
  );
}
