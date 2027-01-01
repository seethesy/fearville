'use client';
import { LoadingList, LoadError } from '@/components/loading';
import { useEffect, useState } from 'react';
import { HubShell } from '@/components/hub/shell';
import { useAccount } from '@/components/hub/account-context';
import { AccountPanel } from '@/components/account-panel';
import { labelText } from '@/lib/ui-text/registry';
import type { HistoryEntry, WalletFilter } from '@/lib/trust/history';
import { BubblePicker } from '@/components/bubble-picker';
import './wallet.css';
type View = { balance: number; entries: HistoryEntry[]; cursor: string | null };
export default function Wallet() {
  const { state } = useAccount();
  const [attempt, setAttempt] = useState(0);
  const account = state?.account?.id;
  const [filter, setFilter] = useState<WalletFilter>('all');
  const [page, setPage] = useState<{
    account: string;
    filter: WalletFilter;
    view: View;
  } | null>(null);
  const [error, setError] = useState<'read' | 'more' | null>(null),
    [busy, setBusy] = useState(false);
  const view =
    page && page.account === account && page.filter === filter
      ? page.view
      : null;
  useEffect(() => {
    if (!account) return;
    let live = true;
    const refresh = () => {
      if (document.hidden) return;
      void fetch('/api/wallet?filter=' + filter, { cache: 'no-store' })
        .then(async (r) => {
          if (!r.ok) throw Error();
          const value = (await r.json()) as View;
          if (live) {
            setPage((old) => ({
              account,
              filter,
              view:
                old?.account === account &&
                old.filter === filter &&
                old.view.entries[0]?.id === value.entries[0]?.id
                  ? { ...old.view, balance: value.balance }
                  : value,
            }));
            setError(null);
          }
        })
        .catch(() => {
          if (live) setError('read');
        });
    };
    refresh();
    const timer = setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    window.addEventListener('trust-changed', refresh);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('trust-changed', refresh);
    };
  }, [account, filter, attempt]);
  async function more() {
    if (!view?.cursor || busy || !account) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(
        '/api/wallet?filter=' + filter + '&cursor=' + view.cursor,
        { cache: 'no-store' },
      );
      if (!r.ok) throw Error();
      const next = (await r.json()) as View;
      setPage((old) =>
        old?.account === account &&
        old.filter === filter &&
        old.view.cursor === view.cursor
          ? {
              account,
              filter,
              view: {
                ...next,
                entries: [...old.view.entries, ...next.entries],
              },
            }
          : old,
      );
    } catch {
      setError('more');
    } finally {
      setBusy(false);
    }
  }
  function description(e: HistoryEntry) {
    if (['refund', 'chargeback', 'admin', 'reversal'].includes(e.kind))
      return labelText('wallet.adjustment');
    if (e.reason === 'finish') return labelText('wallet.finish');
    if (e.reason === 'win') return labelText('wallet.win');
    if (e.reason === 'rating') return labelText('wallet.rating');
    if (e.kind === 'purchase')
      return labelText('wallet.purchase', { amount: e.amount });
    if (e.reason === 'cosmetic')
      return labelText('wallet.cosmetic', {
        item: e.item ?? labelText('wallet.item'),
      });
    return labelText('wallet.adjustment');
  }
  return (
    <HubShell
      active="Profile"
      place="far-hills"
      title={labelText('wallet.title')}
    >
      {!account ? (
        <section className="panel">
          <p>{labelText('wallet.guest')}</p>
          <AccountPanel />
        </section>
      ) : (
        <section className="panel wallet-panel">
          {view ? (
            <h2 aria-live="polite">
              {labelText('wallet.balance', { amount: view.balance })}
            </h2>
          ) : (
            <h2 aria-hidden="true">&nbsp;</h2>
          )}
          {/* A bubble picker instead of a dropdown. */}
          <BubblePicker
            label={labelText('wallet.filter')}
            kind="plain"
            options={(['all', 'earned', 'spent', 'purchased'] as const).map(
              (f) => ({ value: f, label: labelText('wallet.' + f) }),
            )}
            value={filter}
            onChange={(v) => {
              setError(null);
              setFilter(v as WalletFilter);
            }}
          />
          {error ? (
            <LoadError
              message={labelText('wallet.error')}
              retry={() => {
                setError(null);
                if (error === 'more') void more();
                else setAttempt((n) => n + 1);
              }}
            />
          ) : (
            !view && <LoadingList />
          )}
          {view?.entries.length === 0 && <p>{labelText('wallet.empty')}</p>}
          <ol className="wallet-history">
            {view?.entries.map((e) => (
              <li key={e.id}>
                <time dateTime={new Date(e.created).toISOString()}>
                  {new Date(e.created).toLocaleString()}
                </time>
                <span>{description(e)}</span>
                <strong
                  aria-label={labelText(
                    e.amount > 0 ? 'wallet.credit' : 'wallet.debit',
                    { amount: Math.abs(e.amount) },
                  )}
                >
                  {e.amount > 0 ? '+' : '−'}
                  {Math.abs(e.amount)}
                </strong>
                <small>
                  {labelText('wallet.after', { amount: e.balance_after })}
                </small>
              </li>
            ))}
          </ol>
          {view?.cursor && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => void more()}
            >
              {labelText('wallet.more')}
            </button>
          )}
        </section>
      )}
    </HubShell>
  );
}
