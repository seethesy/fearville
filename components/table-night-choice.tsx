'use client';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { GlossaryText } from '@/components/glossary-text';
import { useState } from 'react';
import { Hourglass } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { BubblePicker } from '@/components/bubble-picker';
import type { ChoiceClock } from '@/components/night-choice/fuse';
import {
  filledGuesses as filled,
  guessesOf,
  guessesReady,
  NightGuesses,
  type Guess,
} from '@/components/night-choice/guesses';
import { ChoiceHead } from '@/components/night-choice/head';
import { ChoiceTiles } from '@/components/night-choice/tiles';
import {
  OnceQuestion,
  spendsOnce,
} from '@/components/night-choice/once-question';
import { useSetting } from '@/components/hub/setting-switch';
import { useRoleName } from '@/components/role-text';
import { role } from '@/lib/game/types';
import { listed } from '@/lib/game/listed';
import type { GameView } from '@/lib/game/view';
import type { SentChoice } from '@/lib/game/sent-choice';
import { Checkbox } from '@/components/ui/checkbox';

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
      <ChoiceHead clock={null} title="Time is up">
        <p className="choice-ended">
          <Hourglass aria-hidden="true" />
          <span>
            Your time ran out. The night waits for your choice: nobody makes it
            for you.
          </span>
        </p>
      </ChoiceHead>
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
  figures,
  roleId = null,
  onSent,
}: {
  game: GameView;
  prompt: NonNullable<GameView['nightChoice']>;
  /** The countdown, or null when the choice has no timer (the Sandbox). */
  clock: ChoiceClock | null;
  /** The time in figures stands in the frame, not only at the page's top. */
  figures: boolean;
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
  // A list to pick one value from (Voodoo Doctor: the curse).
  const pickList = prompt.pick ?? null;
  const [pick, setPick] = useState(prompt.choice?.pick ?? '');
  // Players named beside the visit; the one visited is named already.
  const beside = prompt.also;
  const besides = prompt.options.filter(
    (p) => beside?.players.includes(p.id) && !picked.includes(p.id),
  );
  const [named, setNamed] = useState<string[]>(prompt.choice?.also ?? []);
  const also = named.filter((id) => !picked.includes(id));
  const [guessRows, setGuessRows] = useState<Guess[]>(() => guessesOf(prompt));
  const filledGuesses = filled(prompt, guessRows);
  const roleName = useRoleName();
  // The Werewolf may pick fewer than `count`.
  const fewest = prompt.min ?? prompt.count;
  const ready =
    picked.length >= fewest &&
    picked.length <= prompt.count &&
    (!beside || picked.length + also.length > 0) &&
    (!prompt.fearOptions ||
      !fearChoices.length ||
      fearChoices.includes(fearTarget)) &&
    (!prompt.text || question.trim().length > 0) &&
    (!pickList || !!pick) &&
    (!prompt.guesses || guessesReady(prompt, guessRows));
  const what =
    prompt.label ||
    `Choose ${prompt.count === 2 ? 'two different players' : 'a player'}.`;
  const [pendingAction, setBusy] = useState(false);
  // Asking once more before an ability is spent for the whole game.
  const asks =
    useSetting('askOnce').on && spendsOnce(prompt.once, picked.length);
  const [asking, setAsking] = useState(false);
  const busy = pendingAction || !online;
  const [error, setError] = useState('');
  async function send(ids: string[], pass = false) {
    if (expired) return;
    setAsking(false);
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
          ...(beside ? { also } : {}),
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
                ...(beside ? { also } : {}),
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
    (!beside || also.join() === (prompt.choice.also ?? []).join()) &&
    (!prompt.guesses ||
      JSON.stringify(filledGuesses) === JSON.stringify(prompt.choice.guesses));
  if (expired) return null;
  const nameFor = (id: string) =>
    prompt.options.find((p) => p.id === id)?.name ?? '';
  // What the button says: the choice itself once it is made, and until then
  // what is still missing.
  const more = (beside && !also.length ? 1 : fewest) - picked.length;
  const missing =
    more > 0
      ? `Choose ${more === 1 ? (picked.length ? 'one more player' : 'a player') : `${more} players`}`
      : prompt.text && !question.trim()
        ? 'Write your question'
        : pickList && !pick
          ? pickList.label
          : prompt.guesses
            ? prompt.guesses === 'roles'
              ? `Choose ${prompt.guessRoles?.count} roles`
              : 'Complete your guess'
            : 'Choose a player to fear';
  const chosen = [...picked, ...also];
  const who =
    chosen.length > 2
      ? `${chosen.length} players`
      : chosen.map(nameFor).filter(Boolean).join(' and ');
  const chosenPick = pickList?.options.find((o) => o.value === pick)?.label;
  const confirm = pickList?.open
    ? 'Confirm'
    : ['Confirm', [who, chosenPick].filter(Boolean).join(', ')]
        .filter(Boolean)
        .join(' ');
  const passed = !!prompt.choice?.pass && !picked.length;
  // The Medium wakes a player at once, so their choice is sent only once. A
  // player who has not been told the role reads only what the button does.
  const finality = !prompt.final
    ? ''
    : roleId
      ? 'They are woken at once. You can’t change this.'
      : 'This is sent at once. You can’t change it.';
  return (
    <>
      <ChoiceHead clock={clock} figures={figures} roleId={roleId}>
        <p>
          <GlossaryText text={what} />
        </p>
        {prompt.conditional && (
          <p>This choice is used only if your ability activates tonight.</p>
        )}
      </ChoiceHead>
      {prompt.text && (
        <label className="field night-question">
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
        <NightGuesses
          {...{ game, prompt, busy }}
          rows={guessRows}
          onChange={(rows) => {
            setGuessRows(rows);
            setError('');
          }}
        />
      )}
      {prompt.count > 0 && (
        <ChoiceTiles
          game={game}
          label={
            prompt.count === 1
              ? 'Choose a player'
              : `Choose ${prompt.count} players`
          }
          options={prompt.options}
          chosen={picked}
          barred={prompt.barred}
          onChoose={(id) => {
            if (busy) return;
            const next = picked.includes(id)
              ? picked.filter((p) => p !== id)
              : prompt.count === 1
                ? [id]
                : picked.length < prompt.count
                  ? [...picked, id]
                  : [id];
            setPicked(next);
            if (prompt.fearOptions && next[0] !== picked[0]) setFearTarget('');
            setError('');
          }}
        />
      )}
      {beside && besides.length > 0 && (
        <section className="night-extra">
          <h3>{beside.label}</h3>
          <ChoiceTiles
            game={game}
            label="Players to mark without a visit"
            options={besides.map((p) => ({ ...p, eligible: true }))}
            chosen={also}
            onChoose={(id) => {
              if (busy) return;
              setNamed(
                also.includes(id)
                  ? also.filter((x) => x !== id)
                  : [...also, id],
              );
              setError('');
            }}
          />
        </section>
      )}
      {prompt.fearOptions && picked[0] && fearChoices.length > 0 && (
        <section className="night-extra">
          <h3>
            If this player dies, choose a living neighbor to fear next night
          </h3>
          <ChoiceTiles
            game={game}
            label="A neighbor to fear"
            options={prompt.options
              .filter((p) => fearChoices.includes(p.id))
              .map((p) => ({ ...p, eligible: true }))}
            chosen={[fearTarget]}
            onChoose={(id) => {
              if (!busy) setFearTarget(id);
            }}
          />
        </section>
      )}
      {pickList && (
        <div className={pickList.open && 'night-rows'}>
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
        </div>
      )}
      {prompt.flag && (
        <label className="panel check-field night-flag">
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
      <div className="night-choice-actions">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <output className={passed && !error ? 'night-passed' : 'sr-only'}>
          {pendingAction
            ? 'Sending…'
            : passed
              ? prompt.final
                ? 'You passed.'
                : 'You passed. You can change this until the timer ends.'
              : sent
                ? 'Sent.'
                : ready
                  ? 'Ready. Confirm your choice.'
                  : `${missing}.`}
        </output>
        {finality && <p className="night-final">{finality}</p>}
        {prompt.optional && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void send([], true)}
          >
            Not tonight
          </button>
        )}
        <button
          type="button"
          className={'primary' + (pendingAction ? ' action-pending' : '')}
          disabled={busy || !ready}
          // Sending the same choice again was already agreed to.
          onClick={() => (asks && !error ? setAsking(true) : void send(picked))}
        >
          <ActionLabel state={pendingAction ? 'sending' : 'idle'}>
            {!ready ? missing : error ? 'Send again' : confirm}
          </ActionLabel>
        </button>
      </div>
      {prompt.once && (
        <OnceQuestion
          open={asking}
          once={prompt.once}
          who={who}
          pick={
            chosenPick ??
            listed(
              filledGuesses.map((g) =>
                roleName(g.role, role(g.role)?.name ?? g.role),
              ),
            )
          }
          {...{ clock, online }}
          onClose={() => setAsking(false)}
          onConfirm={() => void send(picked)}
        />
      )}
    </>
  );
}
