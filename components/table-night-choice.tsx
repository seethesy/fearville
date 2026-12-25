'use client';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { GlossaryText } from '@/components/glossary-text';
import { useState } from 'react';
import { Check, Hourglass, Timer } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { role, scriptRoles } from '@/lib/game/types';
import { BubblePicker } from '@/components/bubble-picker';
import type { Sure } from '@/components/bubble-picker-model';
import { useNotebook } from '@/components/player-notes';
import type { GameView } from '@/lib/game/view';
import type { SentChoice } from '@/lib/game/sent-choice';
import { Checkbox } from '@/components/ui/checkbox';
import { formatTimer } from '@/lib/game/timer-format';
import { RoleIcon } from '@/components/role-icon';
import { useRoleName } from '@/components/role-text';

export type ChoiceClock = { seconds: number; share: number; urgent: boolean };

/** The role's icon beside the night choice's title, named for assistive
 * technology: the role the player's own view gives the choice. Neutral, so
 * the screen looks the same for every role from across the table. */
function ChoiceRoleIcon({ id }: { id: string }) {
  const name = useRoleName()(id, role(id)?.name ?? '');
  return (
    <span className="choice-role" data-role={id}>
      <RoleIcon role={id} />
      <span className="sr-only">{name}</span>
    </span>
  );
}

/** The night choice's title and countdown: the time left in words and a bar
 * that shortens with it, red at 20 seconds or less. `roleId` puts the role's
 * icon beside the title; a masked choice (an Amnesiac's) passes none. */
export function ChoiceHead({
  clock,
  roleId = null,
}: {
  clock: ChoiceClock | null;
  roleId?: string | null;
}) {
  const caption = clock?.seconds ? 'left to choose' : 'Time is up';
  return (
    <>
      <div className="choice-head">
        {roleId && <ChoiceRoleIcon id={roleId} />}
        <h2>Your night choice</h2>
        {clock && (
          <div
            role="timer"
            className={'choice-timer' + (clock.urgent ? ' timer-urgent' : '')}
            data-ended={clock.seconds ? undefined : true}
            aria-label={`${formatTimer(clock.seconds)} ${caption}`}
          >
            <strong>
              <Timer aria-hidden="true" />
              {formatTimer(clock.seconds)}
            </strong>
            <small>{caption}</small>
          </div>
        )}
      </div>
      {clock && (
        <div
          className="choice-meter"
          data-urgent={clock.urgent || undefined}
          aria-hidden="true"
        >
          <i style={{ width: `${Math.round(clock.share * 1000) / 10}%` }} />
        </div>
      )}
    </>
  );
}

/**
 * A table that runs itself never chooses for a seat. Once a seat's extra
 * time has run out with nothing sent, only that seat sees this: it asks for
 * the choice to open again.
 */
