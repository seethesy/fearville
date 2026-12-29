'use client';
import { useRef, useState } from 'react';
import type { RitePuzzleView } from '@/lib/rite/view';
import type { Vial } from '@/lib/rite/types';
import { LaboratoryShelves } from '../art/laboratory/shelves';
import { Spoken } from '../spoken';
import { type Send } from './shell.tsx';
import { refuse } from '@/hooks/use-glide';
import { useShelfNotice, useVialTaps } from '@/hooks/use-vials';
export function Laboratory({
  puzzle,
  send,
  busy,
  onPicked,
  onRefused = () => {},
  onRest,
}: {
  puzzle: RitePuzzleView;
  send: Send;
  busy: boolean;
  /** A vial was picked or put back: an earlier refusal is past. */
  onPicked?: () => void;
  /** Says why a vial cannot be picked or poured. */
  onRefused?: (reason: string) => void;
  /** Called with the vials once every pour into them has played. */
  onRest?: (vials: Vial[]) => void;
}) {
  const lab = useRef<HTMLDivElement>(null),
    vials = puzzle.vials ?? [];
  const [sheet, setSheet] = useState(false),
    active = puzzle.phase === 'turn' && !busy;
  const { said, own } = useShelfNotice(vials, busy);
  // A pour that only the server refuses nudges the source in place.
  const { from, takePour, clear, tap } = useVialTaps({
    vials,
    shelves: lab,
    onPicked,
    onRefused,
    onPour: (pour) => {
      own(pour);
      void send('riteLabPour', { ...pour, turn: puzzle.turn }).then((ok) => {
        if (ok) return;
        own(null);
        takePour();
        refuse({
          piece: lab.current?.querySelector(
            `[data-vial="${CSS.escape(pour.from)}"]`,
          ),
        });
      });
    },
  });
  // A new turn, vote or phase drops a half-made pour and closes the vote
  // sheet. The board itself stays mounted, so a pour can play to its end.
  const round = String(puzzle.turn ?? puzzle.vote?.id ?? puzzle.phase);
  const [seenRound, setSeenRound] = useState(round);
  if (seenRound !== round) {
    setSeenRound(round);
    clear();
    setSheet(false);
  }
  const call = (kind: string) => {
    setSheet(false);
    void send('riteLabCall', { kind, turn: puzzle.turn });
  };
  return (
    <div className="lab-puzzle" ref={lab}>
      <LaboratoryShelves
        vials={vials}
        selected={from}
        disabled={!active}
        onSelect={tap}
        takePour={takePour}
        watching
        onRest={onRest}
      />
      <Spoken said={said} />
      <p className="hint">
        Gather each liquid into a vial of its own. Tap a vial, then tap where to
        pour it. Match color and substance. Each vial holds four units, and a
        vial full of one liquid locks.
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
