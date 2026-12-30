// Wukong gains the ability of whoever they visit. Some abilities they keep and
// use later, one by night and one by day; others answer once, the same night.
// Whatever they use runs through that role's own code as a step of the night
// beside everybody else's, and Wukong's own step decides which ones open.
import { rulesFor, type ResolveAbilityContext } from '../engine/script.ts';
import { log, nameOf, person, requireThat } from '../engine/shared.ts';
import { playersPart, words } from '../message-card.ts';
import { requireSettled } from '../rules/answers.ts';
import type { ChoiceSpec } from '../rules/choices.ts';
import { roleNow } from '../rules/identity.ts';
import {
  clean,
  dayIsUsed,
  enforce,
  freeMarks,
  heldBy,
  hms,
  knownMark,
  ONCE,
  roleName,
  seats,
  taskFor,
  type Task,
} from '../rules/shared.ts';
import { winTraveler } from '../rules/traveler-wins.ts';
import {
  role,
  uuid,
  type Actor,
  type Command,
  type Game,
  type Held,
  type HeldUse,
  type NightChoice,
  type Player,
  type WukongHoldings,
  type WukongState,
} from '../types.ts';

/** Roles whose answer for tonight is all that Wukong gets from them. */
export const LEARNED = [
  'astronaut',
  'astrologist',
  'stargazer',
  'insomniac',
  'halo',
  'oracle',
  'asterism',
  'prophet',
  'quasar',
];
/** Roles whose ability Wukong keeps. */
export const KEPT = [
  'comet',
  'polestar',
  'priest',
  'gravedigger',
  'amaterasu',
  'astrophage',
  'phobos',
  'necromancer',
  'dyingstar',
  'grimreaper',
  'solareclipse',
  'dreameater',
];
/** Every role a visit can bring something from. */
export const GIVES = [...LEARNED, ...KEPT];
/** A visit to one of these leaves the night's one use of an ability free. */
export const isLesson = (r: string) => LEARNED.includes(r);
/** What a visit that brings nothing is recorded as. */
export const NOTHING_GAINED = 'nothing';
/** Abilities with a single use each time they are gained. */
const SINGLE = [
  ...ONCE,
  'comet',
  'prophet',
  'quasar',
  'polestar',
  'amaterasu',
  'astrophage',
  'dyingstar',
];

/** What Wukong may do at night with an ability they hold, as their card asks
 * for it. The learners' are there for one a Gravedigger's ability brought. */
const USES: Record<string, string> = {
  comet: 'Choose a player. At dawn everyone learns their alignment.',
  priest: 'Choose a dead Villager to bring back at dawn.',
  gravedigger: 'Choose a dead Villager whose ability you have from tomorrow.',
  necromancer: 'Choose a dead Haunt to bring back at dawn.',
  phobos:
    'Choose another player. Anyone else who visits them tonight is feared.',
  grimreaper: 'Choose a player to mark for death.',
  solareclipse:
    'Choose a player. They are feared until they die during tomorrow’s Discovery.',
  dreameater:
    'Visit any number of players and guess each one’s role. Everyone you guess correctly dies. After 3 wrong guesses in the game, you die.',
  halo: 'Choose a player to learn how many of their living neighbors are Evil.',
  prophet:
    'Name 3 Villager roles you think are in play. If you are right about any, you learn who has one of them.',
  oracle: 'You learn the answer to a question the Storyteller picks.',
  astrologist: 'You learn a Villager role in play.',
  insomniac:
    'You learn who visited you tonight, and how many of your living neighbors visited someone.',
  quasar: 'You learn who every player visited tonight.',
};
const DEAD_ONLY = ['priest', 'gravedigger', 'necromancer'];

const isWukong = (p: Player | undefined | null): p is Player =>
  p?.role === 'wukong';
