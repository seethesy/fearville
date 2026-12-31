// Loki knows what every dead player really was. On the third night they choose
// one of them, or wait for the first player to die when there is nobody, and
// at dawn they become that role: its team, its ability and its win.
import type { ResolveAbilityContext } from '../engine/script.ts';
import { alignment, evil, log, nameOf, tell } from '../engine/shared.ts';
import { messageCard, playersPart, words } from '../message-card.ts';
import { characterParts } from '../rules/setup.ts';
import { enforce, hms, ok, renewClaim, roleName } from '../rules/shared.ts';
import { role, type Command, type Game, type Player } from '../types.ts';

/** The first night on which Loki takes a dead player's place. */
export const LOKI_NIGHT = 3;
/** Tables with fewer players than this have no Evil introductions. */
const INTRODUCED = 7;

/** Everyone who was dead as this night began. */
const deadTonight = (g: Game, p: Player) =>
  g.players.filter(
    (q) => q.id !== p.id && !q.departed && hms(g).nightStartDead.includes(q.id),
  );
/** Whether Loki has a dead player to choose tonight. */
export const lokiChooses = (g: Game, p: Player) =>
  g.done.includes('loki:' + p.id) ||
  (g.night >= LOKI_NIGHT &&
    !hms(g).loki?.[p.id] &&
    deadTonight(g, p).length > 0);

/** With nobody dead on their night, Loki waits for the first player to die. */
export function lokiWaits(g: Game, now: number) {
  if (g.night < LOKI_NIGHT) return;
  for (const p of g.players) {
    if (p.role !== 'loki' || !p.alive || p.departed) continue;
    if (hms(g).loki?.[p.id] || deadTonight(g, p).length) continue;
    (hms(g).loki ??= {})[p.id] = 'waits';
    log(
      g,
      `Nobody is dead: ${p.name} (Loki) becomes the role of the first player to die.`,
      now,
    );
  }
}

/** Somebody died: a waiting Loki takes on their role at the next dawn, and a
 * Loki who died themselves learns of no later death. */
export function lokiFollows(g: Game, dead: Player, now: number) {
  if (dead.role === 'loki')
    (hms(g).lokiKnew ??= {})[dead.id] = g.players
      .filter((q) => !q.alive && q.id !== dead.id)
      .map((q) => q.id);
  for (const p of g.players) {
    if (p.id === dead.id || p.role !== 'loki' || !p.alive) continue;
    if (hms(g).loki?.[p.id] !== 'waits') continue;
    hms(g).loki![p.id] = { from: dead.id, role: dead.role };
    log(
      g,
      `${p.name} (Loki) becomes the ${roleName(dead.role)} of ${dead.name} at the next dawn.`,
      now,
    );
  }
}

export function resolveLoki(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, s, fine, H, told } = context;
  enforce(
    s.nightStartDead.includes(told[0].id),
    'Choose a player who was dead at the start of the night.',
    c,
  );
  const dead = H[0];
  const landed = s.nightStartDead.includes(dead.id);
  if (fine && landed)
    (s.loki ??= {})[p.id] = { from: dead.id, role: dead.role, chosen: true };
  context.send(
    `You chose ${told[0].name}.`,
    [playersPart([told[0]], 'You chose')],
    [told[0].name, [playersPart([told[0]])]],
  );
  if (fine && landed)
    return `At dawn ${p.name} becomes the ${roleName(dead.role)} of ${dead.name}.`;
  return `Loki chose ${dead.name}. ${fine ? 'The visit went to a living player' : 'Impaired'}: nothing happens, and they choose again on the next night.`;
}

/** The changes that take effect this morning. */
export function lokiAtDawn(g: Game, now: number) {
  const s = hms(g);
  for (const [id, next] of Object.entries(s.loki ?? {})) {
    if (next === 'waits') continue;
    delete s.loki![id];
    const p = g.players.find((q) => q.id === id);
    if (p?.role !== 'loki' || p.departed) continue;
    // A choice was made in the night and stands. Following the first death is
    // still to happen now, so it needs a living Loki whose ability works.
    if (!next.chosen && !(p.alive && ok(p))) {
      if (p.alive)
        log(
          g,
          `${p.name} (Loki) was impaired: they stay Loki and choose on the next night.`,
          now,
        );
      continue;
    }
    become(g, p, next, now);
  }
}

/** Loki is this role from now on, as if it had just been dealt to them. */
function become(
  g: Game,
  p: Player,
  { from, role: id }: { from: string; role: string },
  now: number,
) {
  const s = hms(g);
  p.role = p.shown = id;
  Object.assign(p, { drunk: false, used: false, misses: 0 });
  for (const key of [
    'acts',
    'copy',
    'charge',
    'pref',
    'curse',
    'fractured',
    'fracturedNext',
  ] as const)
    delete p[key];
  renewClaim(g, p.id, id);
  // What the role learns or picks at the start of a game comes tonight.
  (s.lateStart ??= []).push(p.id);
  // The Storyteller picks whom the role is tied to.
  if (id === 'starcrossed') (s.targetsOwed ??= []).push(p.id);
  // The marks of a dead Shinigami are not theirs.
  if (
    id === 'grimreaper' &&
    !g.players.some((q) => q.id !== p.id && q.alive && q.role === id)
  ) {
    for (const q of g.players) q.marked = false;
    delete s.freeMarks;
    delete s.sentMarks;
  }
  const team =
    evil(p) && g.players.length >= INTRODUCED
      ? g.players.filter(
          (q) => q.id !== p.id && q.alive && !q.departed && evil(q),
        )
      : null;
  tellNewRole(g, p, team, now);
  for (const q of team ?? [])
    tell(
      g,
      q.id,
      `${p.name} has joined your team. They are the ${roleName(id)} now.`,
      messageCard('Your team', [
        playersPart([p], 'They have joined your team', true),
      ]),
      now,
    );
  log(
    g,
    `${p.name}: Loki → ${roleName(id)} (the role of ${nameOf(g, from)}).`,
    now,
  );
}

/** Tells a player their new role, and who else is Evil when they are to know. */
function tellNewRole(g: Game, p: Player, team: Player[] | null, now: number) {
  const others = team
    ? `\nThe Evil team: ${team.map((q) => `${q.name} (${roleName(q.role)})`).join(', ') || 'nobody else'}.`
    : '';
  tell(
    g,
    p.id,
    `Your character is now ${roleName(p.role)}. Your alignment is ${alignment(p)}.\n${role(p.role)?.description}${others}`,
    messageCard('Your new role', [
      ...characterParts(p),
      ...(team?.length ? [playersPart(team, 'The Evil team', true)] : []),
      ...(team && !team.length ? [words('The Evil team: nobody else.')] : []),
    ]),
    now,
  );
}

/**
 * The real role of every player the table knows to be dead, for Loki's own
 * page. A death of the night stands there once it is announced. It names no
 * curse, it stops growing when Loki dies, and it ends with the role.
 */
export function deadRoles(g: Game, me: Player | undefined) {
  if (me?.role !== 'loki' || me.departed) return null;
  if (g.phase === 'lobby' || g.phase === 'ended') return null;
  const knew = me.alive ? null : (g.hms?.lokiKnew?.[me.id] ?? []);
  return g.players
    .filter((q) => q.id !== me.id && !q.publicAlive && !q.departed)
    .filter((q) => !knew || knew.includes(q.id))
    .sort((a, b) => a.seat - b.seat)
    .map((q) => ({ player: q.id, name: q.name, role: q.role }));
}
