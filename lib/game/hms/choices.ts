import type { Game, Player } from '../types.ts';
import { nameOf } from '../engine/shared.ts';
import {
  type Task,
  hms,
  targetCount,
  livingNeighbors,
  actsAs,
  freeMarks,
  knownMark,
  taskFor,
  werewolfCap,
} from '../rules/shared.ts';
import type { ChoiceSpec } from '../rules/choices.ts';
import { cursePick } from '../rules/curses.ts';
import { oracleSpec } from './oracle.ts';
import { prophetSpec } from './prophet.ts';
import { vayuSpec } from './vayu.ts';
import { wukongSpec } from './wukong.ts';
export function choiceSpec(g: Game, t: Task): ChoiceSpec | null {
  const s = hms(g);
  const me = g.players.find((p) => p.id === t.player);
  if (!me || me.departed) return null;
  const living = (q: Player) => q.publicAlive && !q.departed;
  const dead = (q: Player) => !q.publicAlive && !q.departed;
  const notMe = (q: Player) => q.id !== me.id;
  const base = {
    count: targetCount(t.role, g, me),
    text: false,
    guesses: null as ChoiceSpec['guesses'],
    members: [] as string[],
    optional: false,
  };
  const r = t.role;

  // A Lost Soul (retired) and an Amnesiac never learn which
  // ability they are using.
  const lost = me.role === 'lostsoul' || me.curse === 'amnesiac';
  const pick = (n: number) =>
    `Choose ${n === 1 ? 'a player' : n + ' different players'}`;
  switch (r) {
    case 'stargazer':
      // Their first night only: later nights the Stargazer just learns.
      if (!base.count) return null;
      return {
        ...base,
        label: lost
          ? pick(1)
          : 'Choose a player to watch for the rest of the game.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'prophet':
      return prophetSpec(g, me, base, lost);
    case 'vayu':
      return vayuSpec(g, me, base);
    case 'wukong':
      return wukongSpec(g, me, base, (role) =>
        choiceSpec(g, taskFor(role, me, [])),
      );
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
          base.count === 1
            ? 'Choose another player. If they are a Villager, they are Sinful while you are alive.'
            : 'Choose 2 different players. The Villagers among them are Sinful while you are alive.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'phobos':
      return {
        ...base,
        label:
          'Choose another player. Anyone else who visits them tonight is feared.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'illomen': {
      // Any living player; the Amnesiac is a setup-only curse.
      const curses = cursePick();
      return {
        ...base,
        optional: true,
        label:
          'Once per game: choose a player and a curse. If they are an uncursed Villager, they carry it for the rest of the game. Or pass to save it.',
        once: { ask: 'Visit {who} with the curse {pick}?' },
        eligible: (q) => living(q) && notMe(q),
        pick: {
          ...curses,
          options: curses.options.filter((o) => o.value !== 'amnesiac'),
        },
      };
    }
    case 'eclipse':
      return {
        ...base,
        label: lost
          ? pick(1)
          : 'Choose another player. If they would die tonight, they survive.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'quasar':
      return {
        ...base,
        optional: true,
        label: lost
          ? 'Confirm to use your ability, or pass.'
          : 'Once per game: confirm to learn who every player visited tonight, or pass to save it.',
        once: { ask: 'Learn who every player visited tonight?' },
        eligible: () => false,
      };
    case 'oracle':
      return oracleSpec(g, me, base);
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
        once: { ask: 'Visit {who}?' },
        eligible: (q) => living(q) && notMe(q),
      };
    // Any dead player can be picked; the ability works only on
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
                  ? 'whose ability you have from tomorrow'
                  : 'to bring back at dawn'
            }, or pass to save it.`,
        once: { ask: 'Visit {who}?' },
        eligible: dead,
      };
    case 'loki':
      return {
        ...base,
        label:
          'Choose a dead player. At dawn you become their role, win condition included.',
        eligible: dead,
      };
    case 'miasma':
      return {
        ...base,
        label: 'Choose a player to infect with the plague.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'grimreaper': {
      const free = freeMarks(g, me);
      return {
        ...base,
        label: 'Choose a player to mark for death.',
        eligible: (q) => living(q) && notMe(q) && !knownMark(g, me, q.id),
        ...(free.length && {
          min: 0,
          also: {
            label:
              'Mark revived players too, without a visit. You may leave this empty.',
            eligible: (q) => free.includes(q),
          },
        }),
      };
    }
    case 'solareclipse':
      return {
        ...base,
        label:
          'Choose a player. They are feared until they die during tomorrow’s Discovery.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'werewolf':
      if (!base.count) return null;
      // Up to 2 players, or 3 at 11 or more.
      return {
        ...base,
        min: 1,
        label: `The full moon rises: choose up to ${base.count} players to kill.`,
        eligible: (q) => living(q) && notMe(q),
      };
    // The Supernova's second kill is once per game.
    case 'supernova':
      return {
        ...base,
        min: 1,
        label: me.used
          ? 'Choose a player to kill.'
          : 'Choose a player to kill. Once per game you may also choose a second player.',
        ...(!me.used && { once: { ask: 'Visit {who}?', from: 2 } }),
        eligible: (q) => living(q) && notMe(q),
      };
    // No target; Confirm saves both living neighbors tonight.
    case 'nova':
      return {
        ...base,
        optional: true,
        label: lost
          ? 'Confirm to use your ability, or pass.'
          : 'Once per game: confirm to save both of your living neighbors tonight, or pass to save it.',
        once: { ask: 'Save both of your living neighbors tonight?' },
        eligible: () => false,
      };
    case 'dreameater':
      // From the second night; the same player never twice in a night.
      return {
        ...base,
        guesses: 'free',
        optional: true,
        label:
          'Visit any number of players and guess each one’s role. Everyone you guess correctly dies. After 3 wrong guesses in the game, you die.',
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
      // Once, on a later night, send one of the haunted
      // player's visits elsewhere. They aren't told. A player who visits
      // several players (the Werewolf) has a slot to pick.
      const slots =
        actsAs(g.players.find((q) => q.id === bound)!) === 'werewolf'
          ? werewolfCap(g)
          : 1;
      return {
        ...base,
        optional: true,
        label: `Once per game: choose where ${nameOf(g, bound)}’s visit goes tonight, or pass to save it.`,
        once: { ask: `Send ${nameOf(g, bound)}’s visit to {who}?` },
        eligible: (q) => living(q) && q.id !== bound,
        ...(slots > 1
          ? {
              pick: {
                label: 'Choose which of their visits',
                options: Array.from({ length: slots }, (_, i) => ({
                  value: String(i + 1),
                  label: ['First', 'Second', 'Third'][i] + ' visit',
                })),
              },
            }
          : {}),
      };
    }
  }
  return null;
}