const mineOf = (g: Game, p: Player) => g.hms?.wukong?.[p.id];
export const stateOf = (g: Game, p: Player): WukongState =>
  ((hms(g).wukong ??= {})[p.id] ??= { held: [] });
export const wukongTask = (p: Player) => 'wukong:' + p.id;

// ------------------------------------------------------------ what they hold

const isSpent = (h: Held) => !!h.used || !!h.uses;
/** The roles held, each once, in the order they were gained. */
const rolesOf = (held: readonly Held[]) => [
  ...new Set(held.map((h) => h.role)),
];
/** Everything their own page says they hold. It never tells an ability or a
 * life that works from one that a failed visit seemed to give. */
export function holdings(g: Game, p: Player): WukongHoldings {
  const mine = mineOf(g, p);
  const held = mine?.held ?? [];
  const roles = rolesOf(held);
  return {
    lives: (p.extraLife ?? 0) + (mine?.hollowLives ?? 0),
    abilities: roles.map((r) => ({
      role: r,
      left: SINGLE.includes(r)
        ? held.filter((h) => h.role === r && !isSpent(h)).length
        : null,
    })),
  };
}
/** Keeps what their page says until dawn: the night's changes come out with
 * everything else it brings. */
export function wukongAtNightfall(g: Game) {
  for (const p of g.players.filter(isWukong))
    stateOf(g, p).page = holdings(g, p);
}
export function wukongAtDawn(g: Game) {
  for (const mine of Object.values(g.hms?.wukong ?? {})) {
    delete mine.page;
    delete mine.tonight;
  }
}
/** Their own page. Nobody else is ever sent it. */
export function wukongPage(g: Game, p: Player | undefined) {
  if (!isWukong(p) || g.phase === 'lobby') return null;
  const mine = mineOf(g, p);
  const list = mine?.list;
  return {
    ...((g.phase === 'night' && mine?.page) || holdings(g, p)),
    /** They have used the one ability they may use by day. */
    dayUsed: g.phase !== 'night' && dayIsUsed(g, p),
    canGuess: g.phase !== 'ended' && p.publicAlive && !p.departed,
    list: list ? { roles: list.roles, right: list.right } : null,
  };
}
/** The same as the Storyteller reads it, with what does not work. */
export function wukongNotes(g: Game, p: Player): string[] {
  const mine = isWukong(p) ? mineOf(g, p) : undefined;
  if (!mine) return [];
  const { hollowLives: lives } = mine;
  return [
    ...mine.held.map((h) => {
      const but = [isSpent(h) && 'used', h.hollow && 'fails'].filter(Boolean);
      return `Holds ${roleName(h.role)}${but.length ? ` (${but.join(', ')})` : ''}`;
    }),
    ...(lives
      ? [`${lives} false extra ${lives === 1 ? 'life' : 'lives'}`]
      : []),
  ];
}
/** The latest list of roles they sent in. Storyteller only. */
export function wukongList(g: Game, p: Player) {
  const list = isWukong(p) ? mineOf(g, p)?.list : undefined;
  if (!list) return null;
  return {
    right: list.right,
    roles: list.roles.map((x) => ({
      player: x.player,
      name: nameOf(g, x.player),
      role: x.role,
      right: g.players.some((q) => q.id === x.player && q.role === x.role),
    })),
  };
}

/** The marks of a Shinigami's ability that Wukong uses. They are Wukong's own,
 * apart from every other mark, from the moment they are made. After the visit
 * come the free ones, which nothing sends on. */
export function leaveMarks(
  g: Game,
  p: Player,
  visited: readonly Player[],
  picked: readonly Player[],
  works: boolean,
) {
  (stateOf(g, p).marks ??= []).push(
    ...picked.map((as, i) => {
      const free = i >= visited.length;
      const reached = free ? as : visited[i];
      return {
        player: works ? reached.id : '',
        night: g.night,
        ...((!works || reached !== as) && { as: as.id }),
        ...(free && { free: true as const }),
      };
    }),
  );
}
/** Somebody died. No mark on them holds, and whoever left one there no longer
 * takes them for marked; one that sits on another player goes on holding. */
