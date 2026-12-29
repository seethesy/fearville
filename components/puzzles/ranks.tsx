'use client';
import { LoadError, LoadingList } from '@/components/loading';
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Crown } from 'lucide-react';
import { BubblePicker } from '@/components/bubble-picker';
import { PlayerAvatar } from '@/components/player-avatar';
import { CAMPAIGN_GAMES, type RankRow } from '@/lib/puzzles/types';
import { clockText } from '@/lib/puzzles/clock';
import { PATTERNS, type Pattern } from '@/lib/rite/types';
import { LEVELS } from '@/lib/rite/levels';

const metrics = [
  { value: 'best', label: 'Highest score' },
  { value: 'average', label: 'Average score' },
  { value: 'fastest', label: 'Fastest time' },
  { value: 'time', label: 'Average time' },
];
const levels = [
  { value: '0', label: 'All levels' },
  ...LEVELS.map((level) => ({ value: String(level), label: 'Level ' + level })),
];
const audiences = [
  { value: 'friends', label: 'Friends' },
  { value: 'everyone', label: 'Everyone' },
];
type List = { rows: RankRow[]; more: boolean; own?: RankRow };
function Rank({
  row,
  time,
  podium = false,
}: {
  row: RankRow;
  time: boolean;
  podium?: boolean;
}) {
  return (
    <div className="rank-player" data-mine={row.mine || undefined}>
      {podium && row.place === 1 && <Crown aria-hidden="true" />}
      <PlayerAvatar
        avatar={row.avatar ?? undefined}
        backdrop={row.backdrop}
        id={row.name}
      />
      <span>
        {row.name}
        {!!row.mine && ' (you)'}
      </span>
      <div className="rank-step">
        <span aria-label={'Place ' + row.place}>{row.place}</span>
        <strong>
          {time
            ? clockText(Math.round(row.value))
            : Math.round(row.value).toLocaleString('en-US')}
        </strong>
      </div>
    </div>
  );
}
function Standings({
  query,
  time,
  everyone,
  page,
  change,
}: {
  query: string;
  time: boolean;
  everyone: boolean;
  page: number;
  change: (page: number) => void;
}) {
  const [list, setList] = useState<List>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/puzzles/attempts?ranks&' + query, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        setList((await response.json()) as List);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [query, retry]);
  if (failed)
    return (
      <LoadError
        message="Could not load ranks."
        retry={() => {
          setFailed(false);
          setRetry((n) => n + 1);
        }}
      />
    );
  if (!list) return <LoadingList />;
  if (!page && !list.rows.length)
    return (
      <p>
        {everyone
          ? 'No ranks yet. Solve a puzzle with record visibility set to Public to appear here.'
          : 'No ranks yet.'}
      </p>
    );
  const entry = (row: RankRow, index: number) => (
    <Rank key={index} row={row} time={time} />
  );
  return (
    <>
      {!page && (
        <div className="rank-podium">
          {list.rows.slice(0, 3).map((row, index) => (
            <Rank key={index} row={row} time={time} podium />
          ))}
        </div>
      )}
      <div className="rank-list">
        {list.rows.slice(page ? 0 : 3).map(entry)}
      </div>
      {list.own && !list.rows.some((row) => row.mine) && (
        <div className="rank-self">
          <Rank row={list.own} time={time} />
        </div>
      )}
      <div className="rank-pages">
        {page > 0 && (
          <button
            type="button"
            className="secondary"
            onClick={() => change(page - 1)}
          >
            Previous
          </button>
        )}
        {list.more && (
          <button
            type="button"
            className="secondary"
            onClick={() => change(page + 1)}
          >
            Next
          </button>
        )}
      </div>
    </>
  );
}
export function Ranks({ initial }: { initial?: Pattern }) {
  const [index, setIndex] = useState(
    Math.max(
      0,
      CAMPAIGN_GAMES.findIndex((g) => g === initial),
    ),
  );
  const [metric, setMetric] = useState('best');
  const [level, setLevel] = useState('0');
  const [players, setPlayers] = useState('friends');
  const [page, setPage] = useState(0);
  const pattern = CAMPAIGN_GAMES[index];
  const turn = (delta: number) => {
    setPage(0);
    setIndex((index + delta + CAMPAIGN_GAMES.length) % CAMPAIGN_GAMES.length);
  };
  const query = new URLSearchParams({
    metric,
    level,
    players,
    pattern,
    page: String(page),
  }).toString();
  return (
    <section className="panel puzzle-ranks">
      <div className="rank-heading">
        <button
          className="secondary"
          type="button"
          aria-label="Previous game"
          onClick={() => turn(-1)}
        >
          <ChevronLeft />
        </button>
        <h2>{PATTERNS[pattern]}</h2>
        <button
          className="secondary"
          type="button"
          aria-label="Next game"
          onClick={() => turn(1)}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="rank-filters">
        <BubblePicker
          label="Rank by"
          kind="plain"
          dropdown
          hideLabel
          options={metrics}
          value={metric}
          onChange={(v) => {
            setMetric(v);
            setPage(0);
          }}
        />
        <BubblePicker
          label="Level"
          kind="plain"
          dropdown
          hideLabel
          options={levels}
          value={level}
          onChange={(v) => {
            setLevel(v);
            setPage(0);
          }}
        />
        <BubblePicker
          label="Players"
          kind="plain"
          dropdown
          hideLabel
          options={audiences}
          value={players}
          onChange={(v) => {
            setPlayers(v);
            setPage(0);
          }}
        />
      </div>
      <Standings
        key={query}
        query={query}
        page={page}
        change={setPage}
        everyone={players === 'everyone'}
        time={metric === 'fastest' || metric === 'time'}
      />
    </section>
  );
}
