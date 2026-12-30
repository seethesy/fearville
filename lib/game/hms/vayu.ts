// Vayu learns who is visiting them tonight and may send each visitor to
// somebody else. Everyone else chooses first: their round opens once every
// other choice is final, and closes before any visit takes effect.
import type { AnswerParts } from '../rules/night-answer.ts';
import type { ResolveAbilityContext } from '../engine/script.ts';
import { nameOf, requireThat } from '../engine/shared.ts';
import { listed } from '../listed.ts';
import { playersPart, words } from '../message-card.ts';
import { requireSettled } from '../rules/answers.ts';
import type { ChoiceSpec } from '../rules/choices.ts';
import { chosenTargets } from '../rules/night-fields.ts';
import {
  clean,
  hms,
  ok,
  seats,
  TARGETING,
  type Task,
} from '../rules/shared.ts';
import { roleNow } from '../rules/identity.ts';
import { winTraveler } from '../rules/traveler-wins.ts';
import type {
  Command,
  Game,
  NightChoice,
  Player,
  VayuRound,
} from '../types.ts';
import { isLesson } from './wukong.ts';

/** The least time Vayu has to decide, in seconds. */
export const VAYU_SECONDS = 45;
/** From this many players at the start they have to live a day longer. */
const LARGE_TABLE = 11;
/** What a list with nobody on it is sent as. */
const NOBODY = 'nobody';

const isVayu = (p: Player | undefined): p is Player =>
  p?.role === 'vayu' && p.alive && !p.departed;
const taskOf = (p: Player) => 'vayu:' + p.id;
/** The Storyteller's own step: what the list of an impaired Vayu shows. */
export const listTask = (p: Player) => 'vayulist:' + p.id;
/** Tonight's round of this Vayu, once it has begun. */
export function roundOf(g: Game, p: Player): VayuRound | undefined {
  const round = g.hms?.vayu?.[p.id];
  return round?.night === g.night ? round : undefined;
}

// ---------------------------------------------------------------- the visits

/** Whether this ability reaches the players it picks by visiting them. */
const visits = (r: string) =>
  r !== 'nightmare' && (TARGETING.includes(r) || r === 'dreameater');
/** Whom the ability that Wukong uses visits: with a visit of their own as well
 * only if that one leaves it to be used. */
function usedOn(g: Game, { target, use }: NightChoice) {
  const visited = g.players.find((q) => q.id === target);
  if (!use || !visits(use.role) || (visited && !isLesson(roleNow(g, visited))))
    return [];
  return [use.target ?? '', ...(use.guesses ?? []).map((x) => x.player)];
}
/** Tonight's visits as their players chose them, before Vayu moves any. */
export function plannedVisits(g: Game): { from: string; to: string }[] {
  return (g.nightChoiceTasks ?? []).flatMap((t) => {
    const choice = g.nightChoices?.[t.key];
    const from = g.players.find((p) => p.id === t.player);
    if (!from || from.departed || !choice || choice.pass || !visits(t.role))
      return [];
    return [
      ...chosenTargets(g, t),
      ...(choice.guesses ?? []).map((x) => x.player),
      ...usedOn(g, choice),
    ]
      .filter(Boolean)
      .map((to) => ({ from: from.id, to }));
  });
}
/** Who is on the way to this player, in seat order. */
function visitorsOf(g: Game, p: Player) {
  const planned = plannedVisits(g);
  return seats(g)
    .filter(
      (q) =>
        q.id !== p.id && planned.some((v) => v.from === q.id && v.to === p.id),
    )
    .map((q) => q.id);
}
/** Where this visitor may be sent: to another living player whom they do not
 * visit already. An impaired Vayu moves nobody, so nothing they cannot pick
 * may tell them more than their list. */
export function sendable(g: Game, p: Player, visitor: string) {
  const already = roundOf(g, p)?.fails
    ? []
    : plannedVisits(g)
        .filter((v) => v.from === visitor)
        .map((v) => v.to);
  return seats(g).filter(
    (q) =>
      q.publicAlive &&
      q.id !== p.id &&
      q.id !== visitor &&
      !already.includes(q.id),
  );
}

// ----------------------------------------------------------------- the round

