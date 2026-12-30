// Settles an information task's answer the way a Storyteller does on their
// page: a player whose ability fails must be told something, so tests that
// are about another rule send the true answer in so many words.
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  type Command,
  type Field,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import { tasks } from '../lib/game/engine.ts';
import { hms } from '../lib/game/hms.ts';
import {
  answerText,
  seatsKey,
  type NightAnswer,
} from '../lib/game/night-answers.ts';
import { view, type GameView } from '../lib/game/view.ts';

type HostView = {
  nightConfirmation: GameView['nightConfirmation'];
  players: { id: string; seat: number }[];
  controls: { action: string; fields: Field[] }[];
};

/** The true answer for these seats, or to what the form's own field picks. */
export const truthFor = (
  a: NightAnswer,
  seats: number[],
  c: Record<string, unknown>,
) => a.truths[a.by ? String(c[a.by.field]) : seatsKey(seats)] ?? a.truths[''];

/** `c` with the true answer filled in where the Storyteller must settle one. */
export function settledIn<T extends Record<string, unknown>>(
  state: HostView,
  c: T,
): T {
  const a = state.nightConfirmation?.answer;
  if (!a || c.pass === true) return c;
  if (a.when && c[a.when.field] !== a.when.value) return c;
  const seats = ['target', 'target2']
    .map((k) => state.players.find((p) => p.id === c[k])?.seat)
    .filter((s) => s !== undefined);
  if (a.by && !a.by.values.includes(String(c[a.by.field]))) return c;
  const truth = truthFor(a, seats, c);
  // Where the rules leave an Oracle's answer to the Storyteller, any will do.
  if (a.by && !truth && !c.info) return { ...c, info: 'No' };
  if (!a.fails && !seats.some((s) => a.fearedAt.includes(s))) return c;
  if (a.kind !== 'fields') {
    return c.info || !truth ? c : { ...c, info: answerText(a, truth) };
  }
  // The picks are the answer: the first choices that are still free.
  const out: Record<string, unknown> = { ...c };
  const fields = state.controls.find((x) => x.action === 'night')!.fields;
  for (const key of a.fields)
    out[key] ||= fields
      .find((f) => f.key === key)
      ?.options?.find(
        (o) => o.value && !a.fields.some((k) => out[k] === o.value),
      )?.value;
  return out as T;
}

export const settled = <T extends Record<string, unknown>>(
  g: Game,
  c: T,
  now: number,
) => settledIn(view(g, { id: 'host', host: true }, 1, now), c) as T & Command;

const HORRORS = [
  'doctor',
  'judge',
  'watchman',
  'basilisk',
  'monster',
  'tracker',
  'carpenter',
  'executioner',
];
const CELESTIALS = [
  'halo',
  'insomniac',
  'comet',
  'blackhole',
  'grimreaper',
  'quasar',
  'oracle',
  'aurora',
];

/** Seat 1 holds `role`; its task is the only one left tonight. */
export function night(
  script: RoleScript,
  role: string,
  n: number,
  state: 'healthy' | 'feared' | 'drunk' = 'healthy',
) {
  const g = newGame('ANSWER', 'Host');
  g.script = script;
  const others = script === 'horrorsPlus' ? HORRORS : CELESTIALS;
  g.players = [role, ...others.filter((r) => r !== role)].map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  g.sandbox = true;
  g.phase = 'night';
  g.night = n;
  g.bluffs = ['hoflibrarian', 'mortician', 'exorcist'];
  const s = hms(g);
  s.startPlayers = g.players.length;
  const dead = g.players.at(-1)!;
  dead.alive = dead.publicAlive = false;
  s.nightStartDead = [dead.id];
  const me = g.players[0];
  me.charge = g.players[1].id;
  // Somebody went somewhere tonight, so names have something to say.
  const [, a, b] = g.players;
  s.visits = [
    { from: a.id, to: b.id, role: 'doctor' },
    { from: b.id, to: a.id, role: 'judge' },
    { from: a.id, to: me.id, role: 'doctor' },
  ] as typeof s.visits;
  s.history = [
    { night: 1, from: a.id, to: dead.id, role: 'doctor' },
  ] as typeof s.history;
  s.oracle = {
    [me.id]: {
      asked: [],
      tonight: {
        night: n,
        questions: ['blackhole', 'prophet', 'halo'].map((r) => ({
          id: 'inGame',
          role: r,
        })),
      },
    },
  };
  s.stargazer[me.id] = a.id;
  if (state === 'feared')
    me[script === 'horrorsPlus' ? 'feared' : 'poisoned'] = true;
  if (state === 'drunk') me.curse = 'drunk';
  g.nightChoiceTasks = [];
  const mine = tasks(g).find((t) => t.player === me.id && t.role === role);
  assert.ok(mine, `${role} acts on night ${n}`);
  g.done = tasks(g)
    .filter((t) => t.key !== mine.key)
    .map((t) => t.key);
  return { g, me, task: mine };
}
