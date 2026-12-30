'use client';
import { useEffect, useRef, useState } from 'react';
import { PART_IDS, PARTS, WEIGHTS } from '@/lib/ai-games/enjoyment';
import { percent, plural } from '@/lib/ai-games/figures';
import { NEEDED, type Answer, type Verdict } from '@/lib/ai-games/pairs';
import type { Asked, Pairs, Results } from '@/lib/ai-games/pairs-store';
import type { Summary } from '@/lib/ai-games/summary';
import { CurseTag, PageTitle, RoleTag, Seg, Stat } from './controls';
import { ENJOYMENT } from './enjoyment';
import { ask, reason, Refused } from './request';

const PLACES = ['The first game', 'The second game'] as const;
const CHOICES: { id: Answer; name: string }[] = [
  { id: 'first', name: 'The first' },
  { id: 'second', name: 'The second' },
  { id: 'same', name: 'About the same' },
  { id: 'skip', name: 'Skip' },
];

const Told = ({ title, game }: { title: string; game: Summary }) => (
  <section className="panel ai-told">
    <h3>{title}</h3>
    <p>
      <strong>{game.result}</strong>
    </p>
    <ul>
      {game.players.map((p) => (
        <li key={p.name}>
          <strong>{p.name}</strong>
          <span className="ai-tags">
            <RoleTag id={p.role} />
            {p.curse && <CurseTag id={p.curse} />}
          </span>
          <span>{p.end}</span>
        </li>
      ))}
    </ul>
    {game.days.map((d) => (
      <div key={d.title}>
        <h4>{d.title}</h4>
        {d.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    ))}
  </section>
);

/** Two games side by side, and what the admin says of them. */
function Pair({
  pair,
  busy,
  onAnswer,
}: {
  pair: Asked;
  busy: boolean;
  onAnswer: (answer: Answer) => void;
}) {
  return (
    <>
      {pair.games ? (
        <div className="ai-pair">
          {pair.games.map((game, i) => (
            <Told key={PLACES[i]} title={PLACES[i]} game={game} />
          ))}
        </div>
      ) : (
        <p className="panel">
          The log of one of these games is no longer here, so they cannot be
          shown. Your answer is kept.
        </p>
      )}
      <fieldset className="ai-start ai-answer" disabled={busy}>
        <legend>Which game looked more fun?</legend>
        {CHOICES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={
              c.id === 'first' || c.id === 'second' ? 'primary' : 'secondary'
            }
            aria-pressed={
              pair.answer === null ? undefined : pair.answer === c.id
            }
            onClick={() => onAnswer(c.id)}
          >
            {c.name}
          </button>
        ))}
      </fieldset>
    </>
  );
}

