// Public declarations by day (a kill, a pardon, a shield, a supernova). Anybody may declare
// any of them, so a declaration is only what a player says they are. The
// Storyteller alone learns whether it is true: nothing a player, a public
// message, a public log line or a refusal carries may say so, neither before
// nor after the ruling. Shared by both scripts; what each role's declaration
// does is the script's own (`ScriptRules.claims`).
import { rulesFor, type ClaimRule } from '../engine/script.ts';
import {
  healthy,
  log,
  message,
  nameOf,
  person,
  requireThat,
} from '../engine/shared.ts';
import {
  scriptRoles,
  uuid,
  type Actor,
  type Claim,
  type Command,
  type Game,
  type Player,
} from '../types.ts';
import { isDay, roleName } from './identity.ts';
import { requireNoPendingDeath } from './night.ts';
import {
  clean,
  dayIsUsed,
  enforce,
  forgetClaims,
  heldBy,
  hollowCopy,
  hms,
  noteDeclaration,
  spendToday,
  usageHolder,
  waitingClaims,
} from './shared.ts';

/** The one public answer to a declaration that comes to nothing. */
export const NOTHING = 'Nothing happens.';
export const claimRule = (g: Game, role: string): ClaimRule | undefined =>
  rulesFor(g).claims?.[role];
/** The roles anybody at this table may declare: every role of its script
 * version whose ability is declared in public, in play or not. */
export const claimableRoles = (g: Game): string[] =>
  scriptRoles(g.script)
    .map((r) => r.id)
    .filter((id) => claimRule(g, id));
/** How often a player may declare the same role: as often as it may act. */
const CLAIMS_EACH = 1;
/** Whether a player has made every declaration of this role they have. Wukong
 * may gain the ability more than once, and declares it as often. */
export const hasClaimed = (g: Game, player: string, role: string) =>
  ((g.hms?.claimed?.[player]?.[role] ?? 0) >= CLAIMS_EACH &&
    !g.players.some((p) => p.id === player && isReady(g, p, role))) ||
  waitingClaims(g).some((c) => c.player === player && c.role === role);
/** Whether Wukong holds this role's ability with a use left. */
function isReady(g: Game, p: Player, role: string) {
  const held = heldBy(g, p, role);
  return !!held && !held.used;
}
/** Why this player cannot declare this role now, as their own page says it; ''
 * when they can. It is made of what the whole table knows. */
export const claimReason = (g: Game, player: string, role: string) =>
  hasClaimed(g, player, role)
    ? 'You have already declared this.'
    : claimRule(g, role)!.closed(g);
/** Whom the Storyteller may name in a player's declaration. A pardon with
 * nobody about to be executed may name anyone living, by a rules override. */
export function claimTargets(g: Game, player: string, role: string) {
  const rule = claimRule(g, role)!;
  const targets = rule.targets(g, player);
  return targets.length || !rule.one
    ? targets
    : g.players.filter((q) => q.publicAlive && !q.departed);
}

// ------------------------------------------------------------ is it true?

/** The role a player really has today: a Fractured player's is the one they
 * were given last night. */
function roleToday(g: Game, p: Player) {
  return (p.curse === 'fractured' && g.hms?.dayRoles?.[p.id]) || p.role;
}
const isTrue = (g: Game, p: Player, role: string) =>
  roleToday(g, p) === role || p.copy?.role === role || !!heldBy(g, p, role);
const canUse = (g: Game, p: Player, role: string) =>
  (p.alive || !!rulesFor(g).woken?.(g, p)) &&
  !p.departed &&
  !dayIsUsed(g, p) &&
  !usageHolder(g, p, role).used;
/** A player who could use this role's day ability now. */
export const holdsClaim = (g: Game, p: Player, role: string) =>
  isTrue(g, p, role) && canUse(g, p, role);

/** Why an ability a player uses by day does nothing, as it follows the role's
 * name; '' when it works. */
export function failsToday(g: Game, p: Player, role: string): string {
  if (roleToday(g, p) !== p.role && p.copy?.role !== role)
    return ' today, but that is not their real role';
  if (hollowCopy(p, role)) return ', gained while they were impaired';
  return heldBy(g, p, role)?.hollow ? HOLLOW : impaired(p);
}
/** How a held ability fails that Wukong gained on a visit that failed. */
const HOLLOW = ', from a visit that failed';
const impaired = (p: Player) =>
  healthy(p)
    ? ''
    : p.drunk || p.curse === 'drunk' || p.role === 'drunk'
      ? ' but is Drunk'
      : ' but is feared';
/** "Wren is the Judge", or for an ability of somebody else's "Wren has the
 * Judge’s ability". */
export const holding = (g: Game, p: Player, role: string) =>
  p.copy?.role === role || heldBy(g, p, role)
    ? `${p.name} has the ${roleName(role)}’s ability`
    : `${p.name} is the ${roleName(role)}`;
