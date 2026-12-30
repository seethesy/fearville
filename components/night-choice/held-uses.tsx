'use client';
import { useState } from 'react';
import { BubblePicker } from '@/components/bubble-picker';
import { useRoleName } from '@/components/role-text';
import { role as roleDef } from '@/lib/game/types';
import { listed } from '@/lib/game/listed';
import type { SentChoice } from '@/lib/game/sent-choice';
import type { GameView } from '@/lib/game/view';
import {
  filledGuesses,
  guessesOf,
  guessesReady,
  NightGuesses,
  type Guess,
} from './guesses.tsx';
import { ChoiceTiles } from './tiles.tsx';

type Prompt = NonNullable<GameView['nightChoice']>;
type Use = NonNullable<Prompt['uses']>[number];
type Sent = NonNullable<SentChoice['use']>;

/** What an ability asks for, as a choice of its own that nothing was sent for. */
const asked = (prompt: Prompt, use: Use, sent?: Sent): Prompt => ({
  ...prompt,
  members: [],
  guessRoles: undefined,
  also: undefined,
  count: 0,
  guesses: null,
  ...use.asks,
  options: (use.asks?.options ?? []).map((o) => ({
    ...o,
    knownRole: undefined,
  })),
  min: use.asks?.min ?? null,
  choice: {
    id: '',
    target: sent?.target ?? '',
    target2: '',
    guesses: sent?.guesses,
    also: sent?.also,
  },
});

/** The ability Wukong uses tonight, in place of the visit or beside it, with
 * what it asks for. Every other choice has none. */
export function useHeld(prompt: Prompt) {
  const before = prompt.choice?.use;
  const find = (r: string) => prompt.uses?.find((u) => u.role === r);
  const [chosen, setChosen] = useState(before?.role ?? '');
  const [target, setTarget] = useState(before?.target ?? '');
  const [also, setAlso] = useState<string[]>(before?.also ?? []);
  const use = find(chosen);
  const own = use && asked(prompt, use, before);
  const [rows, setRows] = useState<Guess[]>(() => (own ? guessesOf(own) : []));
  const names = useRoleName();
  const nameOf = (r: string) => names(r, roleDef(r)?.name ?? r);
  const guesses = own?.guesses ? filledGuesses(own, rows) : [];
  const beside = also.filter((id) => id !== target);
  const command: Sent | undefined = use && {
    role: use.role,
    ...(target && { target }),
    ...(guesses.length && { guesses }),
    ...(beside.length && { also: beside }),
  };
  const missing = !own
    ? ''
    : own.guesses && !guessesReady(own, rows)
      ? own.guessRoles
        ? `Choose ${own.guessRoles.count} roles`
        : 'Complete your guess'
      : own.count > 0 && !target && (own.min !== 0 || !beside.length)
        ? `Choose a player for ${use!.name}`
        : '';
  const playerName = (id: string) =>
    prompt.options.find((p) => p.id === id)?.name ?? '';
  const on = listed(
    own?.guessRoles
      ? guesses.map((g) => nameOf(g.role))
      : [target, ...guesses.map((g) => g.player), ...beside]
          .map(playerName)
          .filter(Boolean),
  );
  return {
    own,
    use,
    target,
    beside,
    rows,
    /** What it still asks for, as the button says it. */
    missing,
    /** For the button: "Priest: Wren", or with a visit "visit and Priest". */
    words: (visited: string) => {
      if (!use) return '';
      const name = nameOf(use.role);
      if (visited) return `visit and ${name}`;
      return [name, on].filter(Boolean).join(': ');
    },
    /** What stands here is what was sent. */
    sent:
      !prompt.uses ||
      JSON.stringify(command ?? null) === JSON.stringify(before ?? null),
    /** The part of the command it makes. */
    fields: command ? { use: command } : {},
    choose: (r: string) => {
      const next = find(r);
      setChosen(r);
      setTarget('');
      setAlso([]);
      setRows(next ? guessesOf(asked(prompt, next)) : []);
    },
    setTarget: (id: string) => setTarget(id === target ? '' : id),
    toggle: (id: string) =>
      setAlso(
        beside.includes(id) ? beside.filter((x) => x !== id) : [...beside, id],
      ),
    setRows,
  };
}

/** The abilities Wukong could use tonight, and what the chosen one asks. */
export function HeldUses({
  game,
  prompt,
  held,
  visiting,
  busy,
  onChange,
}: {
  game: GameView;
  prompt: Prompt;
  held: ReturnType<typeof useHeld>;
  /** A player to visit is chosen as well. */
  visiting: boolean;
  busy: boolean;
  onChange: () => void;
}) {
  if (!prompt.uses?.length) return null;
  const { own, use, target, beside, rows } = held;
  const change = (step: () => void) => {
    if (busy) return;
    step();
    onChange();
  };
  const free = own?.options
    .filter((p) => own.also?.players.includes(p.id) && p.id !== target)
    .map((p) => ({ ...p, eligible: true }));
  return (
    <section className="night-extra night-held">
      <h3>
        {visiting
          ? 'Also use an ability, if the visit leaves you free to'
          : 'Or use an ability you hold'}
      </h3>
      <BubblePicker
        label="Ability to use tonight"
        hideLabel
        kind="plain"
        options={[
          { value: '', label: 'None' },
          ...prompt.uses.map((u) => ({ value: u.role, label: u.name })),
        ]}
        value={use?.role ?? ''}
        disabled={busy}
        onChange={(r) => change(() => held.choose(r))}
      />
      {use && (
        <p>
          {use.label}
          {visiting &&
            ' If the player you visit gives you an ability to keep, or nothing, this isn’t used and you still have it.'}
        </p>
      )}
      {own?.guesses && (
        <NightGuesses
          {...{ game, rows, busy }}
          prompt={own}
          onChange={(next) => change(() => held.setRows(next))}
        />
      )}
      {own && own.count > 0 && (
        <ChoiceTiles
          game={game}
          label={`Choose a player for ${use!.name}`}
          options={own.options}
          chosen={[target]}
          onChoose={(id) => change(() => held.setTarget(id))}
        />
      )}
      {!!free?.length && (
        <>
          <p>{own!.also!.label}</p>
          <ChoiceTiles
            game={game}
            label="Players to choose without a visit"
            options={free}
            chosen={beside}
            onChoose={(id) => change(() => held.toggle(id))}
          />
        </>
      )}
    </section>
  );
}
