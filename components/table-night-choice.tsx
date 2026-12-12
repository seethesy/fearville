'use client';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { GlossaryText } from '@/components/glossary-text';
import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { role, scriptRoles } from '@/lib/game/types';
import { BubblePicker } from '@/components/bubble-picker';
import type { GameView } from '@/lib/game/view';
import { Checkbox } from '@/components/ui/checkbox';
import { formatTimer } from '@/lib/game/timer-format';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

export function TableNightChoice({
  prompt,
  refresh,
  game,
  now,
}: {
  game: GameView;
  now: number;
  prompt: NonNullable<GameView['nightChoice']>;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const [open, setOpen] = useState(!prompt.choice);
  const [guesses, setGuesses] = useState<
    Record<string, { role: string; confidence: string }>
  >({});
  const seconds =
    prompt.deadline === null
      ? null
      : Math.max(0, Math.ceil((prompt.deadline - now) / 1000));
  const expired = seconds === 0;
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(
          localStorage.getItem(`fearville-notes:${game.code}:${game.me}`) ??
            '{}',
        );
        setGuesses(saved.players ?? {});
      } catch {
        setGuesses({});
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open, game.code, game.me]);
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
  // A list to pick one value from (Hexer: the curse, FEAR-43).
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
  // FEAR-68: player bubbles carry a name and this player's own note only
  // (never another player's role or team).
  const note = (p: (typeof prompt.options)[number]) => {
    const guess = guesses[p.id];
    const name = p.knownRole ?? role(guess?.role ?? '')?.name;
    if (!name) return undefined;
    return `${name} · ${
      p.knownRole
        ? 'Known Haunt'
        : guess?.confidence === 'confirmed'
          ? 'Confirmed'
          : guess?.confidence === 'suspected'
            ? 'Suspected'
            : 'Unmarked'
    }`;
  };
  const bubblePlayers = prompt.options.map((p) => ({
    id: p.id,
    name: p.name,
    note: note(p),
  }));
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
  // The Werewolf may pick fewer than `count` (FEAR-90).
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
      await refresh();
      setOpen(false);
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
  return (
    <section className="panel night-choice-panel">
      <h2>Your night choice</h2>
      <p>
        {prompt.choice?.pass ? (
          'You passed. You can change this until the timer ends.'
        ) : prompt.choice ? (
          'Choice sent. The Storyteller will confirm your action.'
        ) : (
          <GlossaryText text={what} />
        )}
      </p>
      <button className="primary" onClick={() => setOpen(true)}>
        {prompt.choice ? 'View or change choice' : 'Make your choice'}
      </button>
      <Dialog open={open && !expired} onOpenChange={setOpen}>
        <DialogContent className="action-dialog">
          <DialogHeader>
            <DialogTitle>Your night choice</DialogTitle>
            <DialogDescription>
              <GlossaryText text={what} /> Your choice is sent privately to the
              Storyteller, who confirms the action.
            </DialogDescription>
          </DialogHeader>
          {seconds !== null && (
            <p
              className={seconds <= 20 ? 'countdown timer-urgent' : 'countdown'}
              role="timer"
              aria-label="Night choice time remaining"
            >
              {formatTimer(seconds)} remaining
            </p>
          )}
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
                        guessRows.map((r, j) =>
                          j === i ? { ...r, role: v } : r,
                        ),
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
            // FEAR-68: neutral bubbles. A seat's second line is only what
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
                if (prompt.fearOptions && next[0] !== picked[0])
                  setFearTarget('');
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
          <div className="vote-choices">
            <button
              type="button"
              className="vote-choice vote-true"
              disabled={busy || !ready}
              onClick={() => void send(picked)}
            >
              <Check aria-hidden="true" />
              Confirm
            </button>
            {prompt.optional && (
              <button
                type="button"
                className="vote-choice"
                disabled={busy}
                onClick={() => void send([], true)}
              >
                Pass
              </button>
            )}
            <button
              type="button"
              className="vote-choice vote-false"
              disabled={busy}
              onClick={() => {
                setPicked(initial());
                setOpen(false);
              }}
            >
              <X aria-hidden="true" />
              Cancel
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
