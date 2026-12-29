'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Brand } from './hub/shell';
import { NavShell } from './nav-shell';
import { Scene } from './scene';
import {
  Loading,
  Line,
  LoadingRow,
  LoadingProfile,
  LoadingList,
  LoadingCard,
  StatTile,
} from './loading';

/** The same shell before and after authentication, independent of the seat. */
export function LoadingTable() {
  return (
    <NavShell className="table-shell" brand={<Brand />} nav={null}>
      <Loading className="loading-table">
        <LoadingRow />
        <LoadingCard />
        <LoadingCard>
          <LoadingRow />
          <LoadingRow />
        </LoadingCard>
      </Loading>
    </NavShell>
  );
}

/** The account decides whether the page or the admin console may mount.
 * Until that read succeeds, the address alone determines the outline. */
export function PageLoading() {
  const path = usePathname();
  const [tab, setTab] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(
      () => setTab(new URLSearchParams(location.search).get('tab')),
      0,
    );
    return () => clearTimeout(timer);
  }, []);
  if (path === '/table') return <LoadingTable />;
  if (path === '/')
    return (
      <NavShell
        className="hub play-shell"
        brand={<Brand />}
        nav={null}
        backdrop={<Scene place="gate" />}
      >
        <div className="play">
          <Loading>
            <LoadingCard>
              <Line width="50%" />
              <Line />
              <Line />
            </LoadingCard>
            <div className="loading-figures">
              <StatTile />
              <StatTile />
              <StatTile />
            </div>
          </Loading>
        </div>
      </NavShell>
    );
  const profile =
    path === '/profile' ||
    path === '/stats' ||
    (path === '/account' && tab !== 'history' && tab !== 'settings');
  const friends = path === '/friends';
  return (
    <NavShell
      className="hub"
      brand={<Brand />}
      nav={null}
      backdrop={
        <Scene place={profile ? 'lake' : friends ? 'campfire' : 'far-hills'} />
      }
    >
      {(profile || path === '/account') && <div className="account-head" />}
      {profile ? (
        <LoadingProfile />
      ) : friends ? (
        <>
          <div className="campfire" />
          <div className="campfire-page">
            <LoadingList />
          </div>
        </>
      ) : path === '/shop' ? (
        <Loading>
          <Line width="30%" />
          <LoadingCard />
        </Loading>
      ) : (
        <div className="history-page">
          <LoadingList />
        </div>
      )}
    </NavShell>
  );
}