// Why a true declaration fails, as it follows the role's name; '' when it
// works.
function failure(g: Game, p: Player, claim: Claim): string {
  if (!claim.spent && !canUse(g, p, claim.role)) {
    if (p.departed) return ' but has left the table';
    return usageHolder(g, p, claim.role).used
      ? ' but has already used this ability'
      : dayIsUsed(g, p)
        ? ' but has already used an ability today'
        : ' but is dead';
  }
  // Wukong may hold it again: what counts is the one this declaration spent.
  const why =
    claim.spent && heldBy(g, p, claim.role)
      ? claim.hollow
        ? HOLLOW
        : impaired(p)
      : failsToday(g, p, claim.role);
  if (why) return why;
  const target = person(g, claim.target);
  return claimRule(g, claim.role)!.lost?.(target)
    ? `, but ${target.name} is already dead`
    : '';
}
/** What the Storyteller is told about a waiting declaration. */
export type ClaimVerdict = {
  /** `fails`: it is true, and still nothing happens. */
  verdict: 'true' | 'fails' | 'false';
  /** Whether it is true, and why it fails: "Wren is the Judge." */
  text: string;
  /** What follows, in the words of the public line. */
  result: string;
};
export function judgeClaim(g: Game, claim: Claim): ClaimVerdict {
  const p = person(g, claim.player);
  const what = holding(g, p, claim.role);
  if (!isTrue(g, p, claim.role)) {
    const real = roleToday(g, p);
    return {
      verdict: 'false',
      text: real
        ? `${p.name} is the ${roleName(real)}.`
        : `${p.name} has no role.`,
      result: NOTHING,
    };
  }
  const why = failure(g, p, claim);
  return why
    ? { verdict: 'fails', text: `${what}${why}.`, result: NOTHING }
    : {
        verdict: 'true',
        text: `${what}.`,
        result: claimRule(g, claim.role)!.result(g, claim.target, claim.player),
      };
}

// ------------------------------------------------------------ making one

/** What a declaration says out loud, after the speaker's name. */
export const claimWords = (g: Game, role: string, target: string) =>
  `I am the ${roleName(role)}, and ${claimRule(g, role)!.says(nameOf(g, target))}.`;

function countClaim(g: Game, { player, role }: Claim) {
  const own = ((hms(g).claimed ??= {})[player] ??= {});
  own[role] = (own[role] ?? 0) + 1;
}
/** Tells the whole table of a declaration and keeps it for its ruling. */
function announce(
  g: Game,
  p: Player,
  role: string,
  target: string,
  now: number,
): Claim {
  const s = hms(g);
  const claim: Claim = { id: uuid(), player: p.id, role, target };
  // A real ability is spent by its declaration, whatever comes of it.
  if (holdsClaim(g, p, role)) {
    if (heldBy(g, p, role)?.hollow) claim.hollow = true;
    spendToday(g, p, role);
    claim.spent = true;
  }
  countClaim(g, claim);
  (s.claims ??= []).push(claim);
  noteDeclaration(g, p, claimRule(g, role)!.what, target);
  const text = `${p.name} declares: ${claimWords(g, role, target)}`;
  message(g, 'all', text, now);
  log(g, text, now, true);
  return claim;
}
const DECLARED = 'Your declaration is made.';
/** A player declares a role's ability. Every check reads only what the whole
 * table knows, so a refusal says nothing about anybody's role. */
export function declareClaim(
  g: Game,
  actor: { id: string; host: boolean },
  role: string,
  c: Command,
  now: number,
): string {
  requireThat(!actor.host, 'Declarations are the players’ own.');
  requireThat(
    !clean(c.player) || clean(c.player) === actor.id,
    'You can only declare for yourself.',
  );
  const me = person(g, actor.id);
  const rule = claimRule(g, role);
  requireThat(
    rule && claimableRoles(g).includes(role),
    'Nobody can declare that at this table.',
  );
  requireThat(isDay(g), 'Declarations are made during the day.');
  requireThat(!hasClaimed(g, me.id, role), 'You have already declared that.');
  const closed = rule.closed(g);
  requireThat(!closed, closed);
  const targets = rule.targets(g, me.id);
  // Only one player can be pardoned, so an answer may leave them out.
  const asked = clean(c.target) || (rule.one ? (targets[0]?.id ?? '') : '');
  const target = targets.find((q) => q.id === asked);
  requireThat(
    target,
    rule.one
      ? 'Somebody else is about to be executed. Look again.'
      : 'Choose another living player.',
  );
  requireThat(c.confirm === true, 'Confirm your declaration.');
  announce(g, me, role, target.id, now);
  return DECLARED;
}

// ------------------------------------------------------------ the ruling

