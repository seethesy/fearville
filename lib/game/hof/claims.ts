// The declarations of Horrors of Fearville: the Vigilante's kill and the
// Magistrate's pardon. Who may make one and whether it is true is in
// rules/claims.ts.
import type { ClaimRule } from '../engine/script.ts';
import { settleDeath } from '../engine/ruling.ts';
import { log, message, nameOf, person } from '../engine/shared.ts';
import { uuid, type Game } from '../types.ts';
import { enqueueDeath } from '../rules/night.ts';
import { hms } from '../rules/shared.ts';
import { guardianFor } from './death.ts';
import { aboutToBeExecuted } from './votes.ts';

// At a table the server runs, the day review is open for declarations only
// while its window lasts.
export const REVIEW_OVER = 'The execution review has ended.';
const reviewOver = (g: Game) =>
  g.director && g.phase === 'dayReview' && !g.deadline ? REVIEW_OVER : '';

const kill: ClaimRule = {
  action: 'vigilanteDeclare',
  what: 'kill',
  does: 'Kill a player',
  says: (target) => `I kill ${target}`,
  closed: reviewOver,
  targets: (g, by) =>
    g.players.filter((q) => q.publicAlive && !q.departed && q.id !== by),
  lost: (target) => !target.alive,
  result(g, target) {
    const victim = person(g, target);
    return `${(guardianFor(g, victim) ?? victim).name} dies.`;
  },
  works(g, claim, c, now) {
    const s = hms(g);
    const victim = person(g, claim.target);
    const death = enqueueDeath(g, victim.id, 'Vigilante', {
      ready: true,
      claim: true,
    });
    // Announced to the table once the death is public: the acting player and
    // the role they declared.
    s.declaredKill = {
      id: uuid(),
      player: claim.player,
      target: victim.id,
      named: true,
      day: g.day,
    };
    log(g, `The kill ${nameOf(g, claim.player)} declared succeeds.`, now);
    // The server settles every death in a step of its own.
    if (g.director) return `${victim.name} may die now.`;
    // The Guardian takes the place of their ward unless the Storyteller says
    // otherwise.
    const picks = { ...c, outcome: undefined, guardian: c.guardian !== false };
    return settleDeath(g, death, victim, picks, now).join(' ');
  },
};

const pardon: ClaimRule = {
  action: 'magistrateDeclare',
  what: 'pardon',
  does: 'Pardon the player about to be executed',
  says: (target) => `I pardon ${target}`,
  closed: (g) =>
    reviewOver(g) ||
    (aboutToBeExecuted(g) ? '' : 'Nobody is about to be executed.'),
  targets: (g) => g.players.filter((q) => q.id === aboutToBeExecuted(g)),
  one: true,
  result: (g, target) => `${nameOf(g, target)} is not executed today.`,
  // Nobody else is executed for the rest of the day either.
  works(g, { player, target }, _c, now) {
    hms(g).pardon = { player, target, day: g.day };
    const text = `${nameOf(g, target)} is not executed today.`;
    message(g, 'all', text, now);
    log(g, text, now, true);
    return `${text} Nobody else is executed today either.`;
  },
};

export const hofClaims = { vigilante: kill, magistrate: pardon };
