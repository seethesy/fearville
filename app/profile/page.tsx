'use client';
import { LoadingProfile, LoadError } from '@/components/loading';
import { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import AppLink from '@/components/app-link';
import { Level, ProfileHead, sailorOf } from '@/components/hub/profile-head';
import { HubShell } from '@/components/hub/shell';
import { showNotice } from '@/components/short-notice';
import { load, social, type PublicAccount } from '@/components/social/api';
import {
  ConfirmParting,
  type Parting,
} from '@/components/social/confirm-parting';
import { RecentGames } from '@/components/social/games';
import { Record, type Stats } from '@/components/social/record';
import { ReportDialog } from '@/components/social/report-dialog';
import { useSectionTutorial } from '@/components/tutorials/provider';
import { Sheet } from '@/components/ui/sheet';
import type { RecentGame } from '@/lib/social/stats';
import { countOf } from '@/lib/utils';

type Profile = {
  account: PublicAccount;
  relation:
    | 'self'
    | 'none'
    | 'friends'
    | 'requested'
    | 'incoming'
    | 'blocked'
    | 'unavailable';
  games: number | null;
  canRequest: boolean;
  recent: RecentGame[] | null;
  stats: Stats | null;
  together: number;
};

/** What the viewer can do about this player, by where the two stand. */
function Relation({
  profile: { account, relation, canRequest },
  busy,
  act,
  onPart,
  onReport,
}: {
  profile: Profile;
  busy: boolean;
  act: (body: globalThis.Record<string, unknown>, done?: string) => void;
  onPart: (parting: Parting) => void;
  onReport: () => void;
}) {
  if (relation === 'self')
    return (
      <AppLink className="secondary full" href="/account">
        This is you. Open your profile
      </AppLink>
    );
  return (
    <div className="profile-actions">
      {canRequest && (
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            act(
              { action: 'request', handle: account.handle },
              'Friend request sent.',
            )
          }
        >
          Add friend
        </button>
      )}
      {relation === 'none' && !canRequest && (
        <span className="status-pill">Not accepting friend requests</span>
      )}
      {relation === 'incoming' && (
        <button
          className="primary"
          disabled={busy}
          onClick={() => act({ action: 'accept', account: account.id })}
        >
          Accept friend request
        </button>
      )}
      {relation === 'requested' && (
        <span className="status-pill">Request sent</span>
      )}
      {relation === 'friends' && (
        <button
          className="secondary"
          disabled={busy}
          onClick={() => onPart({ action: 'remove', account })}
        >
          Remove friend
        </button>
      )}
      {relation === 'blocked' ? (
        <button
          className="secondary"
          disabled={busy}
          onClick={() => act({ action: 'unblock', account: account.id })}
        >
          Unblock
        </button>
      ) : (
        <button
          className="danger"
          disabled={busy}
          onClick={() => onPart({ action: 'block', account })}
        >
          Block
        </button>
      )}
      {account.handle && (
        <button className="secondary" disabled={busy} onClick={onReport}>
          Report
        </button>
      )}
    </div>
  );
}

// Another player's profile, addressed by username: /profile?handle=name
export default function ProfilePage() {
  useSectionTutorial('profile');
  const [profile, setProfile] = useState<Profile | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [parting, setParting] = useState<Parting | null>(null),
    [record, setRecord] = useState(false),
    [reporting, setReporting] = useState(false),
    [handle, setHandle] = useState('');
  async function refresh(h: string) {
    try {
      setProfile(
        await load<Profile>(
          '/api/social/profile?handle=' + encodeURIComponent(h),
        ),
      );
      setError('');
    } catch (e) {
      setProfile(null);
      setError(e instanceof Error ? e.message : 'Could not load.');
    }
  }
  useEffect(() => {
    const id = setTimeout(() => {
      const h = new URLSearchParams(location.search).get('handle') || '';
      setHandle(h);
      if (h) void refresh(h);
      else setError('No player selected.');
    }, 0);
    return () => clearTimeout(id);
  }, []);
  async function act(body: globalThis.Record<string, unknown>, done?: string) {
    setBusy(true);
    setError('');
    try {
      await social(body);
      await refresh(handle);
      if (done) showNotice(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(false);
      setParting(null);
    }
  }
  const a = profile?.account;
  const stats = profile?.stats;
  return (
    <HubShell
      active="Social"
      place="lake"
      sailor={a && sailorOf(a.avatar, a.id, stats)}
    >
      <div className="account-head">
        <AppLink
          className="icon-button"
          href="/friends"
          aria-label="Back to friends"
        >
          <ChevronLeft size={26} aria-hidden="true" />
        </AppLink>
        {stats && (
          <div className="account-standing">
            <Level stats={stats} />
          </div>
        )}
      </div>
      {!a && <h1 className="sr-only">Player profile</h1>}
      {!profile && !error && <LoadingProfile />}
      {!profile && error && handle ? (
        <LoadError
          message={error}
          retry={() => {
            setError('');
            void refresh(handle);
          }}
        />
      ) : (
        error && (
          <p className="error" role="alert">
            {error}
          </p>
        )
      )}
      {profile && a && (
        <>
          <ProfileHead
            name={a.name}
            handle={a.handle}
            stats={profile.stats}
            heading="h1"
          />
          <div className="profile-below">
            {!!profile.together && (
              <p className="muted">
                {countOf(profile.together, 'game')} played with you
              </p>
            )}
            <Relation
              profile={profile}
              busy={busy}
              act={(body, done) => void act(body, done)}
              onPart={setParting}
              onReport={() => setReporting(true)}
            />
            {!!profile.games && (
              <button
                type="button"
                className="secondary full"
                onClick={() => setRecord(true)}
              >
                Full record
              </button>
            )}
            <section className="panel">
              <h2>Games</h2>
              {profile.recent ? (
                <RecentGames
                  games={profile.recent}
                  handle={a.handle ?? undefined}
                />
              ) : (
                <p className="muted">This player’s games are private.</p>
              )}
            </section>
          </div>
          {stats && (
            <Sheet
              open={record}
              onOpenChange={setRecord}
              title={`${a.name}’s record`}
            >
              <Record stats={stats} />
            </Sheet>
          )}
          {reporting && a.handle && (
            <ReportDialog
              open
              onOpenChange={setReporting}
              title={`Report @${a.handle}`}
              target={{ kind: 'player', handle: a.handle }}
            />
          )}
        </>
      )}
      <ConfirmParting
        parting={parting}
        busy={busy}
        onCancel={() => setParting(null)}
        onConfirm={({ action, account }) =>
          void act({ action, account: account.id })
        }
      />
    </HubShell>
  );
}
