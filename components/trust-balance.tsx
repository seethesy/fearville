'use client';
import { Loading, Line, LoadError } from '@/components/loading';
import { useEffect, useState } from 'react';
import AppLink from '@/components/app-link';
import { useText } from '@/components/ui-text';
import { useAccount } from '@/components/hub/account-context';
export function TrustBalance({
  accountId,
  announce = true,
}: {
  accountId?: string | null;
  announce?: boolean;
}) {
  const { state, error, refresh: retryAccount } = useAccount();
  const [failed, setFailed] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const id = accountId === undefined ? state?.account?.id : accountId;
  const text = useText();
  const [wallet, setWallet] = useState<{
    account: string;
    balance: number;
  } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    const refresh = () => {
      if (document.hidden) return;
      void fetch('/api/wallet', { cache: 'no-store' })
        .then(async (r) => {
          if (!r.ok) throw Error();
          const data = (await r.json()) as { balance: number };
          if (live) {
            setWallet({ account: id, balance: data.balance });
            setFailed(undefined);
          }
        })
        .catch(() => {
          if (live) setFailed(id);
        });
    };
    refresh();
    const timer = setInterval(refresh, 15000);
    window.addEventListener('trust-changed', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('trust-changed', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [id, attempt]);
  const waiting = (
    <Loading className="loading-balance" announce={announce}>
      <Line />
    </Loading>
  );
  if (accountId === undefined && !state)
    return error ? <LoadError message={error} retry={retryAccount} /> : waiting;
  if (!id) return <p className="hint">{text('wallet.guest')}</p>;
  if (wallet?.account !== id)
    return failed === id ? (
      <LoadError
        message={text('wallet.error')}
        retry={() => {
          setFailed(undefined);
          setAttempt((n) => n + 1);
        }}
      />
    ) : (
      waiting
    );
  return (
    <AppLink href="/wallet" className="quiet-link" aria-live="polite">
      {text('wallet.balance', { amount: wallet.balance })}
    </AppLink>
  );
}
