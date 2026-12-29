'use client';
import { useEffect, useState } from 'react';
import { Download, Eye, Scale, Trash2, Upload } from 'lucide-react';
import { one, plural } from '@/lib/ai-games/figures';
import { PART_IDS, PARTS } from '@/lib/ai-games/enjoyment';
import type {
  Figures,
  GameRow,
  Line,
  RunRow,
  Split,
} from '@/lib/ai-games/library';
import { versionOf } from '@/lib/ai-games/log';
import type { RunView } from '@/lib/ai-games/keeper';
import { phaseText, relisted, type Listed } from '@/lib/ai-games/watch';
import { ARCHETYPES, SKILLS } from '@/lib/game/cpu/types';
import { STYLES } from '@/lib/game/storyteller/styles';
import { ALL_ROLES, CURSES } from '@/lib/game/types';
import type { WinningSide } from '@/lib/game/winner';
import {
  CurseTag,
  PageTitle,
  RoleTag,
  Seg,
  Stat,
  VERSIONS,
  WinRate,
} from './controls';
import { ENJOYMENT, OLD_WAY, PartStats } from './enjoyment';
import { downloadOf, hasLog, Outcome, styleName } from './game';
import { LoadMarks, MarkLines } from './marks';
import { Remove } from './remove';
import { ask, reason } from './request';
import { Take } from './take';

/** How often the page looks again while games are played, in milliseconds. */
const LOOK = 15_000;

type Live = Omit<RunRow, 'created'> & {
  game: Pick<NonNullable<RunView['game']>, 'id' | 'phase' | 'cycle'> | null;
};
type Library = Omit<Listed, 'query'> & { figures: Figures; live: Live[] };
type Filter = {
  script: '' | 'horrors' | 'horrorsPlus';
  winner: '' | WinningSide;
};
const queryOf = (filter: Filter, before?: number) =>
  new URLSearchParams({
    ...(filter.script && { script: filter.script }),
    ...(filter.winner && { winner: filter.winner }),
    ...(before && { before: String(before) }),
  }).toString();
const at = (path: string, query: string) => (query ? `${path}?${query}` : path);

