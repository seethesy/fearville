'use client';
import { useEffect, useRef, useState } from 'react';
import { Swords } from 'lucide-react';
import { AccountPanel } from '@/components/account-panel';
import { useAccount } from '@/components/hub/account-context';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { GAME_NAMES } from '@/lib/puzzles/games';
import type { AttemptView, Challenge } from '@/lib/puzzles/types';
import { act } from './challenge-api';
import { rememberResult } from './device';
import { DuelCard } from './duel-card';

/** Challenge on the Solved card, and the popup it opens. */
export function ChallengeButton({
  view,
  total,
}: {
  view: AttemptView;
  total: number;
}) {
  const { state } = useAccount();
  const signed = !!state?.account;
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(
    () =>
      typeof window !== 'undefined' &&
      history.state?.challengePicker === view.id,
  );
  useEffect(() => {
    // Signing in leaves the page: it comes back to this result.
    if (open) rememberResult(signed ? null : view.id, true);
  }, [view.id, open, signed]);
  const close = () => {
    rememberResult(null);
    history.replaceState({ ...history.state, challengePicker: undefined }, '');
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        ref={button}
        className="secondary"
        onClick={() => setOpen(true)}
      >
        <Swords aria-hidden="true" size={18} /> Challenge
      </button>
      <Dialog open={open} onOpenChange={(value) => !value && close()}>
        {state?.account ? (
          <DialogContent className="duel" finalFocus={button}>
            <DialogTitle className="sr-only">Challenge friends</DialogTitle>
            <DuelCard
              me={{
                id: state.account.id,
                avatar: state.profile?.avatar,
                backdrop: state.profile?.backdrop,
              }}
              attempt={view.id}
              puzzle={`${GAME_NAMES[view.pattern]} · Level ${view.level}`}
              total={total}
            />
          </DialogContent>
        ) : (
          <DialogContent finalFocus={button}>
            <DialogHeader>
              <DialogTitle>Sign in to challenge friends</DialogTitle>
            </DialogHeader>
            <p>Score to beat · {total.toLocaleString('en-US')}</p>
            <AccountPanel compact />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

const points = (total: number) => total.toLocaleString('en-US');
/** What the friend who was challenged made of it. */
const ended = ({ conceded, result }: Challenge) =>
  conceded ? 'Conceded' : points(result ?? 0);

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
            {GAME_NAMES[row.pattern]} · Level {row.level}
          </p>
          {row.result === null && !row.conceded ? (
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
              You {row.incoming ? ended(row) : points(row.target)} · {row.name}{' '}
              {row.incoming ? points(row.target) : ended(row)}
            </p>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
