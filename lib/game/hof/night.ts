import { refreshedInfoRoles } from '../../rite/engine.ts';
// Horrors of Fearville rules. Divine
// Celestials and Horrors of Fearville share the queued engine in hms.ts,
// which calls in here for everything specific to this script.
//
// Key terms (see lib/game/glossary.ts):
//   Fear  — the ability malfunctions, like poison. Basilisk fear lasts that
//           night; Banshee and Monster fear is carried to a later night
//           (Player.fearNight) and applied when it begins.
//   Visit — every ability that chooses a player visits them. Visits are kept
//           for the whole game (Mortician). A Wraith may stay hidden.
//   Save  — a saved player cannot die that night, whatever kills them.
//
// Order of operations for a death (see resolveDeath in hms.ts):
//   1. Prevention: an impaired killer, the Doctor's save (night only), or a
//      condition such as the Hag's "if they are Good".
//   2. The Guardian dies in place of their ward (once per death).
//   3. Death, then triggers: Executioner, Banshee, Hag, Hunter, Monster.
import {
  TEAM_NAMES,
  curseDef,
  dealtRoles,
  HOF_FIRST,
  HOF_OTHER,
  type Game,
  type Player,
  type Command,
  type NightChoice,
  type NightResult,
  type Team,
} from '../types.ts';
import {
  requireThat,
  person,
  nameOf,
  alignment,
  tell,
  healthy,
} from '../engine/shared.ts';
import {
  carpenterGap,
  hms,
  seats,
  seatNeighbors,
  taskFor,
  hofActs,
  actsAs,
  team,
  TARGETING,
  type Task,
} from '../rules/shared.ts';
import { enqueueDeath } from '../rules/night.ts';
import { type ChoiceSpec } from '../rules/choices.ts';
import { checkPick } from '../eligibility.ts';
import { settledAnswer } from '../rules/answers.ts';
import {
  canAct,
  roleName,
  clean,
  enforce,
  isHofRole,
  isSinful,
  sinfulDecides,
  checkedAlignment,
  isWoken,
  wakesAbility,
  HOF_DAY_ABILITIES,
  curseOf,
} from './shared.ts';
import type { SendResult } from '../engine/script.ts';
import {
  answerPart,
  messageCard,
  namesAnswer,
  playersPart,
  roleAnswer,
  rolesAnswer,
  rolesPart,
  words,
} from '../message-card.ts';
export { savedTonight } from './death.ts';
import { hofPrevented } from './death.ts';
import {
  openRoleChoice,
  giveNextRole,
  cursable,
  curseTargetVerdict,
  curseVisit,
  placeCurse,
  resolveFractured,
  cursePick,
} from '../rules/curses.ts';
export {
  openRoleChoice,
  curseVisit,
  placeCurse,
  resolveFractured,
  cursePick,
  hexable,
} from '../rules/curses.ts';
export { hofActs } from '../rules/shared.ts';
export function hofTasks(g: Game): Task[] {
  const s = hms(g);
  const order =
    g.night === 1 ? HOF_FIRST : [...refreshedInfoRoles(g), ...HOF_OTHER];
  const out: Task[] = [];
  const special = (key: string, name: string, player = '') =>
    out.push({
      key,
      role: key.split(':')[0],
      player,
      name,
      done: g.done.includes(key),
    });
  for (const r of order) {
    if (r === 'minioninfo' || r === 'demoninfo') {
      if (g.players.length >= 7)
        special(
          r,
          r === 'minioninfo' ? 'Haunt introductions' : 'Horror introductions',
        );
      continue;
    }
    // Carried fear is applied when the night begins; the Nightstalker's glimpse
    // (role id 'sphinx') is an automatic popup. Neither needs the Storyteller.
    if (r === 'fear' || r === 'sphinx') continue;
    if (r === 'fractured') {
      for (const p of seats(g))
        if (
          p.curse === 'fractured' &&
          p.fractured &&
          (p.alive || isWoken(g, p))
        )
          special('fractured:' + p.id, 'Fractured · ' + p.name, p.id);
      continue;
    }
    if (r === 'deaths') {
      if (s.deathQueue.some((d) => d.night) || g.done.includes('deaths'))
        special('deaths', 'Resolve night deaths');
      continue;
    }
    for (const p of seats(g))
      if (hofActs(p) === r && canAct(g, p, r)) out.push(taskFor(r, p, g.done));
  }
  return out;
}
// An Amnesiac's prompt names only how many players to choose and whether
// they are alive or dead, never the ability.
const AMNESIAC_LABELS: Record<string, string> = {
  doctor: 'Choose a living player.',
  watchman: 'Choose a living player.',
  detective: 'Choose two players.',
  judge: 'Choose two players.',
  mortician: 'Choose a dead player, or pass.',
  hofmedium: 'Choose a dead player.',
  apothecary: 'Choose a living player.',
  tracker: 'Choose a living player.',
  bodydouble: 'Choose a living player.',
  exorcist: 'Choose a living player, or pass.',
};
export function hofChoiceSpec(
  g: Game,
  t: Task,
  me: Player,
  base: Omit<ChoiceSpec, 'label' | 'eligible'>,
): ChoiceSpec | null {
  const spec = roleChoiceSpec(g, t, me, base);
  if (!spec || me.curse !== 'amnesiac') return spec;
  return {
    ...spec,
    label:
      AMNESIAC_LABELS[t.role] ??
      (spec.count === 2 ? 'Choose two players.' : 'Choose a player.'),
  };
}
function roleChoiceSpec(
  g: Game,
  t: Task,
  me: Player,
  base: Omit<ChoiceSpec, 'label' | 'eligible'>,
): ChoiceSpec | null {
  const living = (q: Player) => q.publicAlive && !q.departed;
  const notMe = (q: Player) => q.id !== me.id;
  switch (t.role) {
    case 'basilisk':
      return {
        ...base,
        label: 'Choose a player to fear tonight.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'lostwanderer':
      return {
        ...base,
        label: 'Choose a player to visit tonight.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'doctor':
      return {
        ...base,
        label: 'Choose a player to save tonight. You cannot save yourself.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'detective':
      return {
        ...base,
        label: 'Choose two players to investigate.',
        eligible: (q) => !q.departed && notMe(q),
      };
    case 'judge':
      return {
        ...base,
        label: 'Choose two players to compare their alignments.',
        eligible: (q) => !q.departed && notMe(q),
      };
    case 'watchman':
      return {
        ...base,
        label: 'Choose a player to stay on lookout for tonight.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'apothecary':
      return {
        ...base,
        label: 'Choose a player to learn if they are feared tonight.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'tracker':
      return {
        ...base,
        label: 'Choose a player to follow tonight.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'hofmedium':
      return {
        ...base,
        label:
          'Choose a dead player to wake. Until the end of tomorrow, they can use their ability as if they were alive.',
        eligible: (q) =>
          hms(g).nightStartDead.includes(q.id) && !q.departed && notMe(q),
      };
    case 'bodydouble':
      return {
        ...base,
        label:
          'Choose a player to stand in for tonight. Evil players who visit them visit you instead.',
        eligible: (q) => living(q) && notMe(q),
      };
    // Once per game: the player may pass to keep the ability.
    case 'exorcist':
      return {
        ...base,
        optional: true,
        label:
          'Once per game: choose a player to break their curse, if they have one, or pass to save it.',
        once: { ask: 'Visit {who}?' },
        eligible: (q) => living(q) && notMe(q),
      };
    case 'hexer':
      return {
        ...base,
        optional: true,
        label:
          'Once per game: choose a Villager who is not cursed and a curse they carry for the rest of the game, or pass to save it.',
        once: { ask: 'Visit {who} with the curse {pick}?' },
        eligible: (q) => cursable(g, q),
        barred: 'Can’t be cursed',
        pick: cursePick(),
      };
    case 'mortician':
      if (!hms(g).nightStartDead.length) return null;
      return {
        ...base,
        optional: true,
        label: 'Choose a dead player to examine, or pass.',
        eligible: (q) => hms(g).nightStartDead.includes(q.id) && !q.departed,
      };
    case 'monster':
      return {
        ...base,
        label: 'Choose a player to kill tonight.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'wraith':
      return {
        ...base,
        label: 'Choose a player to kill tonight.',
        flag: 'Stay hidden: nobody detects you visiting them',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'succubus':
      return {
        ...base,
        label: 'Choose a player whose votes become yours tomorrow.',
        eligible: (q) => living(q) && notMe(q),
      };
    case 'ghoul':
      return {
        ...base,
        label:
          base.count === 2
            ? 'Nobody was executed today: choose two players to kill tonight.'
            : 'Choose a player to kill tonight.',
        eligible: (q) => living(q) && notMe(q),
      };
  }
  return null;
}
// ---------------------------------------------------------------- night

export function hofBeginNight(g: Game) {
  const s = hms(g);
  s.history ??= [];
  s.saves = [];
  delete s.wanderer;
  // The Medium's waking lasts until the end of the day after it.
  if (s.woken && s.woken.night < g.night) delete s.woken;
  delete s.bodyDouble;
  delete s.declaredKill;
  delete s.pardon;
  for (const p of g.players) {
    delete p.fracturedTonight;
    p.feared = p.fearNight === g.night;
    if ((p.fearNight ?? 0) <= g.night) delete p.fearNight;
  }
}
// The Body Double: a visit by a player who registers as Evil (a
// Sinful Villager included) to the Body Double's player tonight goes to the
// Body Double instead. Good and Neutral visits are unaffected. The Body Double
// must still be alive and unimpaired when the visit lands, so one feared
// later in the night (by a redirected Basilisk, say) stops redirecting.
export function bodyDoubleFor(
  g: Game,
  actor: Player,
  r: string,
  to: string | undefined,
): Player | undefined {
  const bd = g.hms?.bodyDouble;
  if (!bd || !to || bd.target !== to || actor.id === bd.player) return;
  if (!TARGETING.includes(r) || checkedAlignment(g, actor) !== 'evil') return;
  const q = g.players.find((x) => x.id === bd.player);
  return q && q.alive && !q.departed && healthy(q) ? q : undefined;
}
// Night deaths that will happen unless something changes.
export function threatened(g: Game) {
  return hms(g).deathQueue.filter(
    (d) => d.night && !d.spare && !hofPrevented(g, d) && !d.impaired,
  );
}
// Visitors to a player tonight that a Watchman can see.
export function seenVisitors(g: Game, target: string, except = '') {
  return [
    ...new Set(
      hms(g)
        .visits.filter((v) => v.to === target && v.from !== except && !v.hidden)
        .map((v) => v.from),
    ),
  ];
}
// Everything the Mortician can learn about a dead player.
const visitsTo = (g: Game, target: string, except: string) =>
  (hms(g).history ?? []).filter(
    (v) => v.to === target && !v.hidden && v.from !== except,
  );
/** The ids of the roles that visited a dead player this game. */
export const morticianFindIds = (g: Game, target: string, except = '') => [
  ...new Set(visitsTo(g, target, except).map((v) => v.role)),
];
export function morticianFinds(g: Game, target: string, except = '') {
  const visits = visitsTo(g, target, except);
  return {
    roles: morticianFindIds(g, target, except).map(roleName),
    visitors: [...new Set(visits.map((v) => v.from))],
  };
}
// Players a target visited tonight that the Tracker can see.
export function trackedVisits(g: Game, target: string) {
  return [
    ...new Set(
      hms(g)
        .visits.filter((v) => v.from === target && !v.hidden)
        .map((v) => v.to),
    ),
  ];
}
// The Lamplighter detects fear and nothing else: a curse is not fear, even
// one that spoils an ability that night.
export const apothecaryAnswer = (q: Player) => (q.feared ? 'Yes' : 'No');
export const typeName = (t: string) => TEAM_NAMES[t as Team] ?? t;
// Villager roles the Mayor may learn as Good roles: held by a Good player in
// play other than the Mayor. Sinful and Drunk Villagers are still
// Good; a Fractured player holds both of their roles. Seat order.
export function mayorGoodRoles(g: Game, mayor: Player) {
  const out: string[] = [];
  for (const q of seats(g))
    if (q.id !== mayor.id && !q.departed && alignment(q) === 'good')
      for (const id of [q.role, q.curse === 'fractured' ? q.fractured : ''])
        if (
          id &&
          isHofRole(id) &&
          team(id) === 'townsfolk' &&
          !out.includes(id)
        )
          out.push(id);
  return out;
}
// A working Librarian's clue (and a retired Sheriff's) is true when one of
// the two players was dealt the character it names. A Fractured player's
// second role is not dealt.
export const pairClueHolds = (a: Player, b: Player, shown: string) =>
  a.role === shown || b.role === shown;
// A working Teacher's clue is true when a neighbor was dealt the character.
export const neighborClueHolds = (near: Player[], shown: string) =>
  near.some((q) => q.role === shown);
// A Sinful Villager counts as a Horror for the Detective. For the curse that is
// the suggested answer: the Storyteller may say No instead (`sinfulDecides`).
export function detectiveAnswer(g: Game, a: Player, b: Player) {
  return [a, b].some((q) => team(q.role) === 'demon' || isSinful(g, q))
    ? 'Yes'
    : 'No';
}
// A Sinful Villager registers as Evil to the Judge.
export const judgeAnswer = (g: Game, a: Player, b: Player) =>
  checkedAlignment(g, a) === checkedAlignment(g, b) ? 'Yes' : 'No';
// The Exorcist's true answer: the curse a player carries, or
// 'none'.
export const exorcistAnswer = (g: Game, q: Player) => curseOf(g, q) ?? 'none';
const curseLabel = (id: string) =>
  id === 'none' ? 'No curse' : (curseDef(id)?.name ?? id);
// Breaks a player's curse. A shown curse tells its holder; a
// hidden one never does. A former Fractured player keeps their dealt role
// and may choose with it tonight; a former Amnesiac sees their role name.
function breakCurse(g: Game, q: Player, now: number) {
  const curse = curseDef(curseOf(g, q));
  if (!curse) return;
  if (!q.curse) g.redHerring = '';
  delete q.curse;
  const tonight = q.fracturedTonight;
  if (curse.id === 'fractured') {
    delete q.fractured;
    delete q.fracturedTonight;
  }
  if (curse.hidden) return;
  const own = roleName(q.shown || q.role);
  const broken = `Your ${curse.name} curse is broken.`;
  const named = curse.id !== 'vengeful';
  tell(
    g,
    q.id,
    broken + (named ? ` Your role is the ${own}.` : ''),
    messageCard('Your curse is broken', [
      words(broken),
      ...(named ? [roleAnswer(q.shown || q.role, 'Your role is the')] : []),
    ]),
    now,
  );
  if (curse.id === 'fractured' && tonight && tonight !== q.role)
    openRoleChoice(g, q, q.role, now);
}
export type ResolveContext = {
  p: Player;
  H: Player[];
  // The players as chosen, before a Body Double redirect. Messages name these
  // so a redirected player never learns who the Body Double is.
  shown?: Player[];
  choice?: NightChoice;
  fine: boolean;
  pass: boolean;
  send: SendResult;
  once: () => void;
  // What the task came to, for the Storyteller's path of the night.
  came?: (result: NightResult) => void;
  now: number;
};
// The Medium wakes a dead player until the end of tomorrow. A night
// ability acts in its own slot tonight (the Medium's slot is before all of
// them); a day ability can be used tomorrow. Starting and on-death abilities,
// and spent once-per-game ones, do nothing, and the player isn't told.
// `deadline` is when a choice of theirs closes, for one that still opens.
export function wake(
  g: Game,
  medium: Player,
  target: Player,
  now: number,
  deadline?: number,
) {
  const s = hms(g);
  s.woken = { medium: medium.id, target: target.id, night: g.night };
  if (!wakesAbility(target)) return;
  const woken =
    'Until the end of tomorrow, you can use your ability as if you were alive. You are still dead in every other way: you can’t vote as a living player or be nominated.';
  tell(
    g,
    target.id,
    `The Medium has woken you. ${woken}`,
    messageCard('The Medium has woken you', [words(woken)]),
    now,
  );
  // A Fractured player is told tonight's role with it.
  giveNextRole(g, target, now);
  const r = hofActs(target);
  if (r) openRoleChoice(g, target, r, now, deadline);
  if (actsAs(target) === 'sphinx')
    (g.nightChoiceDeadlines ??= {})['sphinx:' + target.id] =
      deadline ?? now + (g.timers.nightChoice ?? 60) * 1000;
}
/** Whether this Medium has already woken somebody tonight. */
export const wokeTonight = (g: Game, medium: Player) =>
  g.hms?.woken?.night === g.night && g.hms.woken.medium === medium.id;
/** What waking `target` came to, for the Storyteller. */
function wakeSummary(target: Player) {
  const shown = roleName(target.role);
  if (!wakesAbility(target))
    return `${target.name} wakes, but their ability (${shown}) can’t be used: no effect.`;
  return HOF_DAY_ABILITIES.includes(hofActs(target))
    ? `${target.name} (${shown}) wakes and may use their ability tomorrow.`
    : `${target.name} (${shown}) wakes and acts in their own slot tonight.`;
}
/** The player as chosen, before a Body Double redirect. */
const chosen = (ctx: ResolveContext, i: number) => ctx.shown?.[i] ?? ctx.H[i];
const impairedNote = (ctx: ResolveContext) =>
  ctx.fine ? '' : ' Impaired: no effect.';
/** Keeps the answer the player is told, and whether it is the true one. */
function told(
  ctx: ResolveContext,
  answer: string,
  truth: string,
  line = answer,
) {
  ctx.came?.({ answer: line, untrue: answer !== truth });
}
// The Detective and the Judge ask one thing about two players.
function resolvePair(
  g: Game,
  r: string,
  c: Command,
  ctx: ResolveContext,
): string {
  const { p, H, fine, send } = ctx;
  const [a, b] = H;
  requireThat(
    r !== 'judge' || (a.id !== p.id && b.id !== p.id),
    'The Judge visits two other players.',
  );
  const actual =
    r === 'detective' ? detectiveAnswer(g, a, b) : judgeAnswer(g, a, b);
  // The Sinful curse leaves the Detective's answer to the Storyteller: neither
  // is false.
  const open = r === 'detective' && sinfulDecides(g, [a, b]);
  const given = settledAnswer(g, p, fine, c, {
    truth: actual,
    differs: 'This differs from the actual characters.',
    open,
  });
  requireThat(['Yes', 'No'].includes(given), 'Answer Yes or No.');
  told(
    ctx,
    given,
    open ? given : actual,
    r === 'detective'
      ? given
      : given === 'Yes'
        ? 'Same alignment'
        : 'Different alignments',
  );
  const [an, bn] = [chosen(ctx, 0).name, chosen(ctx, 1).name];
  const text =
    r === 'detective'
      ? `${an} and ${bn}: ${given}.`
      : `${an} and ${bn} are ${given === 'Yes' ? 'the same alignment' : 'different alignments'}.`;
  const pair = playersPart([chosen(ctx, 0), chosen(ctx, 1)]);
  send(
    text,
    r === 'detective'
      ? [
          pair,
          answerPart(given),
          words(
            given === 'Yes'
              ? 'One of them is a Horror.'
              : 'Neither of them is a Horror.',
          ),
        ]
      : [
          pair,
          answerPart(
            given === 'Yes' ? 'The same alignment' : 'Different alignments',
          ),
        ],
    [`${an} and ${bn}: ${given}.`, [pair, answerPart(given)]],
  );
  return text;
}
function resolveMayor(g: Game, c: Command, ctx: ResolveContext): string {
  const { p, fine, send } = ctx;
  // Two Villager roles held by Good players in play and one Horror mask,
  // shown in alphabetical order so the order never gives the mask away.
  const good = [clean(c.good1), clean(c.good2)];
  const mask = clean(c.mask);
  const picked = [...good, mask];
  requireThat(
    picked.every((id) => isHofRole(id) && team(id) === 'townsfolk'),
    'Choose three Villager roles.',
  );
  requireThat(
    new Set(picked).size === 3,
    'Choose three different Villager roles.',
  );
  const held = mayorGoodRoles(g, p);
  enforce(
    !fine || good.every((id) => held.includes(id)),
    'Choose two roles held by Good players in play.',
    c,
  );
  enforce(
    !fine || g.bluffs.includes(mask),
    'Choose one of the Horror’s masks.',
    c,
  );
  ctx.came?.({
    answer: picked.map(roleName).join(', '),
    untrue: !good.every((id) => held.includes(id)) || !g.bluffs.includes(mask),
  });
  const inOrder = [...picked].sort((a, b) =>
    roleName(a).localeCompare(roleName(b)),
  );
  const names = inOrder.map(roleName);
  const listed = `${names[0]}, ${names[1]} and ${names[2]}`;
  send(
    `Your three Villager roles: ${listed}. Two belong to Good players, and one is a Horror mask.`,
    [
      rolesPart(inOrder, 'Your three Villager roles'),
      words('Two belong to Good players, and one is a Horror mask.'),
    ],
    [`${listed}.`, [rolesPart(inOrder)]],
  );
  return `Mayor learns ${listed} (Horror mask: ${roleName(mask)}).`;
}
function resolveExorcist(g: Game, c: Command, ctx: ResolveContext): string {
  const { p, H, fine, send } = ctx;
  const target = H[0];
  if (ctx.pass) {
    send('You did not use your ability tonight.', [
      words('You did not use your ability tonight.'),
    ]);
    return 'Exorcist passed.';
  }
  const actual = exorcistAnswer(g, target);
  const given = settledAnswer(g, p, fine, c, {
    truth: actual,
    differs: 'This differs from the actual curse.',
  });
  requireThat(
    given === 'none' || !!curseDef(given),
    'Choose a curse or “no curse”.',
  );
  told(ctx, given, actual, curseLabel(given));
  // Spent whether or not it works.
  ctx.once();
  if (fine) breakCurse(g, target, ctx.now);
  const text =
    given === 'none'
      ? `${chosen(ctx, 0).name}: no curse.`
      : `${chosen(ctx, 0).name} was cursed: ${curseLabel(given)}. The curse is broken.`;
  const visited = playersPart([chosen(ctx, 0)]);
  const found = curseLabel(given);
  send(
    text,
    [
      visited,
      answerPart(found, 'Their curse'),
      words(given === 'none' ? 'Nothing to break.' : 'The curse is broken.'),
    ],
    [`${chosen(ctx, 0).name}: ${found}.`, [visited, answerPart(found)]],
  );
  return fine && actual !== 'none'
    ? `Exorcist breaks ${target.name}’s ${curseLabel(actual)} curse.`
    : `Exorcist visits ${target.name}: ${curseLabel(given)}.${impairedNote(ctx)}`;
}
function resolveMedium(g: Game, c: Command, ctx: ResolveContext): string {
  const { p, H, fine, send } = ctx;
  const target = H[0];
  requireThat(target.id !== p.id, 'The Medium visits another player.');
  enforce(
    hms(g).nightStartDead.includes(target.id),
    'Choose a player who was dead at the start of the night.',
    c,
  );
  send(`You visit ${target.name} tonight.`, [
    playersPart([target], 'You visit tonight'),
  ]);
  // Whoever the choice reached woke when it was sent. Another player here is
  // the Storyteller's correction, and wakes instead.
  const early = wokeTonight(g, p) && hms(g).woken!.target === target.id;
  if (!early) {
    if (wokeTonight(g, p)) delete hms(g).woken;
    if (fine) wake(g, p, target, ctx.now);
  }
  return `Medium visits ${target.name}: ${early || fine ? wakeSummary(target) : 'impaired: nobody wakes.'}`;
}
function resolveHexer(g: Game, c: Command, ctx: ResolveContext): string {
  if (ctx.pass) return 'Voodoo Doctor passed.';
  const { fine, choice } = ctx;
  // A choice the player has already sent stands, whoever it names.
  const picked = chosen(ctx, 0);
  if (choice?.target !== picked.id) checkPick(curseTargetVerdict(g, picked), c);
  const target = ctx.H[0];
  const v = curseVisit(g, target, c, choice, fine, 'Voodoo Doctor');
  // Spent whether or not it works. The Voodoo Doctor is never told whether the
  // curse took hold.
  ctx.once();
  if (v.takes) placeCurse(g, target, v.curse, v.second, ctx.now);
  ctx.came?.({ answer: curseLabel(v.curse) });
  return v.summary;
}
// Resolves one Horrors of Fearville night ability. Returns the Storyteller
// summary; information for the player goes through ctx.send.
export function hofResolve(
  g: Game,
  t: Task,
  c: Command,
  ctx: ResolveContext,
): string {
  const s = hms(g);
  // An Amnesiac's results give only the raw answer, never the ability.
  const { p, H, fine, send } = ctx;
  const impaired = impairedNote(ctx);
  const target = H[0];
  const shownAs = (i: number) => chosen(ctx, i);
  const named = (i: number) => shownAs(i).name;
  switch (t.role) {
    case 'fractured':
      ctx.came?.({ answer: roleName(clean(c.role)) });
      return resolveFractured(g, p, c, ctx.now, send);
    case 'hofmedium':
      return resolveMedium(g, c, ctx);
    case 'basilisk':
      if (fine) {
        target.feared = true;
        target.fearNight = g.night;
      }
      send(`You fear ${named(0)} tonight.`, [
        playersPart([shownAs(0)], 'You fear tonight'),
      ]);
      return `Basilisk fears ${target.name} tonight.${impaired}`;
    case 'lostwanderer':
      if (fine) s.wanderer = { player: p.id, target: target.id };
      send(`You wander to ${target.name} tonight.`, [
        playersPart([target], 'You wander tonight to'),
      ]);
      return `Lost Wanderer visits ${target.name}.${fine ? ' Others who visit them may be redirected to one of their neighbors.' : impaired}`;
    case 'doctor':
      requireThat(target.id !== p.id, 'Players can never save themselves.');
      if (fine) (s.saves ??= []).push(target.id);
      send(
        `You visit ${named(0)} to save them tonight.`,
        [
          playersPart([shownAs(0)], 'You visit'),
          words('You try to save them tonight.'),
        ],
        [
          `You visit ${named(0)} tonight.`,
          [playersPart([shownAs(0)], 'You visit tonight')],
        ],
      );
      return `Doctor saves ${target.name} tonight.${impaired}`;
    case 'monster':
    case 'wraith':
      // The Monster's feared neighbor is picked when the death resolves.
      enqueueDeath(g, target.id, roleName(t.role), {
        impaired: !fine,
        by: t.role,
      });
      if (c.hidden === true) ctx.came?.({ answer: 'Hidden' });
      send(`You visit ${named(0)} to kill them tonight.`, [
        playersPart([shownAs(0)], 'You visit'),
        words('You try to kill them tonight.'),
      ]);
      return `${roleName(t.role)} attacks ${target.name}${c.hidden === true ? ' (hidden)' : ''}. The death resolves at the end of the night.${impaired}`;
    case 'bodydouble':
      requireThat(target.id !== p.id, 'The Body Double visits another player.');
      if (fine) s.bodyDouble = { player: p.id, target: target.id };
      send(
        `You stand in for ${target.name} tonight.`,
        [playersPart([target], 'You stand in tonight for')],
        [
          `You visit ${target.name} tonight.`,
          [playersPart([target], 'You visit tonight')],
        ],
      );
      return `Body Double stands in for ${target.name} tonight.${fine ? ` Evil visits to them go to ${p.name} instead.` : impaired}`;
    // The Succubus: tomorrow the target's votes count as the
    // Succubus's. The target is never told.
    case 'succubus':
      if (fine) s.succubus = { player: p.id, target: target.id, day: g.night };
      send(`You visit ${named(0)}. Tomorrow their votes count as yours.`, [
        playersPart([shownAs(0)], 'You visit'),
        words('Tomorrow their votes count as yours.'),
      ]);
      return `Succubus visits ${target.name}: tomorrow their votes count as the Succubus’s.${impaired}`;
    // The Revenant: a second kill after a day with no execution.
    case 'ghoul':
      for (const q of H)
        enqueueDeath(g, q.id, roleName(t.role), {
          impaired: !fine,
          by: t.role,
        });
      send(
        `You visit ${H.map((_, i) => named(i)).join(' and ')} to kill them tonight.`,
        [
          playersPart(
            H.map((_, i) => shownAs(i)),
            'You visit',
          ),
          words('You try to kill them tonight.'),
        ],
      );
      return `Revenant attacks ${H.map((q) => q.name).join(' and ')}. ${H.length > 1 ? 'The deaths resolve' : 'The death resolves'} at the end of the night.${impaired}`;
    case 'apothecary': {
      const actual = apothecaryAnswer(target);
      const given = settledAnswer(g, p, fine, c, {
        truth: actual,
        differs: 'This differs from the actual state.',
      });
      requireThat(['Yes', 'No'].includes(given), 'Answer Yes or No.');
      told(ctx, given, actual);
      const text = `Is ${named(0)} feared tonight? ${given}.`;
      const asked = playersPart([shownAs(0)]);
      send(
        text,
        [asked, answerPart(given, 'Feared tonight?')],
        [`${named(0)}: ${given}.`, [asked, answerPart(given)]],
      );
      return text;
    }
    case 'tracker': {
      const actual = trackedVisits(g, target.id)
        .map((id) => nameOf(g, id))
        .join(', ');
      const given = settledAnswer(g, p, fine, c, {
        truth: actual,
        differs: 'This differs from the actual visits.',
        nothing: 'nobody',
      });
      told(ctx, given, actual, given || 'Nobody');
      const text = given
        ? `${named(0)} visited ${given} tonight.`
        : `${named(0)} visited nobody tonight.`;
      send(text, [
        playersPart([shownAs(0)]),
        namesAnswer(g, given, 'Visited tonight'),
      ]);
      return text;
    }
    case 'carpenter': {
      const gap = carpenterGap(g);
      const actual = gap === null ? '' : String(gap);
      const given = settledAnswer(g, p, fine, c, {
        truth: actual,
        differs: 'This differs from the actual seating.',
        // With fewer than two Evil players no number is the true one.
        open: !actual,
      });
      requireThat(
        /^\d+$/.test(given) && Number(given) > 0,
        'Give the number of seats apart.',
      );
      told(
        ctx,
        given,
        actual,
        `${given} seat${given === '1' ? '' : 's'} apart`,
      );
      const text = `The two closest Evil players sit ${given} seat${given === '1' ? '' : 's'} apart.`;
      const apart = `${given} seat${given === '1' ? '' : 's'} apart`;
      send(
        text,
        [answerPart(apart, 'The two closest Evil players sit')],
        [`${given}.`, [answerPart(given)]],
      );
      return text;
    }
    case 'detective':
    case 'judge':
      return resolvePair(g, t.role, c, ctx);
    case 'watchman': {
      const actual = seenVisitors(g, target.id, p.id)
        .map((id) => nameOf(g, id))
        .join(', ');
      const given = settledAnswer(g, p, fine, c, {
        truth: actual,
        differs: 'This differs from the actual visitors.',
        nothing: 'nobody',
      });
      told(ctx, given, actual, given || 'Nobody');
      const text = given
        ? `Visitors to ${named(0)} tonight: ${given}.`
        : `Nobody visited ${named(0)} tonight.`;
      send(text, [
        playersPart([shownAs(0)]),
        namesAnswer(g, given, 'Visited tonight by'),
      ]);
      return text;
    }
    case 'mortician': {
      if (ctx.pass) {
        send('You did not use your ability tonight.', [
          words('You did not use your ability tonight.'),
        ]);
        return 'Mortician passed.';
      }
      enforce(
        s.nightStartDead.includes(target.id),
        'Choose a player who was dead at the start of the night.',
        c,
      );
      const actual = morticianFinds(g, target.id, p.id).roles.join(', ');
      const roles = settledAnswer(g, p, fine, c, {
        truth: actual,
        differs: 'This differs from the recorded visits.',
        nothing: 'none',
      });
      told(ctx, roles, actual, roles || 'No visits');
      const text = `Roles that visited ${target.name} this game: ${roles || 'none'}.`;
      send(text, [
        playersPart([target]),
        rolesAnswer(roles, dealtRoles(g), 'Roles that visited them this game'),
      ]);
      return text;
    }
    // Retired Psychic and Sheriff: kept for tables saved mid-game.
    case 'psychic': {
      requireThat(target.id !== p.id, 'The Psychic visits another player.');
      const last = s.psychic?.[p.id];
      enforce(
        !fine || g.night === 1 || !last || team(target.role) !== last,
        `Choose a player whose role type is not ${typeName(last ?? '')}.`,
        c,
      );
      (s.psychic ??= {})[p.id] = team(target.role);
      send(`Tonight you visit ${target.name}.`, [
        playersPart([target], 'Tonight you visit'),
      ]);
      return `Psychic visits ${target.name} (${typeName(team(target.role))}).`;
    }
    case 'sheriff':
    case 'hoflibrarian': {
      const want = t.role === 'sheriff' ? 'minion' : 'townsfolk';
      const a = person(g, c.target);
      const b = person(g, c.target2);
      requireThat(a.id !== b.id, 'Choose two different players.');
      const shown = clean(c.reveal);
      requireThat(
        isHofRole(shown) && team(shown) === want,
        `Choose a ${want === 'minion' ? 'Haunt' : 'Villager'} character.`,
      );
      const holds = pairClueHolds(a, b, shown);
      enforce(!fine || holds, 'Neither player has that character.', c);
      ctx.came?.({
        to: [a.id, b.id],
        answer: roleName(shown),
        untrue: !holds,
      });
      const text = `One of ${a.name} and ${b.name} is the ${roleName(shown)}.`;
      send(text, [
        playersPart([a, b]),
        roleAnswer(shown, 'One of them is the'),
      ]);
      return text;
    }
    case 'mayor':
      return resolveMayor(g, c, ctx);
    case 'exorcist':
      return resolveExorcist(g, c, ctx);
    case 'hexer':
      return resolveHexer(g, c, ctx);
    case 'teacher': {
      const near = seatNeighbors(g, p);
      const shown = clean(c.reveal);
      requireThat(isHofRole(shown), 'Choose a character.');
      const holds = neighborClueHolds(near, shown);
      enforce(!fine || holds, 'Neither neighbor has that character.', c);
      ctx.came?.({ answer: roleName(shown), untrue: !holds });
      const text = `One of your neighbors (${near.map((q) => q.name).join(' and ')}) is the ${roleName(shown)}.`;
      send(text, [
        playersPart(near, 'Your neighbors'),
        roleAnswer(shown, 'One of them is the'),
      ]);
      return text;
    }
  }
  const info = clean(c.info, 2000);
  if (info) send(info);
  return info || 'Recorded.';
}
