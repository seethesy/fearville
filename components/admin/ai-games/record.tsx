'use client';
import { useEffect, useRef, useState } from 'react';
import { Download, Scale, Upload } from 'lucide-react';
import { setOnly, writeFilters, type Filters } from '@/lib/ai-games/filters';
import { one, percent, plural } from '@/lib/ai-games/figures';
import type { GameRow, RecordPage } from '@/lib/ai-games/library';
import { PLAIN, type Rates } from '@/lib/ai-games/rates';
import { relisted, type Listed } from '@/lib/ai-games/watch';
import { keepView, viewNow, type View } from './address';
import { PageTitle, Stat } from './controls';
import { ENJOYMENT, OLD_WAY, PartStats } from './enjoyment';
import { FilterBar } from './filter-bar';
import { GameList, Running, type Live } from './game-list';
import { LoadMarks, MarkLines } from './marks';
import { Remove } from './remove';
import { ask, reason } from './request';
import { SelectionBar, usePicked } from './selection';
import { Take } from './take';
import { WinRates } from './win-rates';

const WINS = { good: 'Good', evil: 'Evil', jester: 'Jester' } as const;
/** How often the page looks again while games are played, in milliseconds. */
const LOOK = 15_000;

type Library = RecordPage & Pick<Listed, 'more'> & { live: Live[] };
const queryOf = (filters: Filters, before?: number) =>
  new URLSearchParams({
    ...writeFilters(filters),
    ...(before && { before: String(before) }),
  }).toString();
const at = (path: string, query: string) => (query ? `${path}?${query}` : path);

/** The set of the one game that is ticked, unless it is all there is to it. */
function setOf(
  games: readonly GameRow[],
  picked: ReadonlySet<number>,
  shown?: string,
) {
  const [id] = picked;
  const game = picked.size === 1 && games.find((g) => g.id === id);
  return game && (game.of ?? 1) > 1 && game.run !== shown ? game.run : null;
}
/** The table of win rates with nothing left out. It stays split and sorted. */
const cleared = (rates: Rates): Rates => ({
  ...rates,
  find: PLAIN.find,
  fewest: PLAIN.fewest,
});