const SPLITS: {
  id: Split;
  name: string;
  /** The keys in the order to show them. A key it lacks comes last. */
  order: readonly string[];
  show: (key: string) => React.ReactNode;
  /** What a line counts: games, or the one or several players of a game that
   * were so. */
  of: 'game' | 'player' | 'players';
}[] = [
  {
    id: 'roles',
    name: 'Role',
    order: ALL_ROLES.map((r) => r.id),
    show: (key) => <RoleTag id={key} />,
    of: 'player',
  },
  {
    id: 'curses',
    name: 'Curse',
    order: CURSES.map((c) => c.id),
    show: (key) => <CurseTag id={key} />,
    of: 'player',
  },
  {
    id: 'archetypes',
    name: 'Archetype',
    order: ARCHETYPES,
    show: (key) => key,
    of: 'players',
  },
  {
    id: 'skills',
    name: 'Skill',
    order: SKILLS,
    show: (key) => key,
    of: 'players',
  },
  {
    id: 'styles',
    name: 'Style',
    order: Object.keys(STYLES),
    show: styleName,
    of: 'game',
  },
  {
    id: 'players',
    name: 'Players',
    order: Array.from({ length: 20 }, (_, i) => String(i + 1)),
    show: (key) => key,
    of: 'game',
  },
];
function Splits({ figures }: { figures: Figures }) {
  const [id, setId] = useState<Split>('roles');
  const split = SPLITS.find((s) => s.id === id)!;
  const place = (l: Line) => {
    const i = split.order.indexOf(l.key);
    return i < 0 ? split.order.length : i;
  };
  const lines = figures[id].toSorted((a, b) => place(a) - place(b));
  return (
    <section className="panel">
      <h3>Win rates</h3>
      <Seg label="By" options={SPLITS} value={id} onChange={setId} />
      {lines.length ? (
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls
        <div className="statistics-table-wrap" tabIndex={0}>
          <table className="statistics-table">
            <thead>
              <tr>
                <th scope="col">{split.name}</th>
                <th scope="col">Games</th>
                {split.of === 'players' && <th scope="col">Players</th>}
                <th scope="col">
                  {split.of === 'game' ? 'Good wins' : 'Wins'}
                </th>
                <th scope="col">{ENJOYMENT}</th>
                {PART_IDS.map((p) => (
                  <th key={p} scope="col">
                    {PARTS[p].name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key}>
                  <th scope="row">{split.show(l.key)}</th>
                  <td>{l.games}</td>
                  {split.of === 'players' && <td>{l.seats}</td>}
                  <td>
                    <WinRate wins={l.wins} of={l.seats} games={l.games} />
                  </td>
                  <td>{one(l.enjoyment)}</td>
                  {PART_IDS.map((p) => (
                    <td key={p}>{one(l[p])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No game with a winner yet.</p>
      )}
    </section>
  );
}

const Running = ({ run, onOpen }: { run: Live; onOpen: () => void }) => (
  <button type="button" className="panel ai-live" onClick={onOpen}>
    <span className="chip is-gold">
      {run.state === 'paused' ? 'Paused' : 'Running'}
    </span>
    <strong>{run.game ? `Game ${run.game.id}` : 'Starting'}</strong>
    <span>
      {versionOf(run.script)} · {run.players} players
      {run.game && ` · ${phaseText(run.game.phase, run.game.cycle)}`}
    </span>
    <span>
      {run.place} of {run.games} · {run.speed}x
    </span>
  </button>
);

function GameList({
  games,
  onGame,
  onRemove,
}: {
  games: readonly GameRow[];
  onGame: (id: number) => void;
  onRemove: (id: number) => void;
}) {
  return (
    <ul className="ai-list">
      {games.map((g) => (
        <li key={g.id}>
          <strong>{g.id}</strong>
          <span>
            {versionOf(g.script)} · {g.players} players
          </span>
          <span>{styleName(g.style)}</span>
          <Outcome game={g} />
          <span>{g.day === null ? '–' : plural(g.day, 'day')}</span>
          <span title={ENJOYMENT}>{one(g.enjoyment)}</span>
          <span className="ai-acts">
            <button
              type="button"
              className="icon-button"
              aria-label={`View game ${g.id}`}
              onClick={() => onGame(g.id)}
            >
              <Eye />
            </button>
            {hasLog(g) && (
              <a
                className="icon-button"
                aria-label={`Download game ${g.id}`}
                href={downloadOf(g.id)}
                download
              >
                <Download />
              </a>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label={`Delete game ${g.id}`}
              onClick={() => onRemove(g.id)}
            >
              <Trash2 />
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}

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
  const [filter, setFilter] = useState<Filter>({ script: '', winner: '' });
  const [library, setLibrary] = useState<Library | null>(null);
  const [list, setList] = useState<Listed | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [open, setOpen] = useState<'' | 'take' | 'marks'>('');
  const [round, setRound] = useState(0);
  const query = queryOf(filter);

  useEffect(() => {
    let here = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      let live = true;
      try {
        const next = await ask<Library>(at('', query));
        if (!here) return;
        live = next.live.length > 0;
        setLibrary(next);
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
        at('', queryOf(filter, last?.id)),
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
  const decided = figures ? figures.good + figures.evil + figures.jester : 0;
  return (
    <>
      <div className="ai-top">
        <PageTitle>AI games</PageTitle>
        {!!figures?.games && (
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
      <div className="panel ai-row">
        <Seg
          label="Version"
          options={[{ id: '', name: 'All' }, ...VERSIONS]}
          value={filter.script}
          onChange={(script) => setFilter({ ...filter, script })}
        />
        <Seg
          label="Winner"
          options={[
            { id: '', name: 'All' },
            { id: 'good', name: 'Good' },
            { id: 'evil', name: 'Evil' },
            { id: 'jester', name: 'Jester' },
          ]}
          value={filter.winner}
          onChange={(winner) => setFilter({ ...filter, winner })}
        />
      </div>
      {figures && list ? (
        <>
          <dl className="panel ai-stats">
            <Stat name="Games" value={figures.games} />
            <Stat
              name="Good wins"
              value={
                <WinRate wins={figures.good} of={decided} games={decided} />
              }
            />
            <Stat
              name="Evil wins"
              value={
                <WinRate wins={figures.evil} of={decided} games={decided} />
              }
            />
            <Stat
              name="Jester wins"
              value={
                <WinRate wins={figures.jester} of={decided} games={decided} />
              }
            />
            <Stat name="Days" value={one(figures.days)} />
            <Stat name={ENJOYMENT} value={one(figures.enjoyment)} />
            <Stat name="Rule checks failed" value={figures.checks.failed} />
          </dl>
          <section className="panel">
            <h3>{ENJOYMENT}</h3>
            <PartStats of={figures} />
            {figures.old > 0 && (
              <p className="hint">
                {OLD_WAY}, and in no average here: {plural(figures.old, 'game')}
                .
              </p>
            )}
          </section>
          <MarkLines lines={figures.marks} />
          <Splits figures={figures} />
          <section className="panel">
            <h3>Games</h3>
            {list.games.length ? (
              <GameList
                games={list.games}
                onGame={onGame}
                onRemove={setRemoving}
              />
            ) : (
              <p className="muted">
                {query ? 'No game like this yet.' : 'No finished AI games yet.'}
              </p>
            )}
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
        !error && <p className="muted">Loading…</p>
      )}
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
