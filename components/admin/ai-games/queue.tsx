'use client';
import { useRef, useState } from 'react';
import { Pause, Play, Trash2 } from 'lucide-react';
import { capital, plural } from '@/lib/ai-games/figures';
import { versionOf } from '@/lib/ai-games/log';
import { FAST, MOST_LANES, speedName } from '@/lib/ai-games/settings';
import type { AiRecordPage, QueuedRun } from '@/lib/ai-games/service';
import { phaseText } from '@/lib/ai-games/watch';
import { Seg } from './controls';
import { styleName } from './game';
import { AskFirst, RowActs, useFollow, type Way } from './order';
import { ask, reason } from './request';

type QueueNow = AiRecordPage['queue'];

const LANES = Array.from({ length: MOST_LANES }, (_, i) => ({
  id: i + 1,
  name: String(i + 1),
}));

const What = ({ set }: { set: QueuedRun }) => (
  <span>
    {versionOf(set.script)} · {set.players} players · {styleName(set.style)} ·{' '}
    {speedName(set.speed)}
    {set.by && <> · added by {set.by}</>}
  </span>
);

/** A set that is played. Opens its page. */
const Playing = ({ set, onOpen }: { set: QueuedRun; onOpen: () => void }) => (
  <button type="button" className="ai-live" onClick={onOpen}>
    <span className="chip is-gold">
      {set.state === 'paused' ? 'Paused' : 'Running'}
    </span>
    <strong>{set.game ? `Game ${set.game.id}` : 'Starting'}</strong>
    <span>
      {set.place} of {set.games}
      {set.game &&
        set.speed !== FAST &&
        ` · ${phaseText(set.game.phase, set.game.cycle)}`}
    </span>
    <What set={set} />
  </button>
);

/** A set that waits, with its place among them. */
function Waiting({
  set,
  place,
  of,
  onMove,
  onRemove,
}: {
  set: QueuedRun;
  place: number;
  of: number;
  onMove: (way: Way) => void;
  onRemove: () => void;
}) {
  const name = `${plural(set.games, 'game')} at place ${place}`;
  return (
    <li data-set={set.id}>
      <span className="chip">Waiting</span>
      <strong>{plural(set.games, 'game')}</strong>
      <What set={set} />
      <RowActs
        name={name}
        place={place}
        of={of}
        onMove={onMove}
        onRemove={onRemove}
      />
    </li>
  );
}

/** What it means that sets leave the queue. */
function lossOf(what: QueuedRun | 'all', { waiting, failed }: QueueNow) {
  if (what !== 'all')
    return what.state === 'failed'
      ? 'It leaves the queue. The games it finished stay.'
      : `Its ${plural(what.games, 'game')} will not be played.`;
  const games = waiting.reduce((n, s) => n + s.games, 0);
  return [
    waiting.length > 0 &&
      `${plural(waiting.length, 'waiting set')} with ${plural(games, 'game')} will not be played.`,
    failed.length > 0 && 'The sets that failed leave the queue.',
    'What is playing goes on.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** The sets that are played, wait or failed, and what can be done with them. */
export function Queue({
  queue,
  live,
  said,
  onRun,
  onChanged,
}: {
  queue: QueueNow;
  live: readonly QueuedRun[];
  /** What was just added to it. */
  said?: string;
  onRun: (id: string) => void;
  /** Looks at everything again. */
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asked, setAsked] = useState<QueuedRun | 'all' | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const { list, follow } = useFollow<HTMLOListElement>(queue);
  const { waiting, failed, lanes, paused, left, room } = queue;

  /** Asks for a change. Answers with what went wrong, or ''. */
  async function change(body: object): Promise<string> {
    if (busy) return '';
    setBusy(true);
    setError('');
    try {
      await ask('/queue', body);
      setAsked(null);
      return '';
    } catch (e) {
      return reason(e);
    } finally {
      setBusy(false);
      onChanged();
    }
  }
  const now = (body: object) => void change(body).then(setError);
  function move(id: string, way: Way) {
    follow(id, way);
    now({ action: way, id });
  }
  return (
    <section className="panel">
      <div className="ai-head">
        <h3 ref={head} tabIndex={-1}>
          Queue
        </h3>
        <button
          type="button"
          className="secondary"
          aria-label={paused ? 'Continue the queue' : 'Pause the queue'}
          disabled={busy}
          onClick={() => now({ action: paused ? 'continue' : 'pause' })}
        >
          {paused ? <Play /> : <Pause />}
          {paused ? 'Continue' : 'Pause'}
        </button>
        {waiting.length + failed.length > 0 && (
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => setAsked('all')}
          >
            <Trash2 />
            Clear
          </button>
        )}
      </div>
      <Seg
        label="Sets at once"
        options={LANES}
        value={lanes}
        disabled={busy}
        onChange={(n) => now({ action: 'lanes', lanes: n })}
      />
      <output className="hint">
        {[
          said,
          paused && 'Paused: what is playing goes on, and nothing else starts.',
          `${left ? `${plural(left, 'game')} to play` : 'Nothing to play'}, room for ${room.toLocaleString('en-US')} more.`,
        ]
          .filter(Boolean)
          .join(' ')}
      </output>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <ol className="ai-queue" ref={list}>
        {live.map((set) => (
          <li key={set.id}>
            <Playing set={set} onOpen={() => onRun(set.id)} />
          </li>
        ))}
        {waiting.map((set, i) => (
          <Waiting
            key={set.id}
            set={set}
            place={i + 1}
            of={waiting.length}
            onMove={(way) => move(set.id, way)}
            onRemove={() => setAsked(set)}
          />
        ))}
        {failed.map((set) => (
          <li key={set.id}>
            <span className="chip is-evil">Failed</span>
            <strong>{plural(set.games, 'game')}</strong>
            <What set={set} />
            {set.why && <span>{capital(set.why)}.</span>}
            <RowActs
              name={`failed set of ${plural(set.games, 'game')}`}
              onRemove={() => setAsked(set)}
            />
          </li>
        ))}
      </ol>
      {asked && (
        <AskFirst
          title={asked === 'all' ? 'Clear the queue?' : 'Remove this set?'}
          words={lossOf(asked, queue)}
          act={asked === 'all' ? 'Clear the queue' : 'Remove the set'}
          after={() => head.current}
          onClose={() => setAsked(null)}
          onDo={() =>
            change(
              asked === 'all'
                ? { action: 'clear' }
                : { action: 'remove', id: asked.id },
            )
          }
        />
      )}
    </section>
  );
}