export function dropMarks(g: Game, dead: string) {
  const off = (id: string) => (id === dead ? '' : id);
  const s = hms(g);
  s.sentMarks = s.sentMarks
    ?.map((x) => ({ mark: off(x.mark), as: off(x.as) }))
    .filter((x) => x.mark || x.as);
  if (!s.sentMarks?.length) delete s.sentMarks;
  for (const mine of Object.values(s.wukong ?? {}))
    mine.marks = mine.marks
      ?.map((m) => ({ ...m, player: off(m.player), as: off(m.as ?? m.player) }))
      .filter((m) => m.player || m.as);
}

// ----------------------------------------------------------- tonight's choice

/** The held abilities Wukong could use tonight, none twice. */
export function usableTonight(g: Game, p: Player): string[] {
  const others = g.players.filter((q) => q.id !== p.id && !q.departed);
  return rolesOf(mineOf(g, p)?.held ?? []).filter((r) => {
    const h = heldBy(g, p, r);
    if (!USES[r] || !h || isSpent(h)) return false;
    if (DEAD_ONLY.includes(r)) return hms(g).nightStartDead.length > 0;
    return (
      r !== 'grimreaper' ||
      freeMarks(g, p).length > 0 ||
      others.some((q) => q.publicAlive && !knownMark(g, p, q.id))
    );
  });
}
/** `ask` gives what the role's own card asks for. */
export function wukongSpec(
  g: Game,
  me: Player,
  base: Omit<ChoiceSpec, 'label' | 'eligible'>,
  ask: (r: string) => ChoiceSpec | null,
): ChoiceSpec {
  const uses = usableTonight(g, me).map((r) => {
    const spec = ask(r);
    const asks = !!spec && (spec.count > 0 || !!spec.guesses);
    const last =
      SINGLE.includes(r) &&
      mineOf(g, me)!.held.filter((h) => h.role === r && !isSpent(h)).length < 2;
    return {
      role: r,
      label: USES[r],
      ...(last && {
        once: {
          ask: `Use the ${roleName(r)}’s ability?`,
          note: 'You can use it once each time you gain it.',
        },
      }),
      spec: asks ? { ...spec, label: USES[r], optional: false } : null,
    };
  });
  return {
    ...base,
    min: 0,
    label: uses.length
      ? 'Visit a player to gain their ability and an extra life, or use an ability you hold. If the visit tells you something tonight, you can do both.'
      : 'Choose a player to visit. You gain their ability and an extra life.',
    eligible: (q) => q.publicAlive && !q.departed && q.id !== me.id,
    uses,
  };
}

// ------------------------------------------------------------ the night steps

/** The task of an ability Wukong uses or learns from tonight. The two may be
 * of the same role, so they have keys of their own. */
function openedTask(g: Game, p: Player, r: string, lesson: boolean): Task {
  const key = `${r}:${p.id}${lesson ? '' : ':use'}`;
  return {
    ...taskFor(r, p, []),
    key,
    name: `${roleName(r)} · ${p.name} (Wukong)`,
    done: g.done.includes(key),
    from: wukongTask(p),
    ...(lesson && { lesson }),
  };
}
/** Only an ability that acts first tonight brings their step forward: any they
 * use in place of a visit, and Phobos's beside one that teaches them, as it
 * has to be in place before others visit. */
const mainSlot = (g: Game, p: Player, order: readonly string[]) => {
  const { use, target } = g.nightChoices?.[wukongTask(p)] ?? {};
  const teaches = () => {
    const reached = rulesFor(g).redirect?.(g, p, 'wukong', target!);
    return isLesson(roleNow(g, reached ?? person(g, target)));
  };
  return use && (!target || (use.role === 'phobos' && teaches()))
    ? order.lastIndexOf('phobos')
    : order.lastIndexOf('wukong');
};
/** Wukong's own step, and those it opened, that belong at this place of the
 * night's order. */
