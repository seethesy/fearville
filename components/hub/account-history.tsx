'use client';
import { useState } from 'react';
import type { AccountView } from '@/components/account-panel';
import {
  RecentGames,
  stars,
  type Stats,
  type RecentGame,
} from '@/components/social/record';
import { when } from '@/components/social/api';
import { ReportDialog } from '@/components/social/report-dialog';

/** What `/api/social` says of the signed-in player's own games. */
export type AccountRecord = {
  stats: Stats;
  recent: RecentGame[];
  ratings: {
    stars: number;
    comment: string;
    created: number;
    code: string;
    players: number;
    ref?: string | null;
  }[];
};

/** The History tab of the account page. */
export function AccountHistory({
  state,
  view,
  busy,
  act,
}: {
  state: AccountView;
  view: AccountRecord | null;
  busy: boolean;
  act: (action: string, seat?: string) => Promise<void>;
}) {
  const [reportingRating, setReportingRating] = useState<string | null>(null);
  return (
    <>
      <div className="stack">
        <section className="panel">
          <h2>Saved lobbies</h2>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void act('attach')}
          >
            Save the seat on this device
          </button>
          {state.seats.length ? (
            state.seats.map((s) => (
              <article className="saved-game" key={s.id}>
                <div>
                  <strong>{s.code}</strong>
                  <small>
                    {s.host ? 'Storyteller' : s.hostName + '’s table'} ·{' '}
                    {s.phase}
                  </small>
                </div>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void act('resume', s.id)}
                >
                  Rejoin
                </button>
              </article>
            ))
          ) : (
            <p className="muted">No saved lobbies yet.</p>
          )}
        </section>
        <section className="panel">
          <h2>Past games</h2>
          {view ? (
            <RecentGames games={view.recent} />
          ) : (
            <p>Loading game history…</p>
          )}
        </section>
        {view && (
          <section className="panel">
            <h2>Storyteller feedback</h2>
            <p>
              {stars(view.stats.storyteller.rating)} from{' '}
              {view.stats.storyteller.ratings} ratings
            </p>
            {view.ratings.length ? (
              view.ratings.map((r, i) => (
                <article className="friend-row rating-row" key={i}>
                  <div>
                    <strong>{'★'.repeat(r.stars)}</strong>
                    <small>
                      {when(r.created)} · {r.code} · {r.players} players
                    </small>
                    {r.comment && <p>{r.comment}</p>}
                  </div>
                  {r.ref && (
                    <button
                      className="quiet-link"
                      onClick={() => setReportingRating(r.ref ?? null)}
                    >
                      Report
                    </button>
                  )}
                </article>
              ))
            ) : (
              <p className="muted">
                Player feedback appears after you storytell. Comments are
                visible only to you.
              </p>
            )}
          </section>
        )}
      </div>
      {reportingRating && (
        <ReportDialog
          open
          onOpenChange={(open) => !open && setReportingRating(null)}
          title="Report this comment"
          target={{ kind: 'rating', ref: reportingRating }}
        />
      )}
    </>
  );
}
