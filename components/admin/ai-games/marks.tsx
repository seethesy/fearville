'use client';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FORMULA, PART_IDS, PARTS } from '@/lib/ai-games/enjoyment';
import { clock, entriesOf, listed } from '@/lib/ai-games/entries';
import { one, plural } from '@/lib/ai-games/figures';
import type { GameRow, MarkLine } from '@/lib/ai-games/library';
import type { GameLog } from '@/lib/ai-games/log';
import {
  MARKS_SIZE,
  MOST_MARK,
  spreadOf,
  type Loaded,
} from '@/lib/ai-games/marks';
import type { GameMarks } from '@/lib/ai-games/marks-store';
import { ENJOYMENT } from './enjoyment';
import { ask, reason } from './request';

const BESIDE = `Out of ${MOST_MARK}, and no part of the score.`;

/** The marks of many games, a line for each model and set of questions. */
export function MarkLines({ lines }: { lines: readonly MarkLine[] }) {
  if (!lines.length) return null;
  const unchecked = lines.reduce((n, l) => n + l.unchecked, 0);
  return (
    <section className="panel">
      <h3>LLM marks</h3>
      <p>{BESIDE}</p>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls */}
      <div className="statistics-table-wrap" tabIndex={0}>
        <table className="statistics-table">
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col">Questions version</th>
              <th scope="col">Games</th>
              {PART_IDS.map((p) => (
                <th key={p} scope="col">
                  {PARTS[p].name}
                </th>
              ))}
              <th scope="col">Between readings</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={`${l.questions} ${l.model}`}>
                <th scope="row">{l.model}</th>
                <td>{l.questions}</td>
                <td>{l.games}</td>
                {PART_IDS.map((p) => (
                  <td key={p}>{one(l[p])}</td>
                ))}
                <td>{one(l.spread)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unchecked > 0 && (
        <p className="hint">
          Not checked against a log, which was gone by then:{' '}
          {plural(unchecked, 'game')}.
        </p>
      )}
    </section>
  );
}

/** The marks of one game beside its score, and what each reading says. */
export function Marks({
  marks,
  row,
  log,
}: {
  marks: GameMarks;
  row: GameRow;
  log: GameLog | null;
}) {
  const { readings } = marks;
  const entries = log ? entriesOf(log.seats, log.events) : [];
  /** The event a mark names, as the log tells it. */
  const told = (n: number) => {
    const e = entries.find((x) => x.n === n || x.with?.includes(n));
    return e
      ? `#${n}, ${clock(e.at)}: ${[e.who, e.did].filter(Boolean).join(' ')}`
      : `#${n}`;
  };
  return (
    <section className="panel">
      <h3>LLM marks</h3>
      <p>
        By {marks.model}, questions version {marks.questions}. {BESIDE}
      </p>
      {!marks.checked && (
        <p className="hint">
          Not checked against the log, which was gone when they came.
        </p>
      )}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls */}
      <div className="statistics-table-wrap" tabIndex={0}>
        <table className="statistics-table">
          <thead>
            <tr>
              <th scope="col">Part</th>
              <th scope="col">{ENJOYMENT}, of 10</th>
              <th scope="col">Mark, of {MOST_MARK}</th>
              <th scope="col">Readings</th>
              <th scope="col">Between readings</th>
            </tr>
          </thead>
          <tbody>
            {PART_IDS.map((p) => {
              const { mean, low, high } = spreadOf(readings, p);
              return (
                <tr key={p}>
                  <th scope="row">{PARTS[p].name}</th>
                  <td>{one(row.formula === FORMULA ? row[p] : null)}</td>
                  <td>{one(mean)}</td>
                  <td>{readings.map((r) => r[p].mark).join(', ')}</td>
                  <td>{high - low}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <details>
        <summary>The reasons</summary>
        <dl className="ai-reasons">
          {PART_IDS.map((p) => (
            <div key={p}>
              <dt>{PARTS[p].name}</dt>
              {readings.map((r, i) => (
                <dd key={i}>
                  <b>{r[p].mark}</b> {r[p].why}{' '}
                  <small>{told(r[p].event)}</small>
                </dd>
              ))}
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}

const games = (ids: readonly number[]) =>
  `${ids.length} (${listed(ids.map(String))})`;
/** What came of a file, line by line. */
function Outcome({ loaded }: { loaded: Loaded }) {
  const { taken, replaced, same, unchecked, refused } = loaded;
  return (
    <>
      {!!taken.length && <p>Games marked: {games(taken)}.</p>}
      {!!replaced.length && <p>Marks replaced: {games(replaced)}.</p>}
      {!!same.length && <p>Loaded before, and the same: {games(same)}.</p>}
      {!!unchecked.length && (
        <p>
          Not checked against a log, which is no longer here: {games(unchecked)}
          .
        </p>
      )}
      {!!refused.length && (
        <>
          <p>Refused: {refused.length}.</p>
          <ul>
            {refused.map((r, i) => (
              <li key={i}>
                {r.game ? `Game ${r.game}` : 'A game'}: {r.why}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
const both = (a: Loaded, b: Loaded): Loaded => ({
  taken: [...a.taken, ...b.taken],
  replaced: [...a.replaced, ...b.replaced],
  same: [...a.same, ...b.same],
  waiting: b.waiting,
  unchecked: [...a.unchecked, ...b.unchecked],
  refused: [...a.refused, ...b.refused],
});

/** Loads the file an LLM made of a download, and says what came of it. */
export function LoadMarks({
  onClose,
  onLoaded,
}: {
  onClose: () => void;
  onLoaded: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  async function send(file: string, replace?: number[]) {
    setBusy(true);
    setError('');
    try {
      const next = await ask<Loaded>('/marks', { text: file, replace });
      setLoaded((old) => (old && replace ? both(old, next) : next));
      onLoaded();
    } catch (e) {
      setError(reason(e));
    } finally {
      setBusy(false);
    }
  }
  async function choose(file: File | undefined) {
    if (!file) return;
    setLoaded(null);
    if (file.size > MARKS_SIZE) {
      setError('The file is too large. Load at most 1 MB at a time.');
      return;
    }
    const next = await file.text();
    setText(next);
    await send(next);
  }
  const waiting = loaded?.waiting ?? [];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="action-dialog ai-dialog">
        <DialogHeader>
          <DialogTitle>Load marks</DialogTitle>
        </DialogHeader>
        <label className="field">
          The file an LLM made from a download with the questions
          <input
            type="file"
            accept=".json,.md,.txt,application/json"
            disabled={busy}
            onChange={(e) => {
              const [file] = e.target.files ?? [];
              void choose(file);
              // The same file can be chosen again.
              e.target.value = '';
            }}
          />
        </label>
        <output aria-live="polite">
          {busy && 'Checking the marks…'}
          {loaded && <Outcome loaded={loaded} />}
        </output>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {waiting.length > 0 && (
          <p>
            Other marks are kept already for {games(waiting)}. Replace them with
            the ones in this file?
          </p>
        )}
        <div className="actions">
          {waiting.length > 0 && loaded ? (
            <>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setLoaded({ ...loaded, waiting: [] })}
              >
                Keep the old ones
              </button>
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => void send(text, waiting)}
              >
                Replace
              </button>
            </>
          ) : (
            <button type="button" className="secondary" onClick={onClose}>
              Close
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
