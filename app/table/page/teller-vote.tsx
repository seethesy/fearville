'use client';
import { useState } from 'react';
import { PlayerAvatar } from '@/components/player-avatar';
import { VoteChoices } from '@/components/vote-choices';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { controlValues } from './pending.ts';
import { ballotTally, voteAnswer, type VoteAnswer } from './tally.ts';
import { countDiffers } from './teller-text.ts';

const COUNTS: [VoteAnswer, string][] = [
  ['yes', 'Yes'],
  ['no', 'No'],
  ['abstain', 'Abstain'],
  ['waiting', 'Waiting'],
];
type Active = NonNullable<GameView['active']>;

/**
 * The Storyteller's vote page: how many said Yes, No and Abstain and how
 * many still have to answer, or that all votes are in, in view while the rows
 * scroll; then a row for each player with their answer to enter, change or clear; then one step
 * that answers for everyone still waiting.
 */
export function TellerVote({
  game,
  name,
  refresh,
  submit,
  controlPending,
}: Pick<
  TableContext,
  'game' | 'name' | 'refresh' | 'submit' | 'controlPending'
>) {
  const online = useTableOnline();
  const active = game.active!;
  const tally = ballotTally(active);
  const counted = active.counted ?? tally.yes;
  const more = Math.max(0, active.threshold - counted);
  const differs = countDiffers(active, tally.yes, name);
  const fill = game.controls.find((c) => c.action === 'fillVotes');
  const filling = fill ? controlPending(fill) : 'idle';
  return (
    <section className="teller-vote" aria-label="Live votes">
      <div className="teller-counts" aria-live="polite">
        <dl>
          {COUNTS.map(([answer, label]) => (
            <div key={answer} data-answer={answer}>
              <dt>{label}</dt>
              <dd className="figure">{tally.groups[answer].length}</dd>
            </div>
          ))}
        </dl>
        <p data-enough={more ? undefined : ''}>
          {more ? `${more} more to execute` : 'Enough to execute'}
        </p>
        {!tally.groups.waiting.length && (
          <p className="teller-all-in">All votes are in</p>
        )}
        {differs && <p className="teller-sway">{differs}</p>}
      </div>
      <ul className="panel teller-votes">
        {game.players.map((p) => (
          <VoteRow
            key={p.id}
            player={p}
            active={active}
            refresh={refresh}
            note={
              p.id === active.target
                ? 'Nominee'
                : !active.eligible.includes(p.id)
                  ? 'No vote left'
                  : active.sway?.player === p.id
                    ? `Counts as ${name(active.sway.by)}’s`
                    : p.alive
                      ? ''
                      : 'Last vote'
            }
          />
        ))}
      </ul>
      {fill && (
        <fieldset className="teller-fill">
          <legend>Everyone waiting</legend>
          {[
            ['false', 'No'],
            ['null', 'Abstain'],
          ].map(([yes, label]) => (
            <button
              type="button"
              className="secondary"
              key={yes}
              aria-label={`Everyone waiting: ${label}`}
              disabled={!online || filling !== 'idle'}
              onClick={() => void submit(fill, { ...controlValues(fill), yes })}
            >
              {label}
            </button>
          ))}
        </fieldset>
      )}
    </section>
  );
}

/** One player's answer. The pressed letter clears it, another changes it. */
function VoteRow({
  player,
  active,
  note,
  refresh,
}: {
  player: GameView['players'][number];
  active: Active;
  note: string;
  refresh: TableContext['refresh'];
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const votes = active.eligible.includes(player.id);
  const vote = active.votes[player.id];
  const send = async (choice: string) => {
    const clear = vote !== undefined && choice === String(vote);
    setSending(clear ? '' : choice);
    setError('');
    try {
      const response = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: clear ? 'clearVote' : 'vote',
          player: player.id,
          ballot: active.id,
          ...(!clear && { yes: choice }),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw Error(data.error || 'Unable to change vote.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      await refresh();
      setSending(null);
    }
  };
  return (
    <li
      className="teller-voter"
      data-answer={votes ? voteAnswer(active.votes, player.id) : 'none'}
    >
      <PlayerAvatar
        avatar={player.avatar}
        backdrop={player.backdrop}
        id={player.id}
        dead={!player.alive}
      />
      <span className="teller-voter-name">
        <strong>{player.name}</strong>
        {note && <small>{note}</small>}
      </span>
      {votes && (
        <VoteChoices
          compact
          label={`Vote for ${player.name}`}
          disabled={sending !== null || !online}
          value={sending ?? (vote === undefined ? '' : String(vote))}
          onChange={(choice) => void send(choice)}
        />
      )}
      {error && (
        <span role="alert" className="error">
          {error}
        </span>
      )}
    </li>
  );
}