/** Rules on the declaration that has waited longest. */
export function ruleClaim(g: Game, c: Command, now: number): string {
  requireThat(isDay(g), 'Declarations are ruled on during the day.');
  const claim = waitingClaims(g)[0];
  requireThat(claim, 'No declaration is waiting.');
  requireThat(
    !clean(c.claim) || clean(c.claim) === claim.id,
    'Another declaration comes first. Rule on that one.',
  );
  requireNoPendingDeath(g);
  const rule = claimRule(g, claim.role);
  requireThat(rule, 'That declaration is not part of this script.');
  const { verdict, text, result } = judgeClaim(g, claim);
  const works = verdict === 'true';
  const outcome = clean(c.outcome) || (works ? 'works' : 'nothing');
  requireThat(
    ['works', 'nothing'].includes(outcome),
    'Choose whether the declaration works.',
  );
  enforce(
    outcome === (works ? 'works' : 'nothing'),
    'This differs from the suggested outcome.',
    c,
  );
  const target = person(g, claim.target);
  requireThat(
    outcome === 'nothing' || !rule.lost?.(target),
    `${target.name} is already dead.`,
  );
  const s = hms(g);
  s.claims = (s.claims ?? []).filter((x) => x.id !== claim.id);
  // Saved tables: a declaration kept the way it was before `claims`.
  if (claim.role === 'vigilante' || claim.role === 'magistrate')
    if (s[claim.role]) {
      delete s[claim.role];
      countClaim(g, claim);
    }
  const p = person(g, claim.player);
  // Wukong's was spent as they declared, or stays theirs for another day.
  if (isTrue(g, p, claim.role) && !heldBy(g, p, claim.role))
    usageHolder(g, p, claim.role).used = true;
  // Why is the Storyteller's alone.
  log(g, `${nameOf(g, claim.player)}’s declaration: ${text}`, now);
  if (outcome === 'nothing') {
    message(g, 'all', NOTHING, now);
    log(g, NOTHING, now, true);
    return `${text} ${NOTHING}`;
  }
  return [
    text,
    rule.works(g, claim, c, now) ||
      (works ? result : rule.result(g, target.id, claim.player)),
  ].join(' ');
}
/** Keeps one step of a command the way the recap keeps a command of its own. */
type Keep = (actor: Actor, step: Command, run: () => string) => string;
/**
 * The Storyteller declares for any player, living or dead, and rules on it in
 * the same step. It is that player's own declaration in every way: the same
 * words, the same use, and in the recap the player's step and then the
 * Storyteller's ruling, so nothing a player sees tells who entered it. Whether
 * the player holds the role is not asked: the ruling says what follows.
 */
export function recordClaim(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
  keep: Keep,
): string {
  requireThat(actor.host, 'Only the Storyteller can do that.');
  requireThat(isDay(g), 'Declarations are made during the day.');
  requireThat(
    !waitingClaims(g).length,
    'Rule on the waiting declaration first.',
  );
  requireNoPendingDeath(g);
  const role = clean(c.role);
  const rule = claimRule(g, role);
  requireThat(
    rule && claimableRoles(g).includes(role),
    'Nobody can declare that at this table.',
  );
  const p = person(g, clean(c.player));
  requireThat(!p.departed, `${p.name} has left the table.`);
  const reason = claimReason(g, p.id, role);
  enforce(!reason, reason, c);
  const targets = claimTargets(g, p.id, role);
  const asked = clean(c.target) || (targets.length === 1 ? targets[0].id : '');
  const target = targets.find((q) => q.id === asked);
  requireThat(
    target,
    rule.one && !reason
      ? 'Somebody else is about to be executed. Look again.'
      : 'Choose another living player.',
  );
  const { outcome, override, guardian } = c;
  let claim = '';
  keep(
    { id: p.id, host: false },
    { action: rule.action, target: target.id, confirm: true },
    () => {
      claim = announce(g, p, role, target.id, now).id;
      return DECLARED;
    },
  );
  const ruling = { action: 'ruleClaim', claim, outcome, override, guardian };
  return keep(actor, ruling, () => ruleClaim(g, ruling, now));
}
const OLD_RECORDS = ['vigilante', 'magistrate'];
/**
 * The command a page opened earlier means by a role's name as the action: rule
 * on that declaration while it waits, or else declare for the player.
 */
export function claimCommand(g: Game, c: Command): Command {
  if (!OLD_RECORDS.includes(c.action)) return c;
  const picked = clean(c.outcome);
  const outcome = ['works', 'kill', 'pardon'].includes(picked)
    ? 'works'
    : picked && 'nothing';
  const first = waitingClaims(g)[0];
  const player = clean(c.player);
  return first?.role === c.action && (!player || player === first.player)
    ? { ...c, outcome, action: 'ruleClaim' }
    : { ...c, outcome, action: 'recordClaim', role: c.action };
}
/** The day ends with declarations nobody ruled on: they come to nothing. */
export function dropClaims(g: Game, now: number) {
  for (let left = waitingClaims(g).length; left > 0; left--)
    message(g, 'all', NOTHING, now);
  forgetClaims(g);
}
