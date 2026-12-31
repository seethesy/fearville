'use client';
import { useState } from 'react';
import { Lock } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import { Sheet } from '@/components/ui/sheet';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import {
  executionPayload,
  executionPicks,
  executionWinner,
  picksMissing,
  type ExecutionForm,
} from './execution.ts';
import { FieldInput, type Values } from './fields.tsx';
import { waitingReason } from './next-action.ts';
import { controlValues } from './pending.ts';

type Table = Pick<
  TableContext,
  'game' | 'name' | 'open' | 'socket' | 'submit' | 'controlPending'
>;

/**
 * The end of the day: how the leader's vote came out, every pick their death
 * needs, then the Storyteller's ruling, "Execute Player 7" or "No execution".
 * When the votes name nobody only "No execution" stands here, and it is the
 * step forward. Executing somebody the votes did not choose is a link below,
 * and asks first. `quiet` as on the day card.
 */
export function TellerReview({
  quiet,
  game,
  name,
  open,
  socket,
  submit,
  controlPending,
}: { quiet: boolean } & Table) {
  const [values, setValues] = useState<Values>({});
  const ruling = game.ruling;
  const none = game.controls.find((c) => c.action === 'noExecution');
  const phase = game.controls.find((c) => c.action === 'overridePhase');
  if (!ruling || !none) return null;
  const form = ruling.executions.find((e) => e.player === ruling.leader);
  const picks = form ? executionPicks(form, values, name) : [];
  const pending = controlPending(none);
  const reason = none.reason ?? waitingReason(socket.connected, pending);
  const busy = !!reason || pending !== 'idle';
  const gold = !form && !quiet;
  return (
    <section
      className={
        'panel next-action teller-review' + (gold ? ' frame-gold' : '')
      }
      aria-label="Next step"
      data-tutorial="flow-panel"
    >
      {form && <LeaderVote game={game} leader={form.player} />}
      {form && (
        <ExecutionAsk
          {...{ game, name, form, picks, values }}
          onChange={setValues}
        />
      )}
      {reason && (
        <p className="next-action-reason" id="next-action-reason">
          <Lock aria-hidden="true" />
          {reason}
        </p>
      )}
      {form && (
        <ExecuteButton
          {...{ form, picks, values, submit, controlPending, game }}
          disabled={busy}
          describedBy={reason ? 'next-action-reason' : undefined}
          label={`Execute ${name(form.player)}`}
        />
      )}
      <button
        type="button"
        className={gold ? 'primary full' : 'secondary full'}
        aria-describedby={reason ? 'next-action-reason' : undefined}
        disabled={busy}
        onClick={() => void submit(none, controlValues(none))}
      >
        <ActionLabel state={pending}>No execution</ActionLabel>
      </button>
      {phase && (
        <button
          type="button"
          className="secondary full"
          disabled={busy}
          onClick={() =>
            void submit(phase, { ...controlValues(phase), phase: 'nomination' })
          }
        >
          More nominations
        </button>
      )}
      <ExecuteOther
        {...{ game, name, submit, controlPending }}
        disabled={busy}
      />
      {phase && (
        <button
          type="button"
          className="quiet-link"
          onClick={() => open(phase)}
        >
          Another phase
        </button>
      )}
    </section>
  );
}

