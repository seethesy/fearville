// Divine Celestials rules. Uses the shared queued night engine.
//
// Order of operations for any death (see resolveDeath):
//   1. Targeting: the Nightmare's redirect is applied when the ability
//      resolves, so a queued death already names the final target.
//   2. Prevention: Extra Life, then the Celestial (day only).
//   3. Death, then triggers: Priest self-revival, Celestial execution,
//      Nightmare execution, the Vengeful curse.
// Retired roles (Fateweaver, Constellation, Zealot, Moonshiner) keep their
// death handling only for tables saved mid-game.
import {
  role,
  uuid,
  type Game,
  type Player,
  type Command,
  type HmsState,
  type NightChoice,
} from '../types.ts';
import { isHof, resolveFractured, curseVisit, openRoleChoice } from '../hof.ts';
import { requireThat, person, nameOf, message } from '../engine.ts';
import {
  type Task,
  clean,
  enforce,
  roleName,
  GRANTABLE,
  COPYABLE,
  actsAs,
  team,
  TARGETING,
  astrologistOptions,
  heldMarks,
  livingNeighbors,
  seatNeighbors,
  registersEvil,
} from './shared.ts';
import { enqueueDeath, visit } from './night.ts';
import { suggestions } from './suggestions.ts';
export type ResolveAbilityContext = {
  r: string;
  hits: string[];
  s: HmsState;
  p: Player;
  fine: boolean;
  send: (text: string, minimal?: string) => void;
  H: Player[];
  told: Player[]; // the targets the player chose, before any redirect
  summary: string;
  readonly info: string;
  choice: NightChoice | undefined;
  isST: boolean;
  pass: boolean;
  once: () => void;
  holder: Player; // whose limited uses this ability spends
  count: number;
};
// Whether the Medium can give a dead Villager this role's ability tonight:
// an active night ability whose limited uses are not spent.
function grantableTonight(g: Game, target: Player, r: string) {
  return (
    GRANTABLE.includes(r) &&
    !(r === 'comet' && target.used) &&
    !(r === 'nova' && target.used) &&
    !(r === 'quasar' && (target.uses ?? 0) >= 2) &&
    !(r === 'astrologist' && g.night > 5)
  );
}
export function resolveAbility(
  g: Game,
  t: Task,
  c: Command,
  now: number,
  context: ResolveAbilityContext,
): string {
  const { r, hits, s, p, fine, send, H, told, isST, pass, once, count } =
    context;
  let summary = context.summary;

  // Horrors of Fearville abilities resolved above.
  switch (isHof(g) ? 'hof' : r) {
    case 'hof':
      break;
    case 'fractured':
      summary = resolveFractured(g, p, c, now, (text) => send(text));
      break;
    case 'stargazer': {
      // Night 1 picks the watched player; later nights learn the
      // names of tonight's (non-hidden) visitors to them.
      if (count) {
        s.stargazer[p.id] = hits[0];
        send(
          `You are watching ${H[0].name}. Each night from now on you learn who visits them.`,
          H[0].name,
        );
        summary = `Stargazer watches ${H[0].name}.`;
        break;
      }
      const watched = s.stargazer[p.id];
      if (!watched) {
        send('You are not watching anyone.', 'Nobody');
        summary = context.info;
        break;
      }
      const suggested = suggestions(g, t);
      const given = clean(c.info, 2000) || suggested;
      enforce(
        !fine || given === suggested,
        'This differs from the calculated information.',
        c,
      );
      send(
        given === 'nobody'
          ? `Nobody visited ${nameOf(g, watched)} tonight.`
          : `${nameOf(g, watched)} was visited tonight by: ${given}.`,
        given,
      );
      summary = context.info;
      break;
    }
    case 'astrologist': {
      // One in-play Villager role a night, never their own and
      // never repeated. Nothing left to show shows nothing.
      const shown = clean(c.reveal1);
      const options = astrologistOptions(g, p);
      requireThat(
        !shown || role(shown),
        'Choose a role to show, or leave it blank.',
      );
      enforce(
        !fine || (shown ? options.includes(shown) : !options.length),
        'Show a Villager role in play that is not theirs and was not shown before.',
        c,
      );
      if (shown) (s.astrologist[p.id] ??= []).push(shown);
      send(
        shown
          ? `The stars show you the ${roleName(shown)}.`
          : 'The stars show you nothing tonight.',
        shown ? roleName(shown) : 'Nothing',
      );
      summary = context.info;
      break;
    }
    case 'sunspot': {
      const target = H[0];
      // The pick is checked, not a Nightmare redirect; a neighbor who died
      // earlier tonight (the plague) still counts as picked.
      enforce(
        livingNeighbors(g, p).some((q) => q.id === told[0].id) ||
          (!told[0].alive && !s.nightStartDead.includes(told[0].id)),
        'The Sunspot visits one of their living neighbors.',
        c,
      );
      // A redirect onto anyone but a living neighbor lands, and
      // the fear fails.
      const valid = livingNeighbors(g, p).some((q) => q.id === target.id);
      if (fine && target.alive && valid) {
        // Feared tonight and tomorrow, until the next dusk.
        target.poisoned = true;
        target.poisonUntil = Math.max(target.poisonUntil ?? 0, g.night + 1);
      }
      send(`You fear ${told[0].name}.`, told[0].name);
      summary = `Sunspot fears ${target.name} tonight and tomorrow.${fine ? '' : ' Impaired: no fear.'}`;
      break;
    }
    case 'blackhole':
      if (fine) s.blackhole = { target: H[0].id, night: g.night };
      send(`You sit on ${told[0].name}.`, told[0].name);
      summary = `Black Hole sits on ${H[0].name}: Good visitors are feared tonight.${fine ? '' : ' Impaired: no effect.'}`;
      break;
    case 'illomen': {
      if (pass) {
        send('You save your curse for another night.', 'Passed');
        summary = 'Ill Omen passed.';
        break;
      }
      // Same rules as the Horrors Hexer; the curse takes hold at dawn.
      // Any player may be picked; a pending curse also blocks it,
      // and the Amnesiac is setup-only. The Ill Omen is never told.
      requireThat(
        clean(c.curse || context.choice?.pick) !== 'amnesiac',
        'The Amnesiac curse is placed only at setup.',
      );
      const v = curseVisit(g, H[0], c, context.choice, fine, 'Ill Omen');
      once();
      if (v.takes && (s.omens ?? []).some((o) => o.player === H[0].id)) {
        v.takes = false;
        v.summary = `Ill Omen visits ${H[0].name}: no effect (a curse is already pending).`;
      }
      if (v.takes)
        (s.omens ??= []).push({
          player: H[0].id,
          curse: v.curse,
          second: v.second,
        });
      send(`You curse ${told[0].name}.`, told[0].name);
      summary = v.summary + (v.takes ? ' It takes hold at dawn.' : '');
      break;
    }
    case 'guardianangel': {
      // Night 1, the Angel learns their ward's
      // role, not their name.
      const ward = g.players.find((q) => q.id === p.charge);
      const text = ward
        ? `Your ward is the ${roleName(ward.role)}. The first time they die while you are alive, they return at the next dawn.`
        : 'You have no ward.';
      send(text, ward ? roleName(ward.role) : 'None');
      summary = ward
        ? `Guardian Angel learns their ward is the ${roleName(ward.role)} (${ward.name}).`
        : text;
      break;
    }
    case 'eclipse':
      // Every night death of that player tonight is stopped.
      requireThat(told[0].id !== p.id, 'The Eclipse visits another player.');
      // Redirected onto the Eclipse, the save fails.
      if (fine && H[0].id !== p.id)
        s.eclipse = { target: H[0].id, night: g.night };
      send(`You shield ${told[0].name} tonight.`, told[0].name);
      summary = `Eclipse shields ${H[0].name} tonight.${fine ? '' : ' Impaired: no shield.'}`;
      break;
    // The Quasar, Oracle, Halo and Comet. The Storyteller may give
    // false information only when the player is impaired.
    case 'quasar':
    case 'oracle':
    case 'halo':
    case 'comet': {
      if (pass) {
        send('You save your ability for another night.', 'Passed');
        summary = `${role(r)?.name} passed.`;
        break;
      }
      const target = H[0];
      // The pick must be dead; a Nightmare redirect may still land the
      // visit on a living player, whose alignment the Oracle then reads.
      if (r === 'oracle')
        requireThat(!told[0].alive, 'The Oracle must visit a dead player.');
      // A visit redirected where the ability can't work lands, and
      // the effect fails: the Storyteller may give anything.
      const works = fine && !(r === 'oracle' && target.alive);
      if (r === 'quasar' && !isST) {
        const u = context.holder;
        requireThat((u.uses ?? 0) < 2, 'The Quasar has no checks left.');
        u.uses = (u.uses ?? 0) + 1;
      }
      if (r === 'comet') once();
      const suggested = suggestions(g, t, {
        id: '',
        target: target.id,
        target2: '',
      });
      const given = clean(c.info, 200) || suggested;
      enforce(
        !works || given === suggested,
        'This differs from the calculated information.',
        c,
      );
      const name = told[0].name;
      if (r === 'comet') {
        (s.comet ??= []).push({ player: target.id, evil: given === 'Evil' });
        send(`At dawn everyone learns whether ${name} is Evil.`, name);
        summary = `Comet reads ${target.name}: ${given}, announced at dawn.`;
        break;
      }
      const text =
        r === 'quasar'
          ? `${name} is ${given === 'Villager' ? 'a Villager' : 'not a Villager'}.`
          : r === 'oracle'
            ? `${name} is ${given}.`
            : `${given} of ${name}’s living neighbors ${given === '1' ? 'is' : 'are'} Evil.`;
      send(text, given);
      summary = text;
      break;
    }
    case 'prophet': {
      // An optional Night 1 invocation. The player's own answer
      // decides; the Storyteller records it only when there is none.
      const answer = clean(c.invoke);
      const chose = context.choice ? !context.choice.pass : undefined;
      const invoked = answer ? answer === 'yes' : !!chose;
      enforce(
        chose === undefined || invoked === chose,
        chose
          ? 'The Prophet invoked the prophecy.'
          : 'The Prophet chose not to invoke the prophecy.',
        c,
      );
      if (!invoked) {
        send('You keep your prophecy to yourself.', 'Not invoked');
        summary = 'The Prophet did not invoke the prophecy.';
        break;
      }
      once();
      const suggested = suggestions(g, t);
      const given = clean(c.info, 2000) || suggested;
      enforce(
        !fine || given === suggested,
        'This differs from the calculated information.',
        c,
      );
      let cost = ' Impaired: no cost is scheduled.';
      if (fine && !isST) {
        const near = clean(c.neighbor);
        const neighbors = livingNeighbors(g, p);
        requireThat(
          near ? neighbors.some((q) => q.id === near) : !neighbors.length,
          'Choose one of the Prophet’s living neighbors.',
        );
        s.prophecy = {
          night: g.night + 1,
          players: [p.id, near].filter(Boolean),
        };
        cost = ` On Night ${g.night + 1}, ${[p.id, near]
          .filter(Boolean)
          .map((id) => nameOf(g, id))
          .join(' and ')} face death.`;
      }
      send(`Haunt and Horror characters in play: ${given}.`, given);
      summary = `The Prophet invokes the prophecy: ${given}.${cost}`;
      break;
    }
    case 'asterism': {
      // The Plus Constellation. The Storyteller picks three other
      // players; exactly one registers as Evil unless the player is impaired.
      const picks = [c.star1, c.star2, c.star3].map((x) => clean(x));
      requireThat(
        picks.every(
          (id) => id && id !== p.id && g.players.some((q) => q.id === id),
        ) && new Set(picks).size === 3,
        'Choose three different players other than the Constellation.',
      );
      const evil = picks.filter((id) => registersEvil(g, person(g, id))).length;
      enforce(
        !fine || evil === 1,
        'Exactly one of the three must register as Evil.',
        c,
      );
      const names = picks.map((id) => nameOf(g, id));
      send(
        `Exactly one of ${names[0]}, ${names[1]} and ${names[2]} is Evil.`,
        names.join(', '),
      );
      summary = `Constellation learns ${names.join(', ')} (${evil} registering Evil).`;
      break;
    }
    case 'nova': {
      // Like the Prophet, the player's answer decides. The use is
      // spent even when impaired; the save covers the adjacent seats only.
      const answer = clean(c.invoke);
      const chose = context.choice ? !context.choice.pass : undefined;
      const invoked = answer ? answer === 'yes' : !!chose;
      enforce(
        chose === undefined || invoked === chose,
        chose ? 'The Nova used their light.' : 'The Nova passed.',
        c,
      );
      if (!invoked) {
        send('You save your light for another night.', 'Passed');
        summary = 'Nova passed.';
        break;
      }
      once();
      const near = seatNeighbors(g, p).filter((q) => q.alive && q.id !== p.id);
      if (fine) s.nova = { players: near.map((q) => q.id), night: g.night };
      send('You shine on your neighbors tonight.', 'Used');
      summary = `Nova saves ${near.map((q) => q.name).join(' and ') || 'nobody'} tonight.${fine ? '' : ' Impaired: no save.'}`;
      break;
    }
    case 'astronaut':
    case 'insomniac': {
      const suggested = suggestions(g, t, {
        id: '',
        target: hits[0] ?? '',
        target2: '',
      });
      const given = clean(c.info, 2000) || suggested;
      enforce(
        !fine || !clean(c.info, 2000) || given === suggested,
        'This differs from the calculated information.',
        c,
      );
      const text =
        r === 'astronaut'
          ? given === 'none'
            ? 'There is no Evil player near you.'
            : `The nearest Evil player is ${given} seat${given === '1' ? '' : 's'} away.`
          : given;
      const minimal =
        r === 'insomniac'
          ? given
              .replace(/^Visited by: /, '')
              .replace(/\. Neighbors who visited someone: /, '\n')
              .replace(/\.$/, '')
          : given;
      send(text, minimal);
      summary = text;
      break;
    }
    case 'medium': {
      // Once per game, a dead Villager. The use is spent on
      // submission; anything else (a Haunt, the Horror, a Nightmare redirect
      // onto the living) reaches nobody.
      if (pass) {
        send('You save your ability for another night.', 'Passed');
        summary = 'Medium passed.';
        break;
      }
      const target = H[0];
      enforce(
        s.nightStartDead.includes(told[0].id),
        'The Medium must choose a player who was dead at the start of the night.',
        c,
      );
      once();
      const landed =
        s.nightStartDead.includes(target.id) &&
        team(target.role) === 'townsfolk';
      if (fine && landed) {
        // A Fractured Villager's roles both count: the Storyteller tells
        // them tonight's role first, and that role's choice opens then.
        const fractured = target.curse === 'fractured' && !!target.fractured;
        const roles = fractured
          ? [target.role, target.fractured!]
          : [actsAs(target)];
        const can = roles.some((r2) => grantableTonight(g, target, r2));
        if (can) {
          s.medium = { medium: p.id, target: target.id, night: g.night };
          // A role with a night choice opens it now, with its own timer; it
          // resolves in that role's slot later tonight.
          if (!fractured) openRoleChoice(g, target, roles[0], now);
        }
        if (!isST)
          s.channel = { id: uuid(), a: p.id, b: target.id, night: g.night };
        message(
          g,
          target.id,
          `The Medium has reached you. ${can ? 'You may use your night ability tonight.' : 'Your ability cannot be used tonight.'} You can talk privately with them until dawn.`,
          now,
        );
        send(
          `You have reached ${target.name}. You can talk privately until dawn.`,
          target.name,
        );
        summary = `Medium reaches ${target.name}${can ? ', who may use their night ability tonight' : ', whose ability can’t be used tonight'}.`;
      } else {
        send(`You reach out to ${told[0].name}…`, told[0].name);
        summary = `Medium chose ${target.name}: ${!fine ? 'impaired, so' : landed ? '' : s.nightStartDead.includes(target.id) ? 'not a Villager, so' : 'the Nightmare sent the visit to a living player, so'} no channel or ability. The use is spent.`;
      }
      break;
    }
    case 'gravedigger':
    case 'priest':
    case 'necromancer': {
      if (pass) {
        send('You did not use your ability tonight.', 'Passed');
        summary = `${role(r)?.name} passed.`;
        break;
      }
      const target = H[0];
      enforce(
        s.nightStartDead.includes(told[0].id),
        'Choose a player who was dead at the start of the night.',
        c,
      );
      // The use is spent on submission. The Priest restores a dead
      // Villager and the Necromancer a dead Haunt, each as themselves; the
      // Gravedigger adopts a dead Villager's eligible ability. Any other
      // landing (a Nightmare redirect included) does nothing.
      once();
      const dead = s.nightStartDead.includes(target.id);
      const want = r === 'necromancer' ? 'minion' : 'townsfolk';
      const landed =
        dead &&
        team(target.role) === want &&
        target.id !== p.id &&
        (r !== 'gravedigger' || COPYABLE.includes(target.role));
      if (fine && landed) {
        s.dawnChanges.push({
          id: uuid(),
          kind: r === 'gravedigger' ? 'copy' : 'revive',
          player: r === 'gravedigger' ? p.id : target.id,
          role: target.role,
          by: p.id,
          ...(r === 'gravedigger' ? { from: target.id } : {}),
        });
        summary =
          r === 'gravedigger'
            ? `At dawn ${p.name} adopts the ${roleName(target.role)} ability of ${target.name}.`
            : `At dawn ${target.name} returns as the ${roleName(target.role)}.`;
      } else
        summary = `${role(r)?.name} chose ${target.name}. ${
          !fine
            ? 'Impaired'
            : !dead
              ? 'The Nightmare sent the visit to a living player'
              : r === 'gravedigger' && team(target.role) === 'townsfolk'
                ? `The ${roleName(target.role)} ability can’t be adopted`
                : `Not a dead ${want === 'minion' ? 'Haunt' : 'Villager'}`
        }: nothing happens. The use is spent.`;
      send(`You chose ${told[0].name}.`, told[0].name);
      break;
    }
    case 'miasma':
      if (fine) s.infected = { target: H[0].id, by: p.id, night: g.night };
      send(`You infect ${told[0].name}.`);
      summary = `Miasma infects ${H[0].name}.${fine ? '' : ' Impaired: no plague.'}`;
      break;
    case 'grimreaper':
      // At most 3 marks; tonight's mark takes effect at dawn.
      requireThat(heldMarks(g) < 3, 'The Grim Reaper already holds 3 marks.');
      if (fine) (s.pendingMarks ??= []).push(H[0].id);
      send(`You mark ${told[0].name}.`);
      summary = `Grim Reaper marks ${H[0].name} from dawn.${fine ? '' : ' Impaired: no mark.'}`;
      break;
    case 'supernova': {
      // One kill a night from Night 2; a second kill once per
      // game, spent on submission even when feared.
      requireThat(
        H.length < 2 || !p.used,
        'The Supernova’s second kill is already spent.',
      );
      if (H.length > 1) p.used = true;
      H.forEach((q) => enqueueDeath(g, q.id, 'Supernova', { impaired: !fine }));
      send(`You choose ${told.map((q) => q.name).join(', ')}.`);
      summary = `Supernova chooses ${H.map((q) => q.name).join(', ')}${H.length > 1 ? ' (the once-per-game second kill)' : ''}. Deaths resolve after the Insomniac.`;
      break;
    }
    case 'werewolf': {
      if (!count) {
        const step = g.night % 3;
        send(`You prepare for the full moon (${step}/2).`);
        summary = `Werewolf prepares (${step}/2).`;
        break;
      }
      H.forEach((q) => enqueueDeath(g, q.id, 'Werewolf', { impaired: !fine }));
      send(`You choose ${told.map((q) => q.name).join(', ')}.`);
      summary = `Werewolf chooses ${H.map((q) => q.name).join(', ')}. Deaths resolve after the Insomniac.`;
      break;
    }
    case 'dreameater': {
      // One guess per night, actual role only; misses count only
      // when the ability works and the third one kills the Dreameater.
      const pl = clean(c.g1player);
      const ro = clean(c.g1role);
      requireThat(
        (!pl && !ro) ||
          (Boolean(pl && ro) &&
            g.players.some((q) => q.id === pl) &&
            Boolean(role(ro))),
        'Each guess needs a player and a character.',
      );
      if (!pl || !ro) {
        send('You make no guess tonight.');
        summary = 'Dreameater made no guess.';
        break;
      }
      const right = person(g, pl).role === ro;
      // The guess is a visit, impaired or not, like every visiting role's:
      // the Insomniac and the Stargazer see it.
      visit(g, p.id, pl, 'dreameater');
      if (fine) {
        const holder = isST ? null : p;
        if (right) {
          enqueueDeath(g, pl, 'Dreameater');
          summary = `Dreameater guesses ${nameOf(g, pl)} correctly.`;
        } else {
          const misses = (holder?.misses ?? 0) + 1;
          if (holder) holder.misses = misses;
          if (misses >= 3 && holder) {
            enqueueDeath(g, holder.id, 'Dreameater’s third wrong guess', {
              certain: true,
            });
            summary = `Dreameater reaches ${misses} wrong guesses and dies.`;
          } else
            summary = `Dreameater guesses ${nameOf(g, pl)} wrong (${misses} total).`;
        }
      } else summary = 'Dreameater is impaired: the guess has no effect.';
      send('Your guess is recorded.');
      break;
    }
    case 'nightmare': {
      // The executed Nightmare's own slot.
      const n = s.nightmare!;
      if (n.bound) {
        if (pass) {
          send('You keep your redirect for a later night.', 'Passed');
          summary = 'Nightmare keeps the redirect.';
          break;
        }
        n.used = true;
        s.nightmareRedirectTarget = H[0].id;
        s.nightmareRedirectNight = g.night;
        // Which of a Werewolf's visits moves (1-based).
        const slot = Number(clean(c.pick)) || 1;
        if (slot > 1) s.nightmareRedirectSlot = slot;
        else delete s.nightmareRedirectSlot;
        send(
          `Tonight ${nameOf(g, n.bound)}’s ${slot > 1 ? ['', '', 'second ', 'third '][slot] : ''}visit goes to ${H[0].name}.`,
          H[0].name,
        );
        summary = `Nightmare sends ${nameOf(g, n.bound)}’s visit to ${H[0].name} tonight.`;
        break;
      }
      const target = H[0];
      // The Nightmare acts from Night 2, when the Stargazer only learns.
      const picks = actsAs(target);
      if (!TARGETING.includes(picks) || picks === 'stargazer') {
        send(
          `${target.name} has no night ability that picks players. Pick again next night.`,
          'No',
        );
        summary = `Nightmare visits ${target.name}, who doesn’t pick players at night.`;
        break;
      }
      n.bound = target.id;
      n.night = g.night;
      send(
        `${target.name} is the ${roleName(actsAs(target))}. Once, on a later night, you may send their visit to a player you choose.`,
        roleName(actsAs(target)),
      );
      for (const q of g.players.filter(
        (x) => x.alive && !x.departed && team(x.role) === 'demon',
      ))
        message(
          g,
          q.id,
          `The Nightmare haunts ${target.name}, the ${roleName(actsAs(target))}.`,
          now,
        );
      summary = `Nightmare haunts ${target.name} (${roleName(actsAs(target))}).`;
      break;
    }
    default:
      summary = clean(c.info, 2000) || 'Recorded.';
      if (clean(c.info, 2000)) send(summary);
  }
  return summary;
}
