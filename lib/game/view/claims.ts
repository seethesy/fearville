// What a viewer is offered and shown of the declarations anybody may make by
// day (rules/claims.ts). A player's part is worked out from what the whole
// table knows: it is the same whatever their role.
import type { Actor, Control, Field, Game, Option } from '../types.ts';
import { nameOf, person } from '../engine/shared.ts';
import { rulesFor } from '../engine/script.ts';
import {
  claimableRoles,
  claimRule,
  claimWords,
  hasClaimed,
  holdsClaim,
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
    const reason = hasClaimed(g, id, role)
      ? 'You have already declared this.'
      : rule.closed(g);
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
/** The Storyteller rules on the declaration made first, or enters one that
 * a player with the role made aloud. */
function hostClaims(g: Game, ps: Option[], add: AddControl, result: Control[]) {
  const claim = waitingClaims(g)[0];
  if (claim) {
    const { text, result: outcome } = judgeClaim(g, claim);
    const target = person(g, claim.target);
    const kills = claimRule(g, claim.role)?.what === 'kill';
    const guardian = kills ? rulesFor(g).guardian?.(g, target) : undefined;
    add(
      'ruleClaim',
      `Rule on ${nameOf(g, claim.player)}’s declaration`,
      `${nameOf(g, claim.player)} declares: ${claimWords(g, claim.role, claim.target)} ${text} ${outcome}`,
      [
        { key: 'claim', label: '', type: 'hidden', value: claim.id },
        select('outcome', 'Outcome', [
          { value: '', label: 'Use suggested result' },
          { value: 'works', label: 'It works (override if needed)' },
          { value: 'nothing', label: 'Nothing happens (override if needed)' },
        ]),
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
    return;
  }
  for (const role of claimableRoles(g)) {
    const rule = claimRule(g, role)!;
    const able = g.players.filter((q) => holdsClaim(g, q, role));
    // The Divine Celestials' own declaration is made on the player's phone.
    if (!able.length || rule.action === role || rule.closed(g)) continue;
    const fields: Field[] = [
      select(
        'player',
        roleName(role),
        ps.filter((o) => able.some((q) => q.id === o.value)),
        able[0].id,
        true,
      ),
    ];
    if (!rule.one)
      fields.push(
        select(
          'target',
          'Declared player',
          ps.filter((o) =>
            g.players.some((q) => q.id === o.value && q.alive && !q.departed),
          ),
          '',
          true,
        ),
      );
    fields.push(
      select('outcome', 'Outcome', [
        { value: '', label: 'Use suggested result' },
        { value: 'works', label: 'It works (override if needed)' },
        { value: 'nothing', label: 'Nothing happens (override if needed)' },
      ]),
      ...overrideFields,
    );
    add(
      role,
      `Record a ${roleName(role)} declaration`,
      `Use when a player declares aloud. ${rule.does}. Once per game.`,
      fields,
      true,
    );
  }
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
