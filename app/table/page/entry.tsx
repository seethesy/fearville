'use client';
import { Brand } from '@/components/hub/shell';
import { LoadingTable } from '@/components/page-loading';
import { LoadError } from '@/components/loading';
import AppLink from '@/components/app-link';
import { useAccount } from '@/components/hub/account-context';
import type { TableState } from './state';
import { entryCopy } from './entry-copy';

export function TableEntry({
  authError,
  lobbyClosed,
  error,
  connectionError,
  game,
  refresh,
}: Pick<
  TableState,
  'authError' | 'lobbyClosed' | 'error' | 'connectionError' | 'game' | 'refresh'
>) {
  const { state } = useAccount();
  const copy = authError
    ? entryCopy({
        lobbyClosed,
        signedIn: !!state?.account,
        code: game?.code,
      })
    : null;
  if (!copy && !error && !connectionError) return <LoadingTable />;
  return (
    <main className="entry">
      <Brand />
      <section className="panel entry-panel">
        <h1>{copy ? copy.heading : 'Cannot connect to the table'}</h1>
        {copy ? (
          <>
            <p role="alert">{copy.message}</p>
            {copy.links.map((link) => (
              <AppLink className="quiet-link" href={link.href} key={link.href}>
                {link.label}
              </AppLink>
            ))}
          </>
        ) : (
          <>
            <LoadError
              message={error || connectionError}
              retry={() => void refresh()}
            />
            <AppLink className="quiet-link" href="/">
              Create or join a session →
            </AppLink>
          </>
        )}
      </section>
    </main>
  );
}
