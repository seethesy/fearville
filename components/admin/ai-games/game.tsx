'use client';
import { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { STYLES, STYLE_PARTS } from '@/lib/game/storyteller/styles';
import { capital, one } from '@/lib/ai-games/figures';
import { versionOf, type GameLog } from '@/lib/ai-games/log';
import { FORMULA } from '@/lib/ai-games/enjoyment';
import type { GameRow, SeatRow } from '@/lib/ai-games/library';
import type { GameMarks } from '@/lib/ai-games/marks-store';
import { PageTitle, Seg, Stat } from './controls';
import { ENJOYMENT, OLD_WAY, PartStats, PlayerEnjoyment } from './enjoyment';
import { LogView } from './log-view';
import { Marks } from './marks';
import { Remove } from './remove';
import { ask, reason } from './request';
import { Seats } from './seats';
import { DOWNLOAD, Take } from './take';

/** How a finished game came out, as a chip shows it. */
export function Outcome({ game }: { game: Pick<GameRow, 'winner' | 'state'> }) {
  const { winner, state } = game;
  return (
    <span className={`chip${winner ? ` is-${winner}` : ''}`}>
      {capital(winner ?? state)}
    </span>
  );
}
export const styleName = (id: string) =>
  id in STYLES ? STYLES[id as keyof typeof STYLES].name : capital(id);
/** A game that was given up has no log, and so nothing to download. */
export const hasLog = (game: GameRow) => game.checks_tried !== null;
export const downloadOf = (id: number) => `${DOWNLOAD}?game=${id}`;

const share = (n: number, of: number) => (of ? `${n} of ${of}` : '–');
function PlayerFigures({ log }: { log: GameLog }) {
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls
    <div className="statistics-table-wrap" tabIndex={0}>
      <table className="statistics-table">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Choices</th>
            <th scope="col">At random</th>
            <th scope="col">True information</th>
            <th scope="col">Votes for their team</th>
          </tr>
        </thead>
        <tbody>
          {log.seats.map((s, i) => {
            const x = log.result.seats[i];
            return (
              <tr key={s.id}>
                <th scope="row">{s.name}</th>
                <td>{x.choices}</td>
                <td>{x.random}</td>
                <td>{share(x.toldTrue, x.told)}</td>
                <td>{share(x.votesHelped, x.votes)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** What the game was like: the table's parts, then every player's. */
function Felt({ row, seats }: { row: GameRow; seats: readonly SeatRow[] }) {
  if (row.enjoyment === null) return null;
  return (
    <section className="panel">
      <h3>{ENJOYMENT}</h3>
      {row.formula === FORMULA ? (
        <>
          <PartStats of={row} />
          <PlayerEnjoyment row={row} seats={seats} />
        </>
      ) : (
        <p>
          {OLD_WAY}: {one(row.enjoyment)} from five other parts.
        </p>
      )}
    </section>
  );
}

type Finished = {
  row: GameRow;
  seats: SeatRow[];
  marks: GameMarks | null;
  log: GameLog | null;
};
/** One finished game: its result, its players, its log and their figures. */
export function Game({
  id,
  onRecord,
  onSet,
}: {
  id: number;
  onRecord: () => void;
  /** Opens the record on the games that were started together with it. */
  onSet: (set: string) => void;
}) {
  const [game, setGame] = useState<Finished | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'log' | 'stats'>('log');
  const [removing, setRemoving] = useState(false);
  const [taking, setTaking] = useState(false);
  useEffect(() => {
    let here = true;
    void ask<Finished>(`/game?id=${id}`)
      .then((g) => here && setGame(g))
      .catch((e: unknown) => here && setError(reason(e)));
    return () => {
      here = false;
    };
  }, [id]);
  const row = game?.row;
  const log = game?.log;
  const weights = log?.game.storyteller.weights;
  return (
    <>
      <div className="ai-top">
        <PageTitle>Game {id}</PageTitle>
        {row && <Outcome game={row} />}
        {row && (row.of ?? 1) > 1 && (
          <button
            type="button"
            className="secondary"
            onClick={() => onSet(row.run)}
          >
            Its set of {row.of}
          </button>
        )}
        <button type="button" className="secondary" onClick={onRecord}>
          All games
        </button>
      </div>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : (
        !game && <p className="muted">Loading…</p>
      )}
      {row && (
        <>
          <div className="panel">
            <dl className="ai-stats">
              <Stat name="Version" value={versionOf(row.script)} />
              <Stat name="Players" value={row.players} />
              <Stat name="Storyteller" value={styleName(row.style)} />
              <Stat name="Days" value={row.day ?? '–'} />
              <Stat name={ENJOYMENT} value={one(row.enjoyment)} />
              <Stat
                name="Rule checks failed"
                value={row.checks_failed ?? '–'}
              />
            </dl>
            <p className="ai-ending">
              {log
                ? `${row.winner ? 'Won on' : 'Ended on'} ${log.result.when}: ${log.result.reason}.`
                : `It has no log: ${row.reason ?? 'it was given up'}.`}
              {row.style === 'custom' &&
                weights &&
                ` Weights: ${STYLE_PARTS.map((p) => `${p} ${weights[p]}%`).join(', ')}.`}
            </p>
          </div>
          <div className="panel ai-controls">
            {log && (
              <>
                <Seg
                  label="View"
                  options={[
                    { id: 'log', name: 'Log' },
                    { id: 'stats', name: 'Stats' },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setTaking(true)}
                >
                  <Download />
                  Download
                </button>
              </>
            )}
            <button
              type="button"
              className="danger"
              onClick={() => setRemoving(true)}
            >
              <Trash2 />
              Delete game
            </button>
          </div>
        </>
      )}
      {game && <Felt row={game.row} seats={game.seats} />}
      {game?.marks && (
        <Marks marks={game.marks} row={game.row} log={game.log} />
      )}
      {log && (
        <div className="ai-cols">
          <section className="panel">
            <h3>Players</h3>
            <Seats
              seats={log.seats.map((s, i) => {
                const { alive, how, died } = log.result.seats[i];
                return { ...s, alive, end: `${capital(how)}, ${died}` };
              })}
            />
          </section>
          <section className="panel">
            <h3>{tab === 'log' ? 'Log' : 'Stats'}</h3>
            {tab === 'log' ? (
              <LogView game={id} seats={log.seats} events={log.events} />
            ) : (
              <PlayerFigures log={log} />
            )}
          </section>
        </div>
      )}
      {taking && (
        <Take
          title={`Download game ${id}`}
          query={`game=${id}`}
          onClose={() => setTaking(false)}
        />
      )}
      {removing && (
        <Remove id={id} onClose={() => setRemoving(false)} onDone={onRecord} />
      )}
    </>
  );
}