/** Every Vayu whose round has still to begin tonight. */
const waiting = (g: Game) =>
  g.players.filter(
    (p) =>
      isVayu(p) &&
      !roundOf(g, p) &&
      !g.done.includes(taskOf(p)) &&
      g.nightChoiceTasks?.some((t) => t.key === taskOf(p)),
  );
/** Shows Vayu this list. With somebody on it they have until `deadline`. */
function show(g: Game, p: Player, visitors: string[], deadline: number) {
  Object.assign(roundOf(g, p)!, { visitors });
  if (visitors.length) (g.nightChoiceDeadlines ??= {})[taskOf(p)] = deadline;
}
/** Vayu's place in the night's choices (`ScriptRules.lastChoice`). */
export const vayuRound = {
  seconds: VAYU_SECONDS,
  due: (g: Game) => waiting(g).length > 0,
  /** Every other choice is final. The list of a Vayu whose ability fails is
   * the Storyteller's to pick, and only then does their time begin. */
  open(g: Game, deadline: number) {
    for (const p of waiting(g)) {
      const fails = !ok(p);
      (hms(g).vayu ??= {})[p.id] = {
        night: g.night,
        ...(fails && { fails }),
      };
      if (!fails) show(g, p, visitorsOf(g, p), deadline);
    }
  },
  /** Whether this player has still to hear who is visiting them. */
  waits: (g: Game, p: Player) =>
    g.phase === 'night' && isVayu(p) && !roundOf(g, p)?.visitors,
};
export function vayuSpec(
  g: Game,
  p: Player,
  base: Omit<ChoiceSpec, 'label' | 'eligible'>,
): ChoiceSpec | null {
  const visitors = roundOf(g, p)?.visitors;
  if (!visitors?.length) return null;
  return {
    ...base,
    label: `${visitors.length === 1 ? 'Somebody is' : `${visitors.length} players are`} visiting you tonight. Let them come, or send them to another player. They won’t know.`,
    eligible: () => false,
    visitors: visitors.map((id) => ({
      id,
      to: sendable(g, p, id).map((q) => q.id),
    })),
  };
}
/** Why Vayu has nothing to choose, or what the Storyteller waits for. */
export function vayuNote(g: Game, p: Player | null): string {
  if (g.phase !== 'night') return '';
  if (!p) {
    const deciding = g.players.find(
      (q) =>
        isVayu(q) &&
        roundOf(g, q)?.visitors?.length &&
        !g.nightChoices?.[taskOf(q)] &&
        !g.done.includes(taskOf(q)),
    );
    return deciding
      ? `${deciding.name} (Vayu) is deciding where tonight’s visitors go.`
      : '';
  }
  // A death tonight changes nothing on their page before the dawn tells it.
  if (p.role !== 'vayu' || !p.publicAlive || p.departed) return '';
  const visitors = roundOf(g, p)?.visitors;
  if (!visitors)
    return 'Once everyone else has chosen, you learn who is visiting you.';
  return visitors.length ? '' : 'Nobody is visiting you tonight.';
}

// --------------------------------------------------------- where a visit lands

/** Whom this Vayu sends on tonight, and where to. */
function sentOn(g: Game, p: Player) {
  const round = roundOf(g, p);
  if (!round || round.fails) return [];
  return g.done.includes(taskOf(p))
    ? (round.sent ?? [])
    : (g.nightChoices?.[taskOf(p)]?.sends ?? []);
}
/** Whoever this visit reaches in place of Vayu, when Vayu sent it on. */
export function vayuSends(g: Game, visitor: Player, r: string, target: string) {
  const p = g.players.find((q) => q.id === target);
  if (!p || p.role !== 'vayu' || !visits(r)) return;
  const to = sentOn(g, p).find((x) => x.visitor === visitor.id)?.to;
  return g.players.find((q) => q.id === to && !q.departed);
}
/** The players these visits reach. */
export const landing = (
  g: Game,
  visitor: Player,
  r: string,
  targets: readonly (string | undefined)[],
) => targets.map((id) => vayuSends(g, visitor, r, id ?? '')?.id ?? id ?? '');
/** What the Storyteller reads beside a visit that Vayu sends on. */
export function sentNotes(
  g: Game,
  visitor: Player,
  r: string,
  targets: readonly (string | undefined)[],
  notes: string[],
) {
  for (const id of targets) {
    const to = vayuSends(g, visitor, r, id ?? '');
    if (to)
      notes.push(
        `Vayu (${nameOf(g, id!)}) sends this visit to ${to.name}. ${visitor.name} isn’t told.`,
      );
  }
}