/** What all AI games came to, the ones being played, and the list. */
export function AiRecord({
  onNew,
  onCompare,
  onRun,
  onGame,
}: {
  onNew: () => void;
  onCompare: () => void;
  onRun: (id: string) => void;
  onGame: (id: number) => void;
}) {
  const [view, setView] = useState<View>(viewNow);
  const [library, setLibrary] = useState<(Library & { query: string }) | null>(
    null,
  );
  const [list, setList] = useState<Listed | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [open, setOpen] = useState<'' | 'take' | 'marks'>('');
  const [round, setRound] = useState(0);
  const games = useRef<HTMLHeadingElement>(null);
  const { filters, rates } = view;
  const query = queryOf(filters);
  const pick = usePicked(query, setError);
  const change = (next: Partial<View>) => {
    // What was selected was selected of the games that were shown.
    if (next.filters) pick.clear();
    const now = { ...view, ...next };
    setView(now);
    keepView(now);
  };
  const clear = () => change({ filters: {}, rates: cleared(rates) });

  useEffect(() => {
    let here = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      let live = true;
      try {
        const next = await ask<Library>(at('', query));
        if (!here) return;
        live = next.live.length > 0;
        setLibrary({ ...next, query });
        const { games, more } = next;
        setList((old) => relisted(old, { query, games, more }));
        setError('');
      } catch (e) {
        if (!here) return;
        setError(reason(e));
      }
      if (live) timer = setTimeout(() => void look(), LOOK);
    };
    void look();
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [query, round]);

  async function older() {
    const last = list ? list.games.at(-1) : undefined;
    setBusy(true);
    try {
      const { games, more } = await ask<Library>(
        at('', queryOf(filters, last?.id)),
      );
      setList(
        (old) =>
          old &&
          (old.query === query
            ? { query, games: [...old.games, ...games], more }
            : old),
      );
      setError('');
    } catch (e) {
      setError(reason(e));
    } finally {
      setBusy(false);
    }
  }

  const figures = library?.figures;
  // Of all there are, whatever the filters: with none there is nothing to
  // narrow.
  const any = !!library?.versions.length;
  const newest = library?.versions[0]?.bots;
  const decided = figures ? figures.good + figures.evil + figures.jester : 0;
  return (
    <>
      <div className="ai-top">
        <PageTitle>AI games</PageTitle>
        {any && (
          <>
            <button
              type="button"
              className="secondary"
              onClick={() => setOpen('take')}
            >
              <Download />
              Download all
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setOpen('marks')}
            >
              <Upload />
              Load marks
            </button>
          </>
        )}
        <button type="button" className="secondary" onClick={onCompare}>
          <Scale />
          Compare pairs
        </button>
        <button type="button" className="primary button-small" onClick={onNew}>
          New AI game
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {library?.live.map((run) => (
        <Running key={run.id} run={run} onOpen={() => onRun(run.id)} />
      ))}
      {library && any && (
        <FilterBar
          filters={filters}
          versions={library.versions}
          games={library.query === query ? library.figures.games : null}
          extra={rates.find !== PLAIN.find || rates.fewest !== PLAIN.fewest}
          onChange={(next) => change({ filters: next })}
          onClear={clear}
        />
      )}
      {!figures || !list ? (
        !error && <p className="muted">Loading…</p>
      ) : figures.games ? (
        <>
          <section className="panel">
            <dl className="ai-stats">
              <Stat name="Games" value={figures.games} />
              {(['good', 'evil', 'jester'] as const).map((w) => (
                <Stat
                  key={w}
                  name={`${WINS[w]} wins`}
                  value={percent(figures[w], decided)}
                  games={decided}
                />
              ))}
              <Stat name="Days" value={one(figures.days)} games={decided} />
              <Stat
                name={ENJOYMENT}
                value={one(figures.enjoyment)}
                games={figures.scored}
              />
              <Stat
                name="Rule checks failed"
                value={figures.checks.failed}
                games={figures.games}
              />
            </dl>
          </section>
          <section className="panel">
            <h3>{ENJOYMENT}</h3>
            <PartStats of={figures} />
            <p className="hint">
              On average, of {plural(figures.scored, 'game')}.
              {figures.old > 0 &&
                ` ${OLD_WAY}, and in no average here: ${plural(figures.old, 'game')}.`}
            </p>
          </section>
          <MarkLines lines={figures.marks} />
          <WinRates
            figures={figures}
            rates={rates}
            onChange={(next) => change({ rates: next })}
          />
          <section className="panel">
            <div className="ai-head">
              <h3 ref={games} tabIndex={-1}>
                Games
              </h3>
              <button
                type="button"
                className="secondary"
                disabled={pick.busy}
                onClick={() => void pick.all(query)}
              >
                Select all that match
              </button>
            </div>
            <GameList
              games={list.games}
              picked={pick.picked}
              onPick={pick.one}
              onGame={onGame}
              onRemove={setRemoving}
            />
            {list.more && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => void older()}
              >
                Load older
              </button>
            )}
          </section>
        </>
      ) : (
        <section className="panel ai-nothing">
          <p className="muted">
            {any
              ? 'No game matches these filters.'
              : 'No finished AI games yet.'}
          </p>
          {any && (
            <button type="button" className="secondary" onClick={clear}>
              Clear filters
            </button>
          )}
        </section>
      )}
      <SelectionBar
        picked={pick.picked}
        filters={{ ...filters, bots: filters.bots ?? newest }}
        set={list ? setOf(list.games, pick.picked, filters.set) : null}
        onSet={(set) => {
          const next = setOnly(set);
          change({ filters: next });
          void pick.all(queryOf(next));
        }}
        onClear={pick.clear}
        onDone={() => {
          pick.clear();
          setList(null);
          setRound((n) => n + 1);
          games.current?.focus();
        }}
      />
      {open === 'take' && figures && (
        <Take
          title={`Download ${plural(figures.games, 'game')}`}
          query={query}
          onClose={() => setOpen('')}
        />
      )}
      {open === 'marks' && (
        <LoadMarks
          onClose={() => setOpen('')}
          onLoaded={() => setRound((n) => n + 1)}
        />
      )}
      {removing !== null && (
        <Remove
          id={removing}
          onClose={() => setRemoving(null)}
          onDone={() => {
            setList(
              (old) =>
                old && {
                  ...old,
                  games: old.games.filter((g) => g.id !== removing),
                },
            );
            setRemoving(null);
            // The figures are counted again without it.
            setRound((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