export function wukongSteps(
  g: Game,
  order: readonly string[],
  at: number,
): Task[] {
  return seats(g)
    .filter((p) => isWukong(p) && p.alive)
    .flatMap((p) => {
      const main = mainSlot(g, p, order);
      const tonight = mineOf(g, p)?.tonight;
      const { lesson = '', use = '' } =
        tonight?.night === g.night ? tonight : {};
      // Never before the step that opened it. A Stargazer's answer waits for
      // every visit, on a first night too.
      const slot = (r: string) =>
        Math.max(main, order.lastIndexOf(r === 'stargazer' ? 'insomniac' : r));
      return [
        ...(main === at ? [taskFor('wukong', p, g.done)] : []),
        ...(use && slot(use) === at ? [openedTask(g, p, use, false)] : []),
        ...(lesson && slot(lesson) === at
          ? [openedTask(g, p, lesson, true)]
          : []),
      ];
    });
}

/** What is asked of the ability that opens, as its own step reads it. */
function opens(g: Game, t: Task, asked: Partial<NightChoice>) {
  (g.nightChoices ??= {})[t.key] = {
    target: '',
    target2: '',
    ...asked,
    id: uuid(),
  };
}
/** Keeps what tonight's step opened, and nothing an earlier night left. */
function keepTonight(
  g: Game,
  p: Player,
  opened: { lesson: string; hollow?: true } | { use: string },
) {
  const mine = stateOf(g, p);
  const before = mine.tonight?.night === g.night ? mine.tonight : {};
  mine.tonight = { ...before, night: g.night, ...opened };
}
function openUse(g: Game, p: Player, r: string, sent: HeldUse | undefined) {
  keepTonight(g, p, { use: r });
  // With nothing sent the Storyteller fills that step in.
  if (sent?.role !== r) return;
  const { role: _role, ...asked } = sent;
  opens(g, openedTask(g, p, r, false), asked);
}
/** The visited player's answer for tonight. Wukong names the player they
 * picked, wherever Vayu sent the visit. */
function openLesson(
  g: Game,
  p: Player,
  r: string,
  landed: Player,
  picked: Player,
  fine: boolean,
) {
  const s = hms(g);
  keepTonight(g, p, { lesson: r, ...(!fine && { hollow: true }) });
  if (r === 'halo' || r === 'quasar')
    opens(g, openedTask(g, p, r, true), {
      target: r === 'halo' ? picked.id : '',
    });
  if (r === 'stargazer') {
    s.stargazer[p.id] = landed.id;
    delete s.watchedAs?.[p.id];
    if (landed !== picked) (s.watchedAs ??= {})[p.id] = picked.id;
  }
}

/** What a visit to this player brings: their role as it is tonight. */
const gainFrom = (g: Game, q: Player) => {
  const r = roleNow(g, q);
  return GIVES.includes(r) ? r : NOTHING_GAINED;
};
/** What Wukong gains, or is told they gain when the visit fails. */
function gained(
  g: Game,
  c: Command,
  { p, fine, H, came }: ResolveAbilityContext,
) {
  const truth = gainFrom(g, H[0]);
  const given = clean(c.gain);
  requireSettled(g, p, fine, given);
  const gain = given || truth;
  requireThat(
    gain === NOTHING_GAINED || GIVES.includes(gain),
    'Choose the ability they are told they gain, or none.',
  );
  enforce(
    !fine || gain === truth,
    'This differs from what the visited player gives.',
    c,
  );
  came?.({
    answer:
      gain === NOTHING_GAINED ? 'Gains nothing' : `Gains ${roleName(gain)}`,
    untrue: gain !== truth || !fine,
  });
  return gain;
}

