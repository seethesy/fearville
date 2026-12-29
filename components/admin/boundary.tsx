'use client';
import { lazy, Suspense } from 'react';
import { useAccount } from '@/components/hub/account-context';
import { PageLoading } from '@/components/page-loading';
import { LoadError } from '@/components/loading';
import { AdminViewBar } from './view-bar';
const AdminShell = lazy(() => import('./shell'));
export function AccountBoundary({ children }: { children: React.ReactNode }) {
  const { state, error, refresh } = useAccount();
  if (!state)
    return error ? (
      <main className="admin-shell">
        <LoadError message={error} retry={refresh} />
      </main>
    ) : (
      <PageLoading />
    );
  // The admin browsing the normal UI as another viewer.
  if (state.adminView)
    return (
      <>
        <AdminViewBar viewer={state.adminView.viewer} />
        {children}
      </>
    );
  if (state.account?.role === 'admin')
    return (
      <Suspense fallback={<p>Loading administration…</p>}>
        <AdminShell />
      </Suspense>
    );
  return children;
}
