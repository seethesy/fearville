'use client';
import { LoadError, LoadingList } from '@/components/loading';
import { useState, useEffect } from 'react';
import { Users } from 'lucide-react';
import AppLink from '@/components/app-link';
import { AccountPanel } from '@/components/account-panel';
import { useAccount } from '@/components/hub/account-context';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { load, type PublicAccount } from '@/components/social/api';
import { PATTERNS } from '@/lib/rite/types';
import type { Challenge } from '@/lib/puzzles/types';
import { rememberResult } from './device';

async function act(body: Record<string, unknown>) {
  const response = await fetch('/api/puzzles/attempts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok)
    throw Error(((await response.json()) as { error: string }).error);
}

export function ChallengeButton({
  attempt,
  total,
}: {
  attempt: string;
  total: number;
}) {
  const { state } = useAccount();
  const signed = !!state?.account;
  const [open, setOpen] = useState(
    () =>
      typeof window !== 'undefined' &&
      history.state?.challengePicker === attempt,
  );
  const [friends, setFriends] = useState<PublicAccount[]>();
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!open) return;
    if (!signed) {
      rememberResult(attempt, true);
      return;
    }
    rememberResult(null);
    let live = true;
    void load<{ friends: PublicAccount[] }>('/api/social')
      .then((data) => {
        if (live) setFriends(data.friends);
      })
      .catch(() => {
        if (live) setError('Could not load friends.');
      });
    return () => {
      live = false;
    };
  }, [attempt, open, signed, retry]);
  const close = () => {
    rememberResult(null);
    history.replaceState({ ...history.state, challengePicker: undefined }, '');
    setOpen(false);
    setPicked([]);
    setError('');
  };
  async function send() {
    setBusy(true);
    try {
      await act({ action: 'send', attempt, friends: picked });
      setSent(true);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        <Users aria-hidden="true" size={18} /> Challenge
      </button>
      {sent && <output>Challenge sent.</output>}
      <Dialog open={open} onOpenChange={(value) => !value && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {signed ? 'Challenge friends' : 'Sign in to challenge friends'}
            </DialogTitle>
          </DialogHeader>
          <p>Score to beat · {total.toLocaleString('en-US')}</p>
          {!signed ? (
            <AccountPanel compact />
          ) : friends?.length === 0 ? (
            <p>
              Add a friend in <AppLink href="/friends">Friends</AppLink>.
            </p>
          ) : friends ? (
            <>
              <div className="challenge-friends">
                {friends.map((friend) => {
                  const selected = picked.includes(friend.id);
                  return (
                    <button
                      key={friend.id}
                      type="button"
                      aria-pressed={selected}
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        setPicked(
                          selected
                            ? picked.filter((id) => id !== friend.id)
                            : [...picked, friend.id],
                        )
                      }
                    >
                      {friend.name}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="primary"
                disabled={!picked.length || busy}
                onClick={() => void send()}
              >
                Send
              </button>
            </>
          ) : error ? (
            <LoadError
              message={error}
              retry={() => {
                setError('');
                setRetry((n) => n + 1);
              }}
            />
          ) : (
            <LoadingList />
          )}
          {friends && error && <p role="alert">{error}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ChallengeList({
  rows,
  onOpen,
  busy,
  refresh,
}: {
  rows: Challenge[];
  onOpen: (id: string) => void;
  busy: boolean;
  refresh: () => Promise<unknown>;
}) {
  const { refresh: account } = useAccount();
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  async function dismiss(id: string) {
    setSending(true);
    setError('');
    try {
      await act({ action: 'dismiss', id });
      await Promise.all([refresh(), account()]);
    } catch {
      setError('Could not dismiss the challenge.');
    } finally {
      setSending(false);
    }
  }
  if (!rows.length) return null;
  return (
    <section className="panel puzzle-challenges">
      <h3>Challenges</h3>
      {rows.map((row) => (
        <div key={row.id}>
          <p>
            {PATTERNS[row.pattern]} · Level {row.level}
          </p>
          {row.result === null ? (
            <>
              <p>
                {row.name} · Beat {row.target.toLocaleString('en-US')}
              </p>
              {row.available ? (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || sending}
                  onClick={() => onOpen(row.id)}
                >
                  Open challenge
                </button>
              ) : (
                <span>Unavailable</span>
              )}
              <button
                type="button"
                className="quiet-link"
                disabled={busy || sending}
                onClick={() => void dismiss(row.id)}
              >
                Dismiss
              </button>
            </>
          ) : (
            <p>
              You{' '}
              {(row.incoming ? row.result : row.target).toLocaleString('en-US')}{' '}
              · {row.name}{' '}
              {(row.incoming ? row.target : row.result).toLocaleString('en-US')}
            </p>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