export function ReopenNightChoice({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  async function reopen() {
    setSending(true);
    setError('');
    try {
      const r = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reopenChoice',
          ...(game.sandboxHost ? { pov: game.me } : {}),
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(d.error || 'Unable to send. Try again.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to send. Try again.');
    } finally {
      setSending(false);
    }
  }
  return (
    <>
      <ChoiceHead clock={{ seconds: 0, share: 0, urgent: false }} />
      <p className="choice-ended">
        <Hourglass aria-hidden="true" />
        <span>
          Your time ran out. The night waits for your choice: nobody makes it
          for you.
        </span>
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="night-choice-actions">
        <button
          type="button"
          className={'primary' + (sending ? ' action-pending' : '')}
          disabled={sending || !online}
          onClick={reopen}
        >
          <ActionLabel state={sending ? 'sending' : 'idle'}>
            Open my choice again
          </ActionLabel>
        </button>
      </div>
    </>
  );
}

/** A player's night choice, inside the Tonight card on their Game tab. */
export function TableNightChoice({
  prompt,
  refresh,
  game,
  clock,
  roleId = null,
  onSent,
}: {
  game: GameView;
  prompt: NonNullable<GameView['nightChoice']>;
  /** The countdown, or null when the choice has no timer (the Sandbox). */
  clock: ChoiceClock | null;
  /** The role the choice belongs to, as the player's own view names it. */
  roleId?: string | null;
  refresh: () => Promise<void>;
  /** Called once the server has taken the choice, with what was sent. */
  onSent?: (
    prompt: NonNullable<GameView['nightChoice']>,
    choice: SentChoice,
  ) => void;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  // The viewer's own guesses, live from the Notes tab.
  const guesses = useNotebook(game)?.players ?? {};
  const expired = clock?.seconds === 0;
  const initial = () =>
    [prompt.choice?.target, prompt.choice?.target2, prompt.choice?.target3]
      .filter((s): s is string => !!s)
      .slice(0, prompt.count);
  const [picked, setPicked] = useState<string[]>(initial);
  const [fearTarget, setFearTarget] = useState(prompt.choice?.fearTarget ?? '');
  const fearChoices =
    prompt.fearOptions?.find((entry) => entry.target === picked[0])
      ?.neighbors ?? [];
  const [question, setQuestion] = useState(prompt.choice?.text ?? '');
  const [flag, setFlag] = useState(!!prompt.choice?.flag);
  // A list to pick one value from (Hexer: the curse).
  const pickList = prompt.pick ?? null;
  const [pick, setPick] = useState(prompt.choice?.pick ?? '');
  const [guessRows, setGuessRows] = useState<
    { player: string; role: string }[]
  >(() =>
    prompt.guesses === 'members'
      ? prompt.members.map((m) => ({
          player: m.id,
          role:
            prompt.choice?.guesses?.find((g) => g.player === m.id)?.role ?? '',
        }))
      : (prompt.choice?.guesses ?? [{ player: '', role: '' }]),
  );
  const roleOptions = scriptRoles(game.script).map((r) => ({
    value: r.id,
    label: r.name,
  }));
  // Player tiles carry a name and this player's own note only (never
  // another player's role or team): their guess, or a Haunt the Horror knows.
  const bubblePlayers = prompt.options.map((p) => {
    const guess = guesses[p.id];
    const note = p.knownRole ?? role(guess?.role ?? '')?.name;
    const sure: Sure | undefined = p.knownRole
      ? 'known'
      : guess?.confidence === 'confirmed' || guess?.confidence === 'suspected'
        ? guess.confidence
        : undefined;
    return { id: p.id, name: p.name, note, sure };
  });
  const playerOptions = prompt.options.map((p) => ({
    value: p.id,
    label: p.name,
    ...(p.eligible
      ? {}
      : {
          disabled: true,
          reason:
            p.id === game.me ? 'You can’t choose yourself.' : 'Not eligible.',
        }),
  }));
  const guessPlayerOptions = prompt.options
    .filter((p) => p.eligible)
    .map((p) => ({ value: p.id, label: p.name }));
  const filledGuesses = guessRows.filter((g) => g.player && g.role);
  // The Werewolf may pick fewer than `count`.
  const fewest = prompt.min ?? prompt.count;
  const ready =
    picked.length >= fewest &&
    picked.length <= prompt.count &&
    (!prompt.fearOptions ||
      !fearChoices.length ||
      fearChoices.includes(fearTarget)) &&
    (!prompt.text || question.trim().length > 0) &&
    (!pickList || !!pick) &&
    (!prompt.guesses ||
      (prompt.guesses === 'members'
        ? filledGuesses.length === prompt.members.length
        : filledGuesses.length > 0 &&
          new Set(filledGuesses.map((g) => g.player)).size ===
            filledGuesses.length));
  const what =
    prompt.label ||
    `Choose ${prompt.count === 2 ? 'two different players' : 'a player'}.`;
  const [pendingAction, setBusy] = useState(false);
  const busy = pendingAction || !online;
  const [error, setError] = useState('');
  async function send(ids: string[], pass = false) {
    if (expired) return;
    setBusy(true);
    setError('');
    const choice: SentChoice = pass
      ? { pass: true }
      : {
          target: ids[0],
          target2: ids[1],
          target3: ids[2],
          ...(prompt.text ? { text: question.trim() } : {}),
          ...(prompt.flag ? { flag } : {}),
          ...(pickList ? { pick } : {}),
          ...(prompt.guesses ? { guesses: filledGuesses } : {}),
        };
    try {
      const r = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'nightChoice',
          ...(game.sandboxHost ? { pov: game.me } : {}),
          task: prompt.task,
          round: prompt.round,
          ...(pass
            ? { pass: true }
            : {
                target: ids[0],
                target2: ids[1],
                target3: ids[2],
                ...(prompt.fearOptions ? { fearTarget } : {}),
                ...(prompt.text ? { text: question.trim() } : {}),
                ...(prompt.flag ? { flag } : {}),
                ...(pickList ? { pick } : {}),
                ...(prompt.guesses ? { guesses: filledGuesses } : {}),
              }),
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(d.error || 'Unable to send. Try again.');
      onSent?.(prompt, choice);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to send. Try again.');
    } finally {
      setBusy(false);
    }
  }
  const sent =
    !!prompt.choice &&
    !prompt.choice.pass &&
    picked[0] === (prompt.choice.target || undefined) &&
    (picked[1] ?? '') === prompt.choice.target2 &&
    (picked[2] ?? '') === (prompt.choice.target3 ?? '') &&
    (!prompt.fearOptions || fearTarget === (prompt.choice.fearTarget ?? '')) &&
    (!prompt.text || question.trim() === prompt.choice.text) &&
    (!prompt.flag || flag === !!prompt.choice.flag) &&
    (!pickList || pick === (prompt.choice.pick ?? '')) &&
    (!prompt.guesses ||
      JSON.stringify(filledGuesses) === JSON.stringify(prompt.choice.guesses));
  if (expired) return null;
  const single =
    prompt.count === 1 && picked[0]
      ? prompt.options.find((p) => p.id === picked[0])?.name
      : undefined;
  return (
    <>
      <ChoiceHead clock={clock} roleId={roleId} />
      <p className="muted">
        <GlossaryText text={what} />
      </p>
      {prompt.conditional && (
        <p>This choice is used only if your ability activates tonight.</p>
      )}
      {prompt.text && (
        <label className="field">
          Your question
          <textarea
            rows={3}
            maxLength={500}
            value={question}
            disabled={busy}
            onChange={(e) => {
              setQuestion(e.target.value);
              setError('');
            }}
          />
        </label>
      )}
      {prompt.guesses && (
        <div className="night-guesses">
          {guessRows.map((row, i) => (
            <div className="night-guess-row" key={i}>
              {prompt.guesses === 'members' ? (
                <strong>
                  {prompt.members.find((m) => m.id === row.player)?.name}
                </strong>
              ) : (
                <BubblePicker
                  label={`Guess ${i + 1}: player`}
                  options={guessPlayerOptions}
                  value={row.player}
                  players={bubblePlayers}
                  tiles
                  disabled={busy}
                  onChange={(v) =>
                    setGuessRows(
                      guessRows.map((r, j) =>
                        j === i ? { ...r, player: v } : r,
                      ),
                    )
                  }
                />
              )}
              <BubblePicker
                label={`Guess ${i + 1}: character`}
                options={roleOptions}
                value={row.role}
                kind="role"
                script={game.script}
                disabled={busy}
                onChange={(v) =>
                  setGuessRows(
                    guessRows.map((r, j) => (j === i ? { ...r, role: v } : r)),
                  )
                }
              />
              {prompt.guesses === 'free' && guessRows.length > 1 && (
                <button
                  type="button"
                  className="text-action"
                  disabled={busy}
                  onClick={() =>
                    setGuessRows(guessRows.filter((_, j) => j !== i))
                  }
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {prompt.guesses === 'free' &&
            guessRows.length < (prompt.guessLimit ?? 15) && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() =>
                  setGuessRows([...guessRows, { player: '', role: '' }])
                }
              >
                Add a guess
              </button>
            )}
        </div>
      )}
      {prompt.count > 0 && (
        // Neutral bubbles. A seat's second line is only what
        // this player already knows (a Haunt the Horror sees, or their
        // own note); no bubble ever takes a team colour.
        <BubblePicker
          label={
            prompt.count === 1
              ? 'Choose a player'
              : `Choose ${prompt.count} players`
          }
          options={playerOptions}
          value={picked[0] ?? ''}
          values={prompt.count > 1 ? picked : undefined}
          players={bubblePlayers}
          tiles
          kind="player"
          disabled={busy}
          onChange={(id) => {
            const next =
              prompt.count === 1
                ? [id]
                : picked.includes(id)
                  ? picked.filter((p) => p !== id)
                  : picked.length < prompt.count
                    ? [...picked, id]
                    : [id];
            setPicked(next);
            if (prompt.fearOptions && next[0] !== picked[0]) setFearTarget('');
            setError('');
          }}
        />
      )}
      {prompt.fearOptions && picked[0] && fearChoices.length > 0 && (
        <BubblePicker
          label="If this player dies, choose a living neighbor to fear next night"
          options={prompt.options
            .filter((p) => fearChoices.includes(p.id))
            .map((p) => ({ value: p.id, label: p.name }))}
          value={fearTarget}
          players={bubblePlayers}
          tiles
          kind="player"
          disabled={busy}
          onChange={setFearTarget}
        />
      )}
      {pickList && (
        <BubblePicker
          label={pickList.label}
          options={pickList.options}
          value={pick}
          kind="plain"
          disabled={busy}
          onChange={(v) => {
            setPick(v);
            setError('');
          }}
        />
      )}
      {prompt.flag && (
        <label className="check-field">
          <Checkbox
            checked={flag}
            disabled={busy}
            onCheckedChange={(v) => {
              setFlag(v === true);
              setError('');
            }}
          />
          {prompt.flag}
        </label>
      )}
      <output>
        {busy
          ? 'Sending…'
          : prompt.choice?.pass && !picked.length
            ? 'You passed. You can change this until the timer ends.'
            : sent
              ? 'Sent. Waiting for Storyteller confirmation.'
              : ready
                ? 'Ready. Confirm your choice below.'
                : picked.length < fewest
                  ? `Select ${fewest - picked.length} more player${fewest - picked.length === 1 ? '' : 's'}.`
                  : prompt.text && !question.trim()
                    ? 'Write your question.'
                    : pickList && !pick
                      ? `${pickList.label}.`
                      : 'Complete your guesses.'}
      </output>
      {error && (
        <>
          <p className="error" role="alert">
            {error}
          </p>
          <button
            className="secondary"
            disabled={busy || !ready}
            onClick={() => void send(picked)}
          >
            Retry sending
          </button>
        </>
      )}
      <div className="night-choice-actions">
        <button
          type="button"
          className="primary"
          disabled={busy || !ready}
          onClick={() => void send(picked)}
        >
          <Check aria-hidden="true" />
          {single ? `Confirm ${single}` : 'Confirm'}
        </button>
        {prompt.optional && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void send([], true)}
          >
            Pass
          </button>
        )}
      </div>
    </>
  );
}