// ------------------------------------------------------------------ the steps

/** What the Storyteller may put on the list of a Vayu whose ability fails. */
export const listAnswer = (g: Game, p: Player): AnswerParts => ({
  kind: 'names',
  byId: true,
  label: 'Players the list names',
  options: seats(g)
    .filter((q) => q.id !== p.id && q.publicAlive)
    .map((q) => ({ value: q.id, label: q.name })),
  nothing: NOBODY,
  nothingLabel: 'Nobody',
  tell: () => ({ values: visitorsOf(g, p) }),
});
function resolveList(
  g: Game,
  c: Command,
  now: number,
  { p, came }: ResolveAbilityContext,
) {
  requireThat(roundOf(g, p)?.fails, 'This list is no longer yours to pick.');
  const given = clean(c.info, 8000);
  requireSettled(g, p, false, given);
  const visitors = given === NOBODY ? [] : given.split(';').filter(Boolean);
  requireThat(
    visitors.every((id) => id !== p.id && g.players.some((q) => q.id === id)),
    'Choose who the list names.',
  );
  const truth = visitorsOf(g, p);
  show(g, p, visitors, now + VAYU_SECONDS * 1000);
  const names = listed(visitors.map((id) => nameOf(g, id))) || 'nobody';
  came?.({
    answer: `The list names ${names}`,
    untrue: visitors.join() !== truth.join(),
  });
  return `Vayu’s list names ${names}. Their ability fails, so no visit is moved.`;
}

/** Where the Storyteller's step sends each visitor on the list. */
function destinations(g: Game, p: Player, c: Command, visitors: string[]) {
  return visitors.flatMap((visitor) => {
    const to = clean(c['send_' + visitor]);
    if (!to) return [];
    requireThat(
      sendable(g, p, visitor).some((q) => q.id === to),
      `${nameOf(g, visitor)} can’t be sent there. Choose another living player they don’t already visit.`,
    );
    return [{ visitor, to }];
  });
}
export function resolveVayu(
  g: Game,
  t: Task,
  c: Command,
  now: number,
  context: ResolveAbilityContext,
): string {
  const { p, fine, send, came } = context;
  if (t.key === listTask(p)) return resolveList(g, c, now, context);
  const round = roundOf(g, p);
  const visitors = round?.visitors ?? (round ? [] : visitorsOf(g, p));
  if (!visitors.length) {
    came?.({ answer: 'No visitors' });
    send('Nobody is visiting you tonight.', [
      words('Nobody is visiting you tonight.'),
    ]);
    return 'Nobody is visiting Vayu tonight.';
  }
  const asked = destinations(g, p, c, visitors);
  const works = fine && !round?.fails;
  if (round) round.sent = works ? asked : [];
  const sent = asked.map(
    (x) => `${nameOf(g, x.visitor)} to ${nameOf(g, x.to)}`,
  );
  const names = visitors.map((id) => nameOf(g, id));
  came?.({
    answer: sent.length
      ? `Sends ${listed(sent)}`
      : `Lets ${listed(names)} come`,
  });
  const people = visitors.map((id) => g.players.find((q) => q.id === id)!);
  const visiting = `${listed(names)} ${names.length === 1 ? 'is' : 'are'} visiting you tonight.`;
  const told = sent.length ? `You send ${listed(sent)}.` : '';
  send([visiting, told].filter(Boolean).join(' '), [
    playersPart(people, 'Visiting you tonight'),
    ...(told ? [words(told)] : []),
  ]);
  return `${listed(names)} ${names.length === 1 ? 'visits' : 'visit'} Vayu. ${sent.length ? `Vayu sends ${listed(sent)}.` : 'Vayu lets them come.'}${works ? '' : ' Impaired: no visit is moved.'}`;
}

// ------------------------------------------------------------------- the goal

/** Vayu wins by being alive as Day 4 begins, or Day 5 at a large table. */
export function vayuAtDawn(g: Game, now: number) {
  const started = g.hms?.startPlayers ?? g.players.length;
  const day = started >= LARGE_TABLE ? 5 : 4;
  if (g.night < day) return;
  for (const p of g.players.filter(isVayu))
    winTraveler(g, p, now, `alive on Day ${day}`);
}
