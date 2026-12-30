// What a viewer is offered and shown of the declarations anybody may make by
// day (rules/claims.ts). A player's part is worked out from what the whole
// table knows: it is the same whatever their role.
import type { Actor, Control, Game, Option } from '../types.ts';
import { nameOf, person } from '../engine/shared.ts';
import { rulesFor } from '../engine/script.ts';
import {
  claimableRoles,
  claimReason,
  claimRule,
  claimTargets,
  claimWords,
  judgeClaim,
} from '../rules/claims.ts';
import { pendingDeath } from '../rules/night.ts';
import { isDay, roleName } from '../rules/identity.ts';
import { waitingClaims } from '../rules/shared.ts';
import { check, overrideFields, select, type AddControl } from './fields.ts';

/** Every declaration there is, for a player: used and closed ones too, each
 * with why. */
function ownClaims(g: Game, id: string, ps: Option[], result: Control[]) {
  for (const role of claimableRoles(g)) {
    const rule = claimRule(g, role)!;
    const targets = rule.targets(g, id).map((q) => q.id);
    const options = ps.filter((o) => targets.includes(o.value));
    const reason = claimReason(g, id, role);
    result.push({
      action: rule.action,
      title: roleName(role),
      description: `${rule.does}. Everyone hears it, and only the Storyteller learns whether it is true. You can declare it once.`,
      fields: [
        select(
          'target',
          rule.one ? 'About to be executed' : 'Player',
          options,
          rule.one ? options[0]?.value : '',
          true,
        ),
        { ...check('confirm', 'Declare it to everyone'), required: true },
      ],
      danger: true,
      claim: { role, does: rule.does },
      ...(reason && { reason }),
    });
  }
}
const outcome = select('outcome', 'Outcome', [
  { value: '', label: 'Use suggested result' },
  { value: 'works', label: 'It works (override if needed)' },
  { value: 'nothing', label: 'Nothing happens (override if needed)' },
]);
/** The Storyteller rules on the declaration made first, and with none waiting
 * may declare for any player. */
function hostClaims(g: Game, ps: Option[], add: AddControl, result: Control[]) {
  const claim = waitingClaims(g)[0];
  if (claim) {
    const { text, result: follows } = judgeClaim(g, claim);
    const target = person(g, claim.target);
    const kills = claimRule(g, claim.role)?.what === 'kill';
    const guardian = kills ? rulesFor(g).guardian?.(g, target) : undefined;
    add(
      'ruleClaim',
      `Rule on ${nameOf(g, claim.player)}’s declaration`,
      `${nameOf(g, claim.player)} declares: ${claimWords(g, claim.role, claim.target)} ${text} ${follows}`,
      [
        { key: 'claim', label: '', type: 'hidden', value: claim.id },
        outcome,
        ...(guardian
          ? [
              check(
                'guardian',
                `${guardian.name} (Guardian) dies in ${target.name}’s place`,
                true,
              ),
            ]
          : []),
        ...overrideFields,
      ],
      true,
    );
    if (pendingDeath(g))
      result[result.length - 1].reason = 'Resolve the pending death first.';
  }
  const roles = claimableRoles(g);
  if (!roles.length) return;
  const here = (alive: boolean) =>
    ps.filter((o) =>
      g.players.some(
        (q) =>
          q.id === o.value && !q.departed && (alive ? q.publicAlive : true),
      ),
    );
  add(
    'recordClaim',
    'Declare for a player',
    'Any player can declare any of these, true or not. Everyone hears it in the player’s name, and it counts as their own.',
    [
      select('player', 'Who declares', here(false), '', true),
      select(
        'role',
        'What they declare',
        roles.map((id) => ({
          value: id,
          label: `${roleName(id)}: ${claimRule(g, id)!.does}`,
        })),
        roles.length === 1 ? roles[0] : '',
        true,
      ),
      select('target', 'Whom they name', here(true), '', true),
      outcome,
      ...overrideFields,
    ],
    true,
  );
  const first = claim
    ? 'Rule on the waiting declaration first.'
    : pendingDeath(g) && 'Resolve the pending death first.';
  if (first) result[result.length - 1].reason = first;
}
export function claimControls(
  g: Game,
  a: Actor,
  ps: Option[],
  add: AddControl,
  result: Control[],
) {
  if (!isDay(g)) return;
  if (a.host) hostClaims(g, ps, add, result);
  else if (g.players.some((p) => p.id === a.id && !p.departed))
    ownClaims(g, a.id, ps, result);
}
/** The declaration the Storyteller rules on next: what was said, whether it
 * is true and what follows. The Storyteller's view alone has this field. */
export function waitingClaimView(g: Game) {
  const claim = waitingClaims(g)[0];
  if (!claim || !claimRule(g, claim.role)) return null;
  const { verdict, text, result } = judgeClaim(g, claim);
  return {
    id: claim.id,
    player: claim.player,
    said: `${nameOf(g, claim.player)} declares: “${claimWords(g, claim.role, claim.target)}”`,
    verdict,
    text,
    result,
    /** How many wait, this one included. */
    count: waitingClaims(g).length,
  };
}

/**
 * What the Storyteller needs to declare for any player: for each declaration,
 * whether each player's would be true, and what each target would lead to. The
 * list is the one every player has. In the Storyteller's view alone, by day.
 */
export function claimDesk(g: Game) {
  if (!isDay(g) || g.director) return null;
  return claimableRoles(g).map((role) => {
    const rule = claimRule(g, role)!;
    const targets = claimTargets(g, '', role);
    return {
      role,
      title: roleName(role),
      does: rule.does,
      action: rule.action,
      /** A player may be named in their own declaration. */
      own: !!rule.one,
      players: g.players.flatMap((p) => {
        const target = targets.find((q) => rule.one || q.id !== p.id);
        if (p.departed || !target) return [];
        const claim = { id: '', player: p.id, role, target: target.id };
        const { verdict, text } = judgeClaim(g, claim);
        const reason = claimReason(g, p.id, role);
        return [{ id: p.id, verdict, text, ...(reason && { reason }) }];
      }),
      targets: targets.map((q) => {
        const guardian =
          rule.what === 'kill' ? rulesFor(g).guardian?.(g, q) : undefined;
        return {
          id: q.id,
          words: claimWords(g, role, q.id),
          result: rule.result(g, q.id),
          ...(guardian && { guardian: guardian.name }),
        };
      }),
    };
  });
}
