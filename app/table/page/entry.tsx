'use client';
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
}: Pick<
  TableState,
  'authError' | 'lobbyClosed' | 'error' | 'connectionError' | 'game'
>) {
  const { state } = useAccount();
  const copy = authError
    ? entryCopy({
        lobbyClosed,
        signedIn: !!state?.account,
        code: game?.code,
      })
    : null;
  return (
    <main className="entry">
      <header className="brand">
        <span className="brand-mark">F</span>FEARVILLE
      </header>
      <section className="panel entry-panel">
        <h1>{copy ? copy.heading : 'Connecting to your table…'}</h1>
        {copy ? (
          <p role="alert">{copy.message}</p>
        ) : (
          (error || connectionError) && (
            <p className="error" role="alert">
              {error || connectionError}
            </p>
          )
        )}
        {copy ? (
          copy.links.map((link) => (
            <AppLink className="quiet-link" href={link.href} key={link.href}>
              {link.label}
            </AppLink>
          ))
        ) : (
          <AppLink className="quiet-link" href="/">
            Create or join a session →
          </AppLink>
        )}
      </section>
    </main>
  );
}
