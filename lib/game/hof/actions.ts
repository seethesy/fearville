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
import { declare } from '../rules/vengeful.ts';
import { type Game, type Player, type Command } from '../types.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  message,
  healthy,
} from '../engine/shared.ts';
import { hms, seats, noteDeclaration, waitingClaims } from '../rules/shared.ts';
import { heldInPause } from '../rules/choice-clock.ts';
import {
  clean,
  isDay,
  isHofRole,
  roleName,
  isHof,
  hash,
  isWoken,
} from './shared.ts';
import { REVIEW_OVER } from './claims.ts';
import { declareClaim, recordClaim, ruleClaim } from '../rules/claims.ts';
// ---------------------------------------------------------------- day

// Day declarations and Storyteller rulings. Returns null when the action is
// not a Horrors of Fearville one.
export function hofAction(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
): string | null {
  const s = hms(g);
  if (
    g.director &&
    g.phase === 'dayReview' &&
    ['magistrateDeclare', 'vigilanteDeclare'].includes(c.action)
  )
    requireThat(!g.deadline || now < g.deadline, REVIEW_OVER);
  if (c.action === 'hagDeclare') return declare(g, actor, c, now);
  switch (c.action) {
    case 'bodyguardAccept':
    case 'bodyguardDecline': {
      const d = s.deathQueue.find((item) => item.id === clean(c.death));
      requireThat(
        d?.bodyguard && d.bodyguard.decision === undefined,
        'This Bodyguard offer is no longer available.',
      );
      requireThat(
        actor.host || actor.id === d.bodyguard.player,
        'Only the Bodyguard can answer this offer.',
      );
      const accepted = c.action === 'bodyguardAccept';
      d.bodyguard.decision = accepted;
      log(
        g,
        `Bodyguard ${nameOf(g, d.bodyguard.player)} ${accepted ? 'offers to die' : 'declines to die'} in ${nameOf(g, d.player)}’s place.`,
        now,
      );
      return accepted
        ? 'You offered to die in their place.'
        : 'You declined the offer.';
    }
    case 'vigilanteDeclare':
      return declareClaim(g, actor, 'vigilante', c, now);
    case 'magistrateDeclare':
      return declareClaim(g, actor, 'magistrate', c, now);
    // The Storyteller records a declaration made aloud. While that very
    // declaration waits, this rules on it, as pages opened before
    // `ruleClaim` ask for.
    case 'vigilante':
    case 'magistrate': {
      requireThat(actor.host, 'Only the Storyteller can do that.');
      const outcome = clean(c.outcome);
      const asked = {
        ...c,
        outcome: ['works', 'kill', 'pardon'].includes(outcome)
          ? 'works'
          : outcome && 'nothing',
      };
      const first = waitingClaims(g)[0];
      const player = clean(c.player);
      return first?.role === c.action && (!player || player === first.player)
        ? ruleClaim(g, asked, now)
        : recordClaim(g, c.action, asked, now);
    }
    case 'researcherDeclare': {
      const p = actor.host ? person(g, c.player) : person(g, actor.id);
      requireThat(
        p.role === 'researcher' && !p.used,
        'This player cannot make a Researcher declaration.',
      );
      requireThat(isDay(g), 'Declarations are made during the day.');
      const guesses = [1, 2, 3].map((i) => ({
        player: clean(c['player' + i]),
        role: clean(c['role' + i]),
      }));
      requireThat(
        new Set(guesses.map((x) => x.player)).size === 3 &&
          guesses.every(
            (x) =>
              isHofRole(x.role) &&
              g.players.some(
                (q) => q.id === x.player && q.alive && q.id !== p.id,
              ),
          ),
        'Name a role for three different living players.',
      );
      const correct = guesses.every((x) => person(g, x.player).role === x.role);
      p.used = true;
      (s.research ??= {})[p.id] = { guesses, correct };
      noteDeclaration(g, p, 'roles');
      message(
        g,
        'all',
        `${p.name}: “I am the Researcher and I declare that ${guesses
          .map((x) => `${nameOf(g, x.player)} is the ${roleName(x.role)}`)
          .join(', ')
          .replace(/, ([^,]*)$/, ' and $1')}.”`,
        now,
      );
      log(
        g,
        `Researcher ${p.name}’s declaration is ${correct ? 'correct' : 'wrong'} (revealed at the end of the game).`,
        now,
      );
      return actor.host
        ? `Declaration recorded: ${correct ? 'correct' : 'wrong'}. The Researcher learns the result at the end of the game.`
        : 'Declaration made. You learn the result at the end of the game.';
    }
  }
  return null;
}
// ---------------------------------------------------------------- Nightstalker

// The Nightstalker's glimpse (role id 'sphinx'): every player's role, shown in a
// popup until the night-choice timer ends. A feared Nightstalker sees a scrambled
// glimpse. Only resolved night choices count: a Basilisk's fear (redirected
// by a Body Double or not) lands when the Storyteller resolves it, never on
// submission, so polling the glimpse can't reveal who chose what.
export function sphinxGlimpse(g: Game, me: Player | undefined, now: number) {
  if (!isHof(g) || g.phase !== 'night' || !me || me.departed) return null;
  // A Nightstalker the Medium woke gets its own timer from then.
  const woken = isWoken(g, me);
  if (me.role !== 'sphinx' || !(me.alive || woken)) return null;
  const deadline =
    (woken ? g.nightChoiceDeadlines?.['sphinx:' + me.id] : undefined) ??
    g.nightChoiceDeadline ??
    0;
  const still = g.sandbox || heldInPause(g, deadline);
  if (!still && now >= deadline) return null;
  const ordered = seats(g);
  let roles = ordered.map((p) => p.role);
  if (!healthy(me)) {
    const seed = `${g.code}:${g.night}:${me.id}`;
    roles = roles
      // The seat number leads the hashed text: hash() ends on the last
      // character, so keys that differ only there sort in nearly seat order.
      .map((r, i) => ({ r, k: hash(`${i}:${seed}`) }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.r);
    // A scramble that happens to match the true order would pass for the
    // truth: rotate it so an impaired glimpse is never accurate.
    if (roles.every((r, i) => r === ordered[i].role) && new Set(roles).size > 1)
      roles = [...roles.slice(1), roles[0]];
  }
  return {
    id: `${g.night}:${me.id}`,
    night: g.night,
    deadline: still ? null : deadline,
    entries: ordered.map((p, i) => ({
      seat: p.seat,
      name: p.name,
      role: roleName(roles[i]),
      alive: p.publicAlive,
    })),
  };
}
