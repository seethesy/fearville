'use client';
import { useRef, useState } from 'react';
import type { RitePuzzleView } from '@/lib/rite/view';
import { LaboratoryShelves } from '../art/surfaces';
import { type Send } from './shell.tsx';
import { refuse, refusePour } from '@/hooks/use-glide';
import { pour } from '@/lib/rite/lab';
export function Laboratory({
  puzzle,
  send,
  busy,
}: {
  puzzle: RitePuzzleView;
  send: Send;
  busy: boolean;
}) {
  const [from, setFrom] = useState(''),
    [sheet, setSheet] = useState(false),
    active = puzzle.phase === 'turn' && !busy;
  // A new turn, vote or phase drops a half-made pour and closes the vote
  // sheet. The board itself stays mounted, so a pour can play to its end.
  const round = String(puzzle.turn ?? puzzle.vote?.id ?? puzzle.phase);
  const [seenRound, setSeenRound] = useState(round);
  if (seenRound !== round) {
    setSeenRound(round);
    setFrom('');
    setSheet(false);
  }
  const call = (kind: string) => {
    setSheet(false);
    void send('riteLabCall', { kind, turn: puzzle.turn });
  };
  const lab = useRef<HTMLDivElement>(null);
  return (
    <div className="lab-puzzle" ref={lab}>
      <LaboratoryShelves
        vials={puzzle.vials ?? []}
        selected={from}
        disabled={!active}
        onSelect={(v) => {
          if (from && from !== v.id) {
            // A pour the shelves refuse nudges the source toward the vial
            // that cannot take it and outlines that vial at once; a refusal
            // from the server alone nudges the source in place.
            const source = from,
              local = !pour(puzzle.vials ?? [], { from: source, to: v.id });
            if (local) refusePour(lab.current, source, v.id);
            void send('riteLabPour', {
              from: source,
              to: v.id,
              turn: puzzle.turn,
            }).then((ok) => {
              if (!ok && !local)
                refuse({
                  piece: lab.current?.querySelector(
                    `[data-vial="${CSS.escape(source)}"]`,
                  ),
                });
            });
            setFrom('');
          } else setFrom(from === v.id ? '' : v.id);
        }}
      />
      <p className="hint">
        Tap a vial, then tap where to pour it. Match color and substance. Each
        vial holds four units.
      </p>
      {active && (
        <div className="rite-buttons">
          <button className="secondary" onClick={() => setSheet(true)}>
            Undo / Reset
          </button>
          <button
            className="secondary"
            onClick={() => void send('ritePass', { turn: puzzle.turn })}
          >
            Pass
          </button>
        </div>
      )}
      {sheet && (
        <dialog open className="rite-vote-sheet" aria-label="Call a vote">
          <h3>Call a vote</h3>
          <button
            className="secondary"
            disabled={!puzzle.canUndo}
            onClick={() => call('undo')}
          >
            Undo the last pour tonight
          </button>
          <button className="secondary" onClick={() => call('reset')}>
            Reset the original puzzle
          </button>
          <p>Everyone else must agree. Calling a vote uses your turn.</p>
          <button className="secondary" onClick={() => setSheet(false)}>
            Never mind
          </button>
        </dialog>
      )}
      {puzzle.vote && (
        <div className="rite-vote-sheet" aria-live="polite">
          <h3>A vote has been called</h3>
          <p>
            {puzzle.vote.kind === 'undo'
              ? 'Undo tonight’s last pour?'
              : 'Reset to the original puzzle?'}
          </p>
          <p>
            Everyone else must agree. Votes are anonymous and stay open until
            everyone answers or the Rite closes.
          </p>
          {puzzle.vote.canVote && !puzzle.vote.answered && (
            <div className="confirmation-actions">
              <button
                className="confirmation-yes"
                disabled={busy}
                onClick={() =>
                  void send('riteLabBallot', {
                    vote: puzzle.vote!.id,
                    yes: true,
                  })
                }
              >
                Yes
              </button>
              <button
                className="confirmation-no"
                disabled={busy}
                onClick={() =>
                  void send('riteLabBallot', {
                    vote: puzzle.vote!.id,
                    yes: false,
                  })
                }
              >
                No
              </button>
            </div>
          )}
        </div>
      )}
      {puzzle.voteResult && (
        <p className="rite-notice">
          The vote {puzzle.voteResult.passed ? 'passed' : 'failed'}.
        </p>
      )}
      {puzzle.ruined && (
        <p className="rite-error">
          The brew is ruined. The laboratory resets to the start of tonight.
        </p>
      )}
    </div>
  );
}