/** How the leader's vote came out, with what an execution needs. */
function LeaderVote({
  game,
  leader,
}: Pick<TableContext, 'game'> & { leader: string }) {
  const ballot = game.ballots.findLast((b) => b.target === leader);
  if (!ballot) return null;
  const answers = ballot.eligible.map((id) => ballot.votes[id] ?? null);
  const count = (answer: boolean | null) =>
    answers.filter((a) => a === answer).length;
  return (
    <dl className="teller-figures">
      {(
        [
          ['yes', 'Yes', ballot.count ?? count(true)],
          ['no', 'No', count(false)],
          ['abstain', 'No vote', count(null)],
          ['needed', 'Needed', ballot.threshold],
        ] as const
      ).map(([answer, label, value]) => (
        <div key={answer} data-answer={answer}>
          <dt>{label}</dt>
          <dd className="figure">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Chosen = {
  form: ExecutionForm;
  picks: ReturnType<typeof executionPicks>;
  values: Values;
};

/** What the Storyteller reads when an execution would end the game. */
const WINS: Record<'Good' | 'Evil' | 'Jester', string> = {
  Good: 'The Horror dies. Good wins.',
  Evil: 'Two players are left. Evil wins.',
  Jester: 'The game ends at once, and the Jester is the only winner.',
};

/** What an execution needs chosen, what it sets off, and who wins by
 * it. */
function ExecutionAsk({
  game,
  name,
  form,
  picks,
  values,
  onChange,
}: Chosen &
  Pick<TableContext, 'game' | 'name'> & {
    onChange: (values: Values) => void;
  }) {
  const winner = executionWinner(game, form, picks, values);
  return (
    <>
      {picks.map((field) => (
        <FieldInput
          key={field.key}
          field={field}
          value={values[field.key] ?? ''}
          onChange={(v) => onChange({ ...values, [field.key]: v })}
          players={game.players}
          script={game.script}
          storyteller
        />
      ))}
      {form.saved && (
        <p className="teller-note">
          {name(form.player)} survives: {form.saved}.
        </p>
      )}
      {form.notes.map((note) => (
        <p className="teller-note" key={note}>
          {note}
        </p>
      ))}
      {winner && winner !== game.rulesWinner && (
        <p className="teller-wins" data-side={winner}>
          {WINS[winner]}
        </p>
      )}
    </>
  );
}

/** The red button, off until every pick is made. */
function ExecuteButton({
  form,
  picks,
  values,
  label,
  disabled,
  describedBy,
  onDone,
  game,
  submit,
  controlPending,
}: Chosen & {
  label: string;
  disabled: boolean;
  describedBy?: string;
  onDone?: () => void;
} & Pick<Table, 'game' | 'submit' | 'controlPending'>) {
  const missing = picksMissing(picks, values);
  const none = game.controls.find((c) => c.action === 'noExecution')!;
  const control = { ...none, action: 'execute' };
  return (
    <button
      type="button"
      className="danger full"
      aria-describedby={describedBy}
      disabled={disabled || missing}
      onClick={() => {
        void submit(control, {
          ...controlValues(none),
          ...executionPayload(form, picks, values),
        });
        onDone?.();
      }}
    >
      <ActionLabel state={controlPending(control)}>{label}</ActionLabel>
    </button>
  );
}

/** Executing somebody the votes did not choose: pick them, then a question. */
function ExecuteOther({
  game,
  name,
  submit,
  controlPending,
  disabled,
}: Omit<Table, 'open' | 'socket'> & { disabled: boolean }) {
  const [asking, setAsking] = useState(false);
  const [target, setTarget] = useState('');
  const [values, setValues] = useState<Values>({});
  const ruling = game.ruling!;
  const others = ruling.executions.filter((e) => e.player !== ruling.leader);
  // A pardon, and a shield over the leader, stop every execution today.
  if (['pardoned', 'shielded'].includes(ruling.why) || !others.length)
    return null;
  const form = others.find((e) => e.player === target);
  const picks = form ? executionPicks(form, values, name) : [];
  const choose = (id: string) => {
    setTarget(id);
    setValues({});
  };
  return (
    <>
      <button
        type="button"
        className="quiet-link"
        disabled={disabled}
        onClick={() => {
          choose('');
          setAsking(true);
        }}
      >
        Execute someone else
      </button>
      <Sheet
        open={asking}
        onOpenChange={setAsking}
        title={form ? `Execute ${name(target)}?` : 'Execute someone else'}
        footer={
          form && (
            <div className="teller-pair">
              <button
                type="button"
                className="secondary"
                onClick={() => choose('')}
              >
                Back
              </button>
              <ExecuteButton
                {...{ form, picks, values, game, submit }}
                {...{ controlPending, disabled }}
                label="Execute"
                onDone={() => setAsking(false)}
              />
            </div>
          )
        }
      >
        {form ? (
          <>
            <p>The votes did not decide this.</p>
            <ExecutionAsk
              {...{ game, name, form, picks, values }}
              onChange={setValues}
            />
          </>
        ) : (
          <PlayerTiles label="Players">
            {others.map((e) => {
              const player = game.players.find((p) => p.id === e.player)!;
              return (
                <PlayerTile
                  key={e.player}
                  player={player}
                  onChoose={() => choose(e.player)}
                />
              );
            })}
          </PlayerTiles>
        )}
      </Sheet>
    </>
  );
}

/** Who stands on the scaffold at the end of the day: whoever leads, and after
 * the ruling whoever was executed or spared. */
export function reviewOnStage(game: GameView) {
  const { ruling } = game;
  if (!ruling) return null;
  const id =
    ruling.ruled === 'execution'
      ? game.execution
      : ruling.ruled === 'none'
        ? ruling.spared
        : ruling.about;
  if (!id) return null;
  const ballot = ruling.ruled
    ? undefined
    : game.ballots.findLast((b) => b.target === ruling.leader);
  return {
    id,
    news: ruling.ruled === 'execution' ? game.executionNews : '',
    votes: ballot && { yes: ballot.count ?? 0, needed: ballot.threshold },
  };
}