/** A half where the score had both games level. */
const count = (n: number) => String(Math.round(n * 10) / 10);
function Said({ verdict }: { verdict: Verdict }) {
  const { decided, agreed, low, high, unseen, weights } = verdict;
  const on = `${count(unseen.proposed)} of ${decided}, and today’s in ${count(unseen.today)}`;
  return (
    <>
      <dl className="ai-stats">
        <Stat name="The score agreed" value={percent(agreed, decided)} />
        <Stat
          name="Likely between"
          value={`${percent(low, 1)} and ${percent(high, 1)}`}
        />
        <Stat name="Pairs with a favorite" value={decided} />
        <Stat name="About the same" value={verdict.same} />
        <Stat
          name="Same answer when asked again"
          value={`${verdict.alike} of ${verdict.twice}`}
        />
      </dl>
      <div className="statistics-table-wrap">
        <table className="statistics-table">
          <thead>
            <tr>
              <th scope="col">Part</th>
              <th scope="col">Weight today</th>
              <th scope="col">Would agree best</th>
            </tr>
          </thead>
          <tbody>
            {PART_IDS.map((p) => (
              <tr key={p}>
                <th scope="row">{PARTS[p].name}</th>
                <td>{WEIGHTS[p]}%</td>
                <td>{weights[p]}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ai-ending">
        {verdict.better
          ? `The new weights are better than today’s. On pairs they were not made from, they agreed in ${on}.`
          : `The new weights are not clearly better than today’s. On pairs they were not made from, they agreed in ${on}.`}
      </p>
      <p className="hint">Nothing changes by itself.</p>
    </>
  );
}

type Whose = 'mine' | 'all';
function Findings() {
  const [whose, setWhose] = useState<Whose>('mine');
  const [found, setFound] = useState<{ whose: Whose; results: Results }>();
  const [error, setError] = useState('');
  useEffect(() => {
    let here = true;
    void ask<Results>(`/pairs?results=${whose}`)
      .then((results) => {
        if (!here) return;
        setFound({ whose, results });
        setError('');
      })
      .catch((e: unknown) => here && setError(reason(e)));
    return () => {
      here = false;
    };
  }, [whose]);
  const results = found?.whose === whose ? found.results : null;
  return (
    <section className="panel">
      <h3>{ENJOYMENT} and people</h3>
      <Seg
        label="Answers of"
        options={[
          { id: 'mine', name: 'You' },
          { id: 'all', name: 'All admins' },
        ]}
        value={whose}
        onChange={setWhose}
      />
      <div className="ai-found" aria-live="polite">
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : !results ? (
          <p className="muted">Loading…</p>
        ) : (
          <>
            <p>
              {plural(results.answered, 'pair')} answered
              {whose === 'all' && ` by ${plural(results.admins, 'admin')}`}.
              {results.left > 0 &&
                ` ${results.left} more to go before they say anything of the score.`}
            </p>
            {results.verdict && <Said verdict={results.verdict} />}
          </>
        )}
      </div>
    </section>
  );
}

/** Which of two games looked more fun, pair after pair. */
export function Compare({ onRecord }: { onRecord: () => void }) {
  const [view, setView] = useState<'pairs' | 'results'>('pairs');
  const [pairs, setPairs] = useState<Pairs | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const place = useRef<HTMLParagraphElement>(null);
  const pair = pairs?.pair;

  async function show(what: () => Promise<Pairs>) {
    setBusy(true);
    try {
      setPairs(await what());
      setError('');
      // The next pair is read from its top.
      place.current?.focus();
    } catch (e) {
      setError(reason(e));
      if (e instanceof Refused && e.code === 'AI_PAIR_ANSWERED')
        setPairs(await ask<Pairs>('/pairs').catch(() => null));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let here = true;
    void ask<Pairs>('/pairs')
      .then((next) => here && setPairs(next))
      .catch((e: unknown) => here && setError(reason(e)));
    return () => {
      here = false;
    };
  }, []);

  return (
    <>
      <div className="ai-top">
        <PageTitle>Compare pairs</PageTitle>
        <button type="button" className="secondary" onClick={onRecord}>
          All games
        </button>
      </div>
      <div className="panel ai-controls">
        <Seg
          label="View"
          options={[
            { id: 'pairs', name: 'Pairs' },
            { id: 'results', name: 'Results' },
          ]}
          value={view}
          onChange={setView}
        />
        {view === 'pairs' && pairs && (
          <>
            <p ref={place} tabIndex={-1} className="ai-place">
              {pair && `Pair ${pair.n}. `}
              {pairs.answered < NEEDED
                ? `${pairs.answered} of ${NEEDED} answered`
                : `${pairs.answered} answered`}
            </p>
            {(pair ? pair.n > 1 : pairs.answered > 0) && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() =>
                  void show(() =>
                    ask<Pairs>(`/pairs?n=${pair ? pair.n - 1 : pairs.last}`),
                  )
                }
              >
                Back
              </button>
            )}
            {pair?.answer && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => void show(() => ask<Pairs>('/pairs'))}
              >
                Next new pair
              </button>
            )}
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {view === 'results' ? (
        <Findings />
      ) : pair ? (
        <Pair
          pair={pair}
          busy={busy}
          onAnswer={(answer) => {
            const { n, first, second } = pair;
            void show(() => ask<Pairs>('/pairs', { n, first, second, answer }));
          }}
        />
      ) : pairs ? (
        <p className="panel">{pairs.missing}</p>
      ) : (
        !error && <p className="muted">Loading…</p>
      )}
    </>
  );
}
