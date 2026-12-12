// Divine Celestials rules. Uses the shared queued night engine.
//
// Order of operations for any death (see resolveDeath):
//   1. Targeting: the Nightmare's redirect is applied when the ability
//      resolves, so a queued death already names the final target.
//   2. Prevention: Extra Life, then the Celestial (day only).
//   3. Death, then triggers: Priest self-revival, Celestial execution,
//      Nightmare execution, the Vengeful curse.
// Retired roles (Fateweaver, Constellation, Zealot, Moonshiner) keep their
// death handling only for tables saved mid-game.
import {
  uuid,
  HMS_ROLES,
  type Game,
  type Player,
  type Command,
  type NightChoice,
} from '../types.ts';
import { isHof, hofChoiceSpec, cursePick } from '../hof.ts';
import { requireThat, nameOf } from '../engine.ts';
import {
  type Task,
  hms,
  targetCount,
  ST,
  isHms,
  clean,
  livingNeighbors,
} from './shared.ts';
import { hmsTasks } from './tasks.ts';
// What a player may submit during the night-choice window.
export type ChoiceSpec = {
  count: number;
  text: boolean;
  guesses: 'free' | 'members' | null;
  members: string[];
  optional: boolean;
  min?: number; // fewer picks than `count` are allowed (Werewolf, FEAR-90)
  label: string;
  flag?: string; // label of an optional yes/no the player may tick
  // A list the player picks one value from (Hexer: the curse, FEAR-43).
  pick?: { label: string; options: { value: string; label: string }[] };
  eligible: (q: Player) => boolean;
};
export function choiceSpec(g: Game, t: Task): ChoiceSpec | null {
  const s = hms(g);
  const me = g.players.find((p) => p.id === t.player);
  if (!me || me.departed) return null;
  const living = (q: Player) => q.publicAlive && !q.departed;
  const dead = (q: Player) => !q.publicAlive && !q.departed;
  const notMe = (q: Player) => q.id !== me.id;
  const base = {
    count: targetCount(t.role, g),
    text: false,
    guesses: null as ChoiceSpec['guesses'],
    members: [] as string[],
    optional: false,
  };
  const r = t.role;
  if (isHof(g)) return hofChoiceSpec(g, t, me, base);
  // A Lost Soul (retired) and an Amnesiac (FEAR-88) never learn which
  // ability they are using.
  const lost = me.role === 'lostsoul' || me.curse === 'amnesiac';
  const pick = (n: number) =>
    `Choose ${n === 1 ? 'a player' : n + ' different players'}`;
  switch (r) {
    case 'stargazer':
      // Night 1 only: later nights the Stargazer just learns (FEAR-89).
      if (!base.count) return null;
      return {
        ...base,
        label: lost
          ? pick(1)
          : 'Choose a player to watch for the rest of the game.',
        eligible: (q) => living(q) && notMe(q),
      };
    // FEAR-97: invoking is optional; Confirm invokes, Pass stays silent.
    case 'prophet':
      return {
        ...base,
        optional: true,
        label: lost
          ? 'Confirm to use your ability, or pass.'
          : 'Invoke your prophecy? Confirm to learn which Haunts and Horror are in play: you and one of your neighbors will then face death on Night 2. Pass to stay silent.',
        eligible: () => false,
      };
    // FEAR-93
    case 'sunspot': {
      const near = livingNeighbors(g, me);
      return {
        ...base,
        label:
          'Choose one of your living neighbors to fear tonight and tomorrow.',
        eligible: (q) => near.some((n) => n.id === q.id),
      };
    }
    case 'blackhole':
      return {
        ...base,
        label:
          'Choose a player. Every Good player who visits them tonight is feared.',
        eligible: living,
      };
    case 'illomen':
      return {
        ...base,
        optional: true,
        label:
          'Once per game: choose a Villager and a curse they carry for the rest of the game, or pass to save it.',
        eligible: (q) => living(q) && notMe(q),
        pick: cursePick(),
      };
    case 'eclipse': // FEAR-92
      return {
        ...base,
        label: lost
          ? pick(1)
          : 'Choose another player. If they would die tonight, they survive.',
        eligible: (q) => living(q) && notMe(q),
      };
    // FEAR-91
    case 'quasar':
      return {
        ...base,
        optional: true,
        label: lost
          ? pick(1) + ', or pass.'
          : 'Twice per game: choose a player to learn whether they are a Villager, or pass to save it.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'oracle':
      return {
        ...base,
        label: lost
          ? pick(1)
          : 'Choose a dead player to learn their alignment.',
        eligible: dead,
      };
    case 'halo':
      return {
        ...base,
        label: lost
          ? pick(1)
          : 'Choose a player to learn how many of their living neighbors are Evil.',
        eligible: living,
      };
    case 'comet':
      return {
        ...base,
        optional: true,
        label: lost
          ? pick(1) + ', or pass.'
          : 'Once per game: choose a player. At dawn everyone learns whether they are Evil. Or pass to save it.',
        eligible: (q) => living(q) && notMe(q),
      };
    // FEAR-98: any dead player can be picked; the ability works only on
    // the right kind (a Villager, or a Haunt for the Necromancer).
    case 'medium':
    case 'gravedigger':
    case 'priest':
    case 'necromancer':
      if (!s.nightStartDead.length) return null;
      return {
        ...base,
        optional: true,
        label: lost
          ? pick(1) + ', or pass.'
          : `Once per game: choose a dead ${r === 'necromancer' ? 'Haunt' : 'Villager'} ${
              r === 'medium'
                ? 'to reach tonight'
                : r === 'gravedigger'
                  ? 'whose ability you adopt at dawn'
                  : 'to bring back at dawn'
            }, or pass to save it.`,
        eligible: dead,
      };
    case 'miasma':
      return {
        ...base,
        label: 'Choose a player to infect with the plague.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'grimreaper':
      return {
        ...base,
        label: 'Choose a player to mark for death.',
        eligible: (q) => living(q) && notMe(q) && !q.marked,
      };
    case 'werewolf':
      if (!base.count) return null;
      // FEAR-90: up to 3 players.
      return {
        ...base,
        min: 1,
        label: 'The full moon rises: choose up to 3 players to kill.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'dreameater':
      return {
        ...base,
        guesses: 'free',
        optional: true,
        label:
          'Guess any number of players’ characters. Three wrong guesses in total kill you.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'nightmare': {
      const bound = s.nightmare?.bound;
      if (!bound)
        return {
          ...base,
          label:
            'Choose a player to visit. If they pick players at night, you haunt them.',
          eligible: (q) => living(q) && notMe(q),
        };
      // FEAR-90: once, on a later night, send the haunted player's visit
      // elsewhere. They aren't told.
      return {
        ...base,
        optional: true,
        label: `Once per game: choose where ${nameOf(g, bound)}’s visit goes tonight, or pass to save it.`,
        eligible: (q) => living(q) && q.id !== bound,
      };
    }
  }
  return null;
}
// Tasks each player may answer during the night-choice window.
export function choiceTasks(g: Game) {
  const list = hmsTasks(g).filter((t) => t.player && t.player !== ST);
  return list.filter((t) => {
    const p = g.players.find((q) => q.id === t.player)!;
    return p.alive || t.role === 'nightmare';
  });
}
export function nightChoiceDeadlineFor(g: Game, t: Pick<Task, 'key'>) {
  if (g.sandbox) return Number.MAX_SAFE_INTEGER;
  const deadline =
    g.nightChoiceDeadlines?.[t.key] ?? g.nightChoiceDeadline ?? 0;
  return g.rite?.config.enabled &&
    g.rite.status === 'open' &&
    g.phase === 'night'
    ? Math.min(deadline, g.rite.lockUntil ?? deadline)
    : deadline;
}
export function afterNightChoice(g: Game, _t: Task, now: number) {
  if (nightChoicesReady(g, now)) g.nightChoiceDeadline = now;
}
export function nightChoicesReady(g: Game, now: number) {
  if (g.sandbox) return true;
  if (!isHms(g))
    return g.nightChoiceDeadline === undefined || now >= g.nightChoiceDeadline;
  return (g.nightChoiceTasks ?? []).every((t) => {
    if (!choiceSpec(g, t)) return true;
    return !!g.nightChoices?.[t.key] || now >= nightChoiceDeadlineFor(g, t);
  });
}
export function nightChoiceWindowDeadline(g: Game) {
  const pending = (g.nightChoiceTasks ?? [])
    .filter((t) => choiceSpec(g, t) && !g.nightChoices?.[t.key])
    .map((t) => nightChoiceDeadlineFor(g, t));
  return pending.length ? Math.max(...pending) : (g.nightChoiceDeadline ?? 0);
}
export function validateChoice(g: Game, t: Task, c: Command): NightChoice {
  const spec = choiceSpec(g, t);
  requireThat(spec, 'This night choice is no longer available.');
  const choice: NightChoice = { id: uuid(), target: '', target2: '' };
  if (c.pass === true) {
    requireThat(spec.optional, 'This choice cannot be skipped.');
    return { ...choice, pass: true };
  }
  const ids = [c.target, c.target2, c.target3]
    .slice(0, spec.count)
    .map((v) => clean(v))
    .filter((v, i) => v || !spec.min || i < spec.min);
  if (spec.count) {
    requireThat(
      new Set(ids).size === ids.length &&
        ids.length >= (spec.min ?? spec.count) &&
        ids.every((id) =>
          g.players.some((p) => p.id === id && spec.eligible(p)),
        ),
      spec.count === 1
        ? 'Choose an eligible player.'
        : `Choose ${spec.count} different eligible players.`,
    );
    [choice.target, choice.target2, choice.target3 = ''] = [
      ids[0],
      ids[1] ?? '',
      ids[2] ?? '',
    ];
  }
  if (spec.flag) choice.flag = c.flag === true;
  if (spec.pick) {
    const value = clean(c.pick);
    requireThat(
      spec.pick.options.some((o) => o.value === value),
      `${spec.pick.label}.`,
    );
    choice.pick = value;
  }
  if (spec.text) {
    const text = clean(c.text, 500);
    requireThat(text, 'Write your question.');
    choice.text = text;
  }
  if (spec.guesses) {
    const raw = Array.isArray(c.guesses) ? c.guesses.slice(0, 15) : [];
    const guesses = raw.map((x: { player?: unknown; role?: unknown }) => ({
      player: clean(x?.player),
      role: clean(x?.role),
    }));
    requireThat(
      guesses.every(
        (x) =>
          HMS_ROLES.some((r) => r.id === x.role) &&
          (spec.guesses === 'members'
            ? spec.members.includes(x.player)
            : g.players.some((p) => p.id === x.player && spec.eligible(p))),
      ) && new Set(guesses.map((x) => x.player)).size === guesses.length,
      'Guess one character per player.',
    );
    if (spec.guesses === 'members')
      requireThat(
        guesses.length === spec.members.length,
        'Guess a character for every member.',
      );
    else requireThat(guesses.length > 0, 'Make at least one guess, or pass.');
    choice.guesses = guesses;
  }
  return choice;
}
