'use client';
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  mergeText,
  type TextMessage,
  type TextPage,
  reportMark,
} from '@/lib/game/online/text';
import { MessageReportDialog, type ReportedMessage } from './report.tsx';
import { speakerName } from './status.ts';
import { TextFeed } from './text-feed.tsx';

type Loaded = TextPage & { me: string; error?: string };

/**
 * The Village Square of a finished Online Play game, read beside its recap
 * by an account that took part. It loads when first opened and reads back
 * a page at a time.
 */
export function SquareTranscript({
  game,
  players,
}: {
  /** The finished game's id, as its recap has it. */
  game: string;
  /** The recap's seats, for the names beside what was said. */
  players: readonly { id: string; name: string }[];
}) {
  const [items, setItems] = useState<TextMessage[]>([]);
  const [before, setBefore] = useState<number | null>(null);
  const [me, setMe] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'ready'>('idle');
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState<ReportedMessage | null>(null);
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  async function load(cursor?: number) {
    if (state === 'busy') return;
    setState('busy');
    setError('');
    try {
      const params = new URLSearchParams({
        id: game,
        ...(cursor ? { before: String(cursor) } : {}),
      });
      const response = await fetch('/api/social/recap/square?' + params, {
        cache: 'no-store',
      });
      const data = (await response.json()) as Loaded;
      if (!response.ok)
        throw Error(data.error || 'Could not load the Village Square.');
      setItems((held) => mergeText(held, data.items));
      setBefore(data.before);
      setMe(data.me);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not load the Village Square.',
      );
    } finally {
      setState('ready');
    }
  }
  const first = state !== 'ready' && !items.length;
  return (
    <details
      className="panel session-recap square-transcript"
      onToggle={(e) => {
        if (e.currentTarget.open && state === 'idle') void load();
      }}
    >
      <summary>
        <ChevronRight className="recap-arrow" size={20} />
        <strong>Village Square</strong>
      </summary>
      <TextFeed
        label="Village Square messages of this game"
        items={items}
        me={me}
        nameOf={(seat) => speakerName(players, seat)}
        live={false}
        dated
        loading={first}
        error={items.length ? '' : error}
        empty="Nothing was said in the Village Square."
        older={
          before === null
            ? undefined
            : {
                busy: state === 'busy',
                error: items.length ? error : '',
                load: () => void load(before),
              }
        }
        report={{
          done: reported,
          open: (m) =>
            setReporting({
              id: reportMark(m),
              from: m.from,
              quote: { name: speakerName(players, m.from), text: m.text },
              target: { kind: 'square', game, messageId: m.id },
            }),
        }}
      />
      {reporting && (
        <MessageReportDialog
          message={reporting}
          onClose={() => setReporting(null)}
          onSent={(id) => setReported((ids) => new Set(ids).add(id))}
        />
      )}
    </details>
  );
}
