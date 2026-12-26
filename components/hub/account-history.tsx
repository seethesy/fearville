'use client';
import { useState } from 'react';
import type { AccountView } from '@/components/account-panel';
import { OtherTables } from '@/components/hub/play/tables';
import { when } from '@/components/social/api';
import { RecentGames } from '@/components/social/games';
import { stars, type Stats } from '@/components/social/record';
import { ReportDialog } from '@/components/social/report-dialog';
import type { RecentGame } from '@/lib/social/stats';
import { countOf } from '@/lib/utils';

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

/** What players said of the games this player ran. */
function Feedback({ view }: { view: AccountRecord }) {
  const [reporting, setReporting] = useState<string | null>(null);
  const { rating, ratings } = view.stats.storyteller;
  return (
    <section className="panel" aria-labelledby="feedback-title">
      <h2 id="feedback-title">Storyteller feedback</h2>
      {view.ratings.length ? (
        <>
          <p>
            {stars(rating)} from {countOf(ratings, 'rating')}
          </p>
          {view.ratings.map((r, i) => (
            <article className="friend-row rating-row" key={i}>
              <div>
                <strong>
                  <span aria-hidden="true">{'★'.repeat(r.stars)}</span>
                  <span className="sr-only">{countOf(r.stars, 'star')}</span>
                </strong>
                <small>
                  {when(r.created)} · {r.code} · {countOf(r.players, 'player')}
                </small>
                {r.comment && <p>{r.comment}</p>}
              </div>
              {r.ref && (
                <button
                  className="quiet-link"
                  onClick={() => setReporting(r.ref ?? null)}
                >
                  Report
                </button>
              )}
            </article>
          ))}
        </>
      ) : (
        <p className="muted">
          Run a game, and what its players say of your storytelling is kept
          here. Only you see the comments.
        </p>
      )}
      {reporting && (
        <ReportDialog
          open
          onOpenChange={(open) => !open && setReporting(null)}
          title="Report this comment"
          target={{ kind: 'rating', ref: reporting }}
        />
      )}
    </section>
  );
}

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
  const [resuming, setResuming] = useState('');
  return (
    <div className="history-page">
      <section aria-labelledby="games-title">
        <h2 id="games-title">Games</h2>
        {view ? (
          <RecentGames games={view.recent} />
        ) : (
          <output className="muted">Loading game history…</output>
        )}
      </section>
      <div className="saved-lobbies">
        {state.seats.length ? (
          <OtherTables
            title="Saved lobbies"
            seats={state.seats}
            busy={busy}
            pending={busy ? resuming : ''}
            onResume={(seat) => {
              setResuming(seat);
              void act('resume', seat);
            }}
          />
        ) : (
          <section className="panel" aria-labelledby="saved-title">
            <h2 id="saved-title">Saved lobbies</h2>
            <p className="muted">
              A seat you save here opens from any device you sign in on.
            </p>
          </section>
        )}
        <button
          className="secondary"
          disabled={busy}
          onClick={() => void act('attach')}
        >
          Save the seat on this device
        </button>
      </div>
      {view && <Feedback view={view} />}
    </div>
  );
}
