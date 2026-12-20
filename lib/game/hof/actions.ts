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
import { uuid, type Game, type Player, type Command } from '../types.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  message,
  healthy,
} from '../engine.ts';
import { hms, seats, enqueueDeath, actsAs } from '../hms.ts';
import {
  clean,
  isDay,
  enforce,
  isHofRole,
  roleName,
  running,
  isHof,
  hash,
  checkedAlignment,
  isWoken,
} from './shared.ts';
import {
  canPardon,
  aboutToBeExecuted,
  pardonWords,
  pardonWorks,
  rulePardon,
} from './votes.ts';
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
    case 'vigilanteDeclare': {
      requireThat(!actor.host, 'Use “Resolve Vigilante declaration”.');
      const me = person(g, actor.id);
      requireThat(
        actsAs(me) === 'vigilante' && (me.alive || isWoken(g, me)) && !me.used,
        'You cannot declare a kill.',
      );
      requireThat(isDay(g), 'Declarations are made during the day.');
      requireThat(!s.vigilante, 'A Vigilante declaration is already waiting.');
      const target = person(g, c.target);
      requireThat(
        target.alive && target.id !== me.id && !target.departed,
        'Choose another living player.',
      );
      requireThat(c.confirm === true, 'Confirm your declaration.');
      me.used = true;
      s.vigilante = { player: me.id, target: target.id };
      // An Amnesiac never sees their role's name, even in public text.
      const amnesiac = me.curse === 'amnesiac';
      message(
        g,
        'all',
        `${me.name}: “${amnesiac ? 'I' : 'I am the Vigilante and I'} declare that I want to kill ${target.name}.”`,
        now,
      );
      log(
        g,
        `${me.name} declares ${amnesiac ? '' : 'as the Vigilante '}against ${target.name}.`,
        now,
        true,
      );
      return 'Declaration made. The Storyteller decides what happens.';
    }
    case 'vigilante': {
      requireThat(actor.host, 'Only the Storyteller can do that.');
      requireThat(isDay(g), 'The Vigilante acts during the day.');
      const p = person(g, clean(c.player) || s.vigilante?.player);
      const target = person(g, clean(c.target) || s.vigilante?.target);
      requireThat(target.alive, 'Choose a living player.');
      const declared = s.vigilante?.player === p.id;
      if (!declared)
        enforce(
          actsAs(p) === 'vigilante' && (p.alive || isWoken(g, p)) && !p.used,
          'This player cannot use the Vigilante ability.',
          c,
        );
      const works = actsAs(p) === 'vigilante' && healthy(p);
      const outcome = clean(c.outcome) || (works ? 'kill' : 'spare');
      enforce(
        outcome === (works ? 'kill' : 'spare'),
        'This differs from the suggested outcome.',
        c,
      );
      p.used = true;
      delete s.vigilante;
      const amnesiac = p.curse === 'amnesiac';
      const who = amnesiac ? 'The' : 'The Vigilante’s';
      if (!declared)
        message(
          g,
          'all',
          `${p.name}: “${amnesiac ? 'I' : 'I am the Vigilante and I'} declare that I want to kill ${target.name}.”`,
          now,
        );
      if (outcome === 'kill') {
        enqueueDeath(g, target.id, amnesiac ? 'a declaration' : 'Vigilante', {
          ready: true,
        });
        // Announced to the table once the death is public: the acting
        // player, and the role only when the declaration named it.
        s.declaredKill = {
          id: uuid(),
          player: p.id,
          target: target.id,
          named: !amnesiac,
          day: g.day,
        };
        log(
          g,
          `${who} declaration against ${target.name} succeeds.`,
          now,
          true,
        );
        return `${target.name} may die now. Resolve the death.`;
      }
      log(
        g,
        `${who} declaration against ${target.name} has no effect.`,
        now,
        true,
      );
      message(g, 'all', `Nothing happens to ${target.name}.`, now);
      return 'No effect.';
    }
    // The Magistrate: a public pardon of the player about to be
    // executed, after a vote passes and before the execution. The
    // Storyteller rules on it like the Vigilante's declaration.
    case 'magistrateDeclare': {
      requireThat(!actor.host, 'Use “Resolve the Magistrate’s pardon”.');
      const me = person(g, actor.id);
      requireThat(canPardon(g, me), 'You cannot pardon.');
      requireThat(isDay(g), 'Pardons are made during the day.');
      const target = aboutToBeExecuted(g);
      requireThat(target, 'Nobody is about to be executed.');
      requireThat(c.confirm === true, 'Confirm your pardon.');
      me.used = true;
      s.magistrate = { player: me.id, target };
      message(g, 'all', pardonWords(me, nameOf(g, target)), now);
      log(
        g,
        `${me.name} pardons ${nameOf(g, target)}${me.curse === 'amnesiac' ? '' : ' as the Magistrate'}.`,
        now,
        true,
      );
      return 'Pardon declared. The Storyteller decides what happens.';
    }
    case 'magistrate': {
      requireThat(actor.host, 'Only the Storyteller can do that.');
      requireThat(isDay(g), 'The Magistrate pardons during the day.');
      const pending = s.magistrate;
      const p = person(g, clean(c.player) || pending?.player);
      const declared = pending?.player === p.id;
      const target = declared ? pending.target : aboutToBeExecuted(g);
      if (!declared) {
        enforce(canPardon(g, p), 'This player cannot pardon.', c);
        requireThat(target, 'Nobody is about to be executed.');
      }
      const works = pardonWorks(p);
      const outcome = clean(c.outcome) || (works ? 'pardon' : 'none');
      requireThat(
        ['pardon', 'none'].includes(outcome),
        'Choose pardon or no effect.',
      );
      enforce(
        outcome === (works ? 'pardon' : 'none'),
        'This differs from the suggested outcome.',
        c,
      );
      if (!declared) message(g, 'all', pardonWords(p, nameOf(g, target)), now);
      return rulePardon(g, p, target, outcome === 'pardon', now);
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
    // The Hag (retired, kept for saved tables) and the Vengeful curse
    // share the owed declaration in s.hag.
    case 'hagDeclare': {
      requireThat(running(g), 'The game is not running.');
      const owner = actor.host ? person(g, c.player) : person(g, actor.id);
      const vengeful = owner.curse === 'vengeful';
      requireThat(
        (owner.role === 'hag' || vengeful) && s.hag && owner.id in s.hag,
        'This player has no declaration to make.',
      );
      // Declarations are public and made by day, even one owed from an
      // earlier night's death.
      requireThat(isDay(g), 'Wait until morning to make your declaration.');
      const target = person(g, c.target);
      requireThat(
        target.alive && target.id !== owner.id && !target.departed,
        'Choose another living player.',
      );
      const working = s.hag[owner.id];
      delete s.hag[owner.id];
      delete s.owedSince?.[owner.id];
      if (vengeful) {
        message(
          g,
          'all',
          `${owner.name}: “I am Vengeful and I declare that ${target.name} will die.”`,
          now,
        );
        // A Good target dies at once; a Sinful Villager registers as Evil.
        if (checkedAlignment(g, target) === 'good') {
          enqueueDeath(g, target.id, 'Vengeful', {
            ready: true,
            night: false,
            by: 'vengeful',
          });
          log(g, `Vengeful ${owner.name} declares ${target.name}.`, now);
          return actor.host
            ? `${target.name} is Good and dies now. Resolve the death.`
            : 'Declaration made.';
        }
        log(
          g,
          `${target.name} survives ${owner.name}’s Vengeful declaration: they are not Good.`,
          now,
          true,
        );
        return actor.host
          ? `${target.name} survives: they are not Good.`
          : 'Declaration made.';
      }
      const hag = owner;
      const ready = g.phase === 'night' && g.done.includes('deaths');
      const spare = !working
        ? 'the Hag’s ability is impaired'
        : checkedAlignment(g, target) !== 'good'
          ? 'they are not Good'
          : '';
      enqueueDeath(g, target.id, 'Hag', {
        ready,
        night: true,
        by: 'hag',
        ...(spare ? { spare } : {}),
      });
      message(
        g,
        'all',
        `${hag.name}: “I am the Hag and I declare that ${target.name} will die.”`,
        now,
      );
      log(
        g,
        `Hag ${hag.name} declares ${target.name}. They may die tonight${spare ? ` (suggested: survives, ${spare})` : ''}.`,
        now,
      );
      return actor.host
        ? `${target.name} is queued to die tonight${spare ? `; suggested to survive because ${spare}` : ''}.`
        : 'Declaration made.';
    }
  }
  return null;
}
// ---------------------------------------------------------------- Gargoyle

// The Gargoyle's glimpse (role id 'sphinx'): every player's role, shown in a
// popup until the night-choice timer ends. A feared Gargoyle sees a scrambled
// glimpse. Only resolved night choices count: a Basilisk's fear (redirected
// by a Body Double or not) lands when the Storyteller resolves it, never on
// submission, so polling the glimpse can't reveal who chose what.
export function sphinxGlimpse(g: Game, me: Player | undefined, now: number) {
  if (!isHof(g) || g.phase !== 'night' || !me || me.departed) return null;
  // A Gargoyle the Medium woke gets its own timer from then.
  const woken = isWoken(g, me);
  if (me.role !== 'sphinx' || !(me.alive || woken)) return null;
  const deadline =
    (woken ? g.nightChoiceDeadlines?.['sphinx:' + me.id] : undefined) ??
    g.nightChoiceDeadline ??
    0;
  if (!g.sandbox && now >= deadline) return null;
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
    deadline: g.sandbox ? null : deadline,
    entries: ordered.map((p, i) => ({
      seat: p.seat,
      name: p.name,
      role: roleName(roles[i]),
      alive: p.publicAlive,
    })),
  };
}