export function resolveWukong(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, fine, send, pass, H, told, choice, came } = context;
  const use = clean(c.use);
  requireThat(
    !use || usableTonight(g, p).includes(use),
    'Choose an ability they can use tonight.',
  );
  const uses = use && `the ${roleName(use)}’s ability`;
  if (pass) {
    if (!use) {
      send('You do nothing tonight.', [words('You do nothing tonight.')]);
      return 'Wukong does nothing.';
    }
    came?.({ passed: undefined, answer: `Uses ${uses}` });
    openUse(g, p, use, choice?.use);
    return `Wukong uses ${uses}.`;
  }
  const [landed, picked] = [H[0], told[0]];
  requireThat(picked.id !== p.id, 'Wukong visits another player.');
  const gain = gained(g, c, context);
  const mine = stateOf(g, p);
  const nothing = gain === NOTHING_GAINED;
  const lesson = isLesson(gain);
  if (!nothing) {
    // A false gain is on their page like any other, and never works.
    if (fine) p.extraLife = (p.extraLife ?? 0) + 1;
    else mine.hollowLives = (mine.hollowLives ?? 0) + 1;
    if (lesson) openLesson(g, p, gain, landed, picked, fine);
    else
      mine.held.push({
        role: gain,
        night: g.night,
        ...(!fine && { hollow: true as const }),
      });
  }
  if (use && lesson) openUse(g, p, use, choice?.use);
  const gains = nothing
    ? 'You gain no ability and no life.'
    : `You gain the ${roleName(gain)}’s ability${lesson ? ' for tonight' : ''} and an extra life.`;
  const kept = use && !lesson ? `You don’t use ${uses} tonight.` : '';
  send(
    ['You visit ' + picked.name + '.', gains, kept].filter(Boolean).join(' '),
    [
      playersPart([picked], 'You visit'),
      ...(nothing ? [] : [{ kind: 'role' as const, role: gain }]),
      words(gains),
      ...(kept ? [words(kept)] : []),
    ],
  );
  return [
    `Wukong visits ${landed.name}, the ${roleName(roleNow(g, landed))}:`,
    nothing
      ? 'no ability and no life.'
      : `the ${roleName(gain)}’s ability${lesson ? ' for tonight' : ''} and an extra life.`,
    !fine && 'Impaired: neither works.',
    use &&
      (lesson
        ? `Also uses ${uses}.`
        : `${uses[0].toUpperCase()}${uses.slice(1)} is not used.`),
  ]
    .filter(Boolean)
    .join(' ');
}

// ------------------------------------------------------------------ the guess

/** Wukong sends in a role for every other player, the dead included. It uses
 * nothing, and they are told only whether the whole list is right. */
export function guessEveryRole(
  g: Game,
  actor: Pick<Actor, 'id' | 'host'>,
  c: Command,
  now: number,
): string {
  requireThat(!actor.host, 'Only the player can send in their list.');
  const p = person(g, actor.id);
  requireThat(
    wukongPage(g, p)?.canGuess,
    'You cannot send in a list of roles.',
  );
  const sent = (
    c.roles && typeof c.roles === 'object' ? c.roles : {}
  ) as Record<string, unknown>;
  const roles = seats(g)
    .filter((q) => q.id !== p.id)
    .map((q) => ({ player: q.id, role: clean(sent[q.id]) }));
  requireThat(
    roles.every((x) => role(x.role)),
    'Choose a role for every other player.',
  );
  const right = roles.every((x) => person(g, x.player).role === x.role);
  stateOf(g, p).list = { roles, right };
  log(
    g,
    `${p.name} (Wukong) sends in everyone’s roles: ${roles.map((x) => `${nameOf(g, x.player)} the ${roleName(x.role)}`).join(', ')}. ${right ? 'All right.' : 'Not all right.'}`,
    now,
  );
  if (right) winTraveler(g, p, now, 'every role guessed');
  return right ? 'Every role is right.' : 'Not every role is right.';
}
