'use client';
import { useEffect, useState } from 'react';
import { CircleHelp, Download, Scale, Upload } from 'lucide-react';
import type { Draft } from '@/lib/ai-games/draft';
import { setOnly, writeFilters, type Filters } from '@/lib/ai-games/filters';
import { one, percent, plural } from '@/lib/ai-games/figures';
import type { GameRow } from '@/lib/ai-games/library';
import { PLAIN, type Rates } from '@/lib/ai-games/rates';
import type { AiRecordPage } from '@/lib/ai-games/service';
import { relisted, type Listed } from '@/lib/ai-games/watch';
import { keepView, viewNow, type View } from './address';
import { RunAgain } from './again';
import { PageTitle, Stat } from './controls';
import { ENJOYMENT, OLD_WAY, PartStats } from './enjoyment';
import { FilterBar } from './filter-bar';
import { GameList } from './game-list';
import { What } from './key';
import { LoadMarks, MarkLines } from './marks';
import { Queue } from './queue';
import { Remove } from './remove';
import { ask, reason } from './request';
import { SelectionBar, useTicked, type Ticked } from './selection';
import { Take } from './take';
import { WinRates } from './win-rates';

const WINS = { good: 'Good', evil: 'Evil', jester: 'Jester' } as const;
/** How often the page looks again while games are played, in milliseconds. */
const LOOK = 15_000;

const queryOf = (filters: Filters, before?: number) =>
  new URLSearchParams({
    ...writeFilters(filters),
    ...(before && { before: String(before) }),
  }).toString();
const at = (path: string, query: string) => (query ? `${path}?${query}` : path);

/** The set of the one game that is ticked, unless it is all there is to it. */
function setOf(games: readonly GameRow[], ticked: Ticked, shown?: string) {
  const [id] = ticked.keys();
  const game = ticked.size === 1 && games.find((g) => g.id === id);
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
  added,
  onNew,
  onCompare,
  onKey,
  onRun,
  onGame,
  onAgain,
}: {
  /** What was just added to the queue, in words. */
  added?: string;
  onNew: () => void;
  onCompare: () => void;
  onKey: () => void;
  onRun: (id: string) => void;
  onGame: (id: number) => void;
  /** Opens New AI game with the settings of games there are. */
  onAgain: (draft: Draft) => void;
}) {
  const [view, setView] = useState<View>(viewNow);
  const [library, setLibrary] = useState<
    (AiRecordPage & { query: string }) | null
  >(null);
  const [list, setList] = useState<Listed | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [marking, setMarking] = useState(false);
  /** The game that is downloaded, or the filters of all that are. */
  const [taking, setTaking] = useState<GameRow | string | null>(null);
  const [round, setRound] = useState(0);
  /** What became of the last thing done to many games. */
  const [said, setSaid] = useState('');
  const { filters, rates } = view;
  const query = queryOf(filters);
  const pick = useTicked(query, setError);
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
        const next = await ask<AiRecordPage>(at('', query));
        if (!here) return;
        live = next.live.length + next.queue.waiting.length > 0;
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
      const { games, more } = await ask<AiRecordPage>(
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
  // With the bots by name, for what goes on while newer ones may play.
  const shown = {
    ...filters,
    bots: filters.bots ?? library?.versions[0]?.bots,
  };
  /** Looks at everything again, after games or their logs went. */
  const again = (text: string) => {
    setSaid(text);
    pick.clear();
    setList(null);
    setRound((n) => n + 1);
  };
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
              onClick={() => setTaking(queryOf(shown))}
            >
              <Download />
              Download all
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setMarking(true)}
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
        <button type="button" className="secondary" onClick={onKey}>
          <CircleHelp />
          What the settings mean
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
      {library && (
        <Queue
          queue={library.queue}
          live={library.live}
          said={added}
          onRun={onRun}
          onChanged={() => setRound((n) => n + 1)}
        />
      )}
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
            <h3>
              {ENJOYMENT} <What topic="enjoyment" />
            </h3>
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
              <h3>Games</h3>
              {filters.set && (
                <RunAgain query={`set=${filters.set}`} onOpen={onAgain}>
                  Run this set again
                </RunAgain>
              )}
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
              ticked={pick.ticked}
              onTick={pick.one}
              onGame={onGame}
              onTake={setTaking}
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
        ticked={pick.ticked}
        said={said}
        filters={shown}
        set={list ? setOf(list.games, pick.ticked, filters.set) : null}
        onSet={(set) => {
          const next = setOnly(set);
          change({ filters: next });
          void pick.all(queryOf(next));
        }}
        onClear={pick.clear}
        onDone={again}
      />
      {taking !== null && (
        <Take
          what={taking}
          onClose={() => setTaking(null)}
          onRemoved={(text) => {
            setTaking(null);
            again(text);
          }}
        />
      )}
      {marking && (
        <LoadMarks
          onClose={() => setMarking(false)}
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
