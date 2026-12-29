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
  curseDef,
  role,
  scriptRoles,
  uuid,
  type Game,
  type Player,
  type Command,
} from '../types.ts';
import {
  resolveFractured,
  curseVisit,
  giveNextRole,
  openRoleChoice,
} from '../rules/curses.ts';
import type { ResolveAbilityContext } from '../engine/script.ts';
import { requireThat, person, nameOf, tell } from '../engine/shared.ts';
import {
  type Task,
  ST,
  hms,
  hofActs,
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
} from '../rules/shared.ts';
import { enqueueDeath, visit } from '../rules/night.ts';
import { requireSettled, settledAnswer } from '../rules/answers.ts';
import { suggestions } from './suggestions.ts';
import {
  answerPart,
  messageCard,
  namesAnswer,
  playersPart,
  roleAnswer,
  rolesAnswer,
  seated,
  words,
} from '../message-card.ts';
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
/** Tells the player whom they picked: "You fear Ana." */
function sendPick(context: ResolveAbilityContext, act: string, end = '.') {
  const picked = context.told[0];
  context.send(
    `${act} ${picked.name}${end}`,
    [playersPart([picked], act)],
    [picked.name, [playersPart([picked])]],
  );
}
/** Tells the player something about no one in particular. */
function sendWords(
  context: ResolveAbilityContext,
  text: string,
  raw = 'Passed',
) {
  context.send(text, [words(text)], [raw, [answerPart(raw)]]);
}
const DIFFERS = 'This differs from the calculated information.';
// Night 1 picks the watched player; later nights learn the names of
// tonight's (non-hidden) visitors to them.
function resolveStargazer(
  g: Game,
  t: Task,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { hits, s, p, fine, send, H, count } = context;
  if (count) {
    s.stargazer[p.id] = hits[0];
    send(
      `You are watching ${H[0].name}. Each night from now on you learn who visits them.`,
      [
        playersPart([H[0]], 'You are watching'),
        words('Each night from now on you learn who visits them.'),
      ],
      [H[0].name, [playersPart([H[0]])]],
    );
    return `Stargazer watches ${H[0].name}.`;
  }
  const watched = s.stargazer[p.id];
  if (!watched) {
    send(
      'You are not watching anyone.',
      [words('You are not watching anyone.')],
      ['Nobody', [answerPart('Nobody')]],
    );
    return context.info;
  }
  const suggested = suggestions(g, t);
  const given = settledAnswer(g, p, fine, c, {
    truth: suggested,
    differs: DIFFERS,
  });
  context.came?.({
    to: [watched],
    answer: given === 'nobody' ? 'No visitors' : `Visited by ${given}`,
    untrue: given !== suggested,
  });
  send(
    given === 'nobody'
      ? `Nobody visited ${nameOf(g, watched)} tonight.`
      : `${nameOf(g, watched)} was visited tonight by: ${given}.`,
    [
      playersPart(seated(g, watched)),
      namesAnswer(g, given, 'Visited tonight by'),
    ],
    [given, [namesAnswer(g, given)]],
  );
  return context.info;
}
// One in-play Villager role a night, never their own and never repeated.
// Nothing left to show shows nothing.
function resolveAstrologist(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { s, p, fine, send } = context;
  // "none" says outright that the stars show nothing.
  const picked = clean(c.reveal1);
  requireSettled(g, p, fine, picked);
  const shown = picked === 'none' ? '' : picked;
  const options = astrologistOptions(g, p);
  requireThat(
    !shown || role(shown),
    'Choose a role to show, or leave it blank.',
  );
  const holds = shown ? options.includes(shown) : !options.length;
  enforce(
    !fine || holds,
    'Show a Villager role in play that is not theirs and was not shown before.',
    c,
  );
  context.came?.({
    answer: shown ? roleName(shown) : 'Nothing',
    untrue: !holds,
  });
  if (shown) (s.astrologist[p.id] ??= []).push(shown);
  send(
    shown
      ? `The stars show you the ${roleName(shown)}.`
      : 'The stars show you nothing tonight.',
    [
      shown
        ? roleAnswer(shown, 'The stars show you')
        : answerPart('Nothing', 'The stars show you'),
    ],
    shown
      ? [roleName(shown), [roleAnswer(shown)]]
      : ['Nothing', [answerPart('Nothing')]],
  );
  return context.info;
}
function resolveSunspot(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { s, p, fine, H, told } = context;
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
  sendPick(context, 'You fear');
  return `Sunspot fears ${target.name} tonight and tomorrow.${fine ? '' : ' Impaired: no fear.'}`;
}
function resolveBlackHole(g: Game, context: ResolveAbilityContext): string {
  const { s, fine, H } = context;
  if (fine) s.blackhole = { target: H[0].id, night: g.night };
  sendPick(context, 'You sit on');
  return `Black Hole sits on ${H[0].name}: Good visitors are feared tonight.${fine ? '' : ' Impaired: no effect.'}`;
}
function resolveIllOmen(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { s, fine, H, pass, once } = context;
  if (pass) {
    sendWords(context, 'You save your curse for another night.');
    return 'Ill Omen passed.';
  }
  // Same rules as the Horrors Voodoo Doctor; the curse takes hold at dawn.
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
  context.came?.({ answer: curseDef(v.curse)?.name ?? v.curse });
  sendPick(context, 'You curse');
  return v.summary + (v.takes ? ' It takes hold at dawn.' : '');
}
// Night 1, the Angel learns their ward's role, not their name. An Angel whose
// ability fails may be told another Villager role.
function resolveGuardianAngel(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, fine, send } = context;
  const ward = g.players.find((q) => q.id === p.charge);
  if (!ward) {
    context.came?.({ answer: 'No ward' });
    sendWords(context, 'You have no ward.', 'None');
    return 'You have no ward.';
  }
  const picked = clean(c.reveal);
  requireSettled(g, p, fine, picked);
  const shown = picked || ward.role;
  requireThat(
    team(shown) === 'townsfolk',
    'Choose a Villager role for the ward.',
  );
  enforce(
    !fine || shown === ward.role,
    `The ward is the ${roleName(ward.role)}.`,
    c,
  );
  context.came?.({ answer: roleName(shown), untrue: shown !== ward.role });
  send(
    `Your ward is the ${roleName(shown)}. The first time they die while you are alive, they return at the next dawn.`,
    [
      roleAnswer(shown, 'Your ward'),
      words(
        'The first time they die while you are alive, they return at the next dawn.',
      ),
    ],
    [roleName(shown), [roleAnswer(shown)]],
  );
  return `Guardian Angel learns their ward is the ${roleName(shown)} (${ward.name}).`;
}
// Every night death of that player tonight is stopped.
function resolveEclipse(g: Game, context: ResolveAbilityContext): string {
  const { s, p, fine, send, H, told } = context;
  requireThat(told[0].id !== p.id, 'The Eclipse visits another player.');
  // Redirected onto the Eclipse, the save fails.
  if (fine && H[0].id !== p.id) s.eclipse = { target: H[0].id, night: g.night };
  send(
    `You shield ${told[0].name} tonight.`,
    [playersPart([told[0]], 'You shield tonight')],
    [told[0].name, [playersPart([told[0]])]],
  );
  return `Eclipse shields ${H[0].name} tonight.${fine ? '' : ' Impaired: no shield.'}`;
}
// The Quasar, Oracle, Halo and Comet read the player they visit. The
// Storyteller may give false information only when the player is impaired.
function resolveReading(
  g: Game,
  t: Task,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { r, s, p, fine, send, H, told, isST, pass, once } = context;
  if (pass) {
    sendWords(context, 'You save your ability for another night.');
    return `${role(r)?.name} passed.`;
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
  const given = settledAnswer(g, p, fine, c, {
    truth: suggested,
    differs: DIFFERS,
    open: !works,
  });
  context.came?.({
    answer:
      r === 'halo'
        ? `${given} Evil neighbor${given === '1' ? '' : 's'}`
        : given.replace(/^not/, 'Not'),
    untrue: given !== suggested,
  });
  const name = told[0].name;
  if (r === 'comet') {
    (s.comet ??= []).push({ player: target.id, evil: given === 'Evil' });
    send(
      `At dawn everyone learns whether ${name} is Evil.`,
      [
        playersPart([told[0]]),
        words('At dawn everyone learns whether they are Evil.'),
      ],
      [name, [playersPart([told[0]])]],
    );
    return `Comet reads ${target.name}: ${given}, announced at dawn.`;
  }
  const text =
    r === 'quasar'
      ? `${name} is ${given === 'Villager' ? 'a Villager' : 'not a Villager'}.`
      : r === 'oracle'
        ? `${name} is ${given}.`
        : `${given} of ${name}’s living neighbors ${given === '1' ? 'is' : 'are'} Evil.`;
  const answer =
    r === 'quasar'
      ? answerPart(given === 'Villager' ? 'A Villager' : given)
      : r === 'oracle'
        ? answerPart(given)
        : answerPart(given, 'Evil living neighbors');
  send(text, [playersPart([told[0]]), answer], [given, [answerPart(given)]]);
  return text;
}
// An optional Night 1 invocation. The player's own answer decides; the
// Storyteller records it only when there is none.
function resolveProphet(
  g: Game,
  t: Task,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { s, p, fine, send, isST, once } = context;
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
    context.came?.({ answer: 'Not invoked' });
    sendWords(context, 'You keep your prophecy to yourself.', 'Not invoked');
    return 'The Prophet did not invoke the prophecy.';
  }
  once();
  const suggested = suggestions(g, t);
  const given = settledAnswer(g, p, fine, c, {
    truth: suggested,
    differs: DIFFERS,
  });
  context.came?.({
    answer: given === 'none' ? 'No characters' : given,
    untrue: given !== suggested,
  });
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
  const roles = scriptRoles(g.script);
  send(
    `Haunt and Horror characters in play: ${given}.`,
    [rolesAnswer(given, roles, 'Haunt and Horror characters in play')],
    [given, [rolesAnswer(given, roles)]],
  );
  return `The Prophet invokes the prophecy: ${given}.${cost}`;
}
// The Plus Constellation. The Storyteller picks three other players; exactly
// one registers as Evil unless the player is impaired.
function resolveAsterism(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, fine, send } = context;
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
  context.came?.({ to: picks, untrue: evil !== 1 });
  send(
    `Exactly one of ${names[0]}, ${names[1]} and ${names[2]} is Evil.`,
    [
      playersPart(picks.map((id) => person(g, id))),
      words('Exactly one of them is Evil.'),
    ],
    [names.join(', '), [playersPart(picks.map((id) => person(g, id)))]],
  );
  return `Constellation learns ${names.join(', ')} (${evil} registering Evil).`;
}
// Like the Prophet, the player's answer decides. The use is spent even when
// impaired; the save covers the adjacent seats only.
function resolveNova(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { s, p, fine, once } = context;
  const answer = clean(c.invoke);
  const chose = context.choice ? !context.choice.pass : undefined;
  const invoked = answer ? answer === 'yes' : !!chose;
  enforce(
    chose === undefined || invoked === chose,
    chose ? 'The Nova used their light.' : 'The Nova passed.',
    c,
  );
  context.came?.({ answer: invoked ? 'Used' : 'Not used' });
  if (!invoked) {
    sendWords(context, 'You save your light for another night.');
    return 'Nova passed.';
  }
  once();
  const near = seatNeighbors(g, p).filter((q) => q.alive && q.id !== p.id);
  if (fine) s.nova = { players: near.map((q) => q.id), night: g.night };
  sendWords(context, 'You shine on your neighbors tonight.', 'Used');
  return `Nova saves ${near.map((q) => q.name).join(' and ') || 'nobody'} tonight.${fine ? '' : ' Impaired: no save.'}`;
}
/** The Insomniac's report as a card, or as answers alone. Wording that isn't
 * the usual report is shown as it stands. */
function visitReport(g: Game, given: string, labels: boolean) {
  const found =
    /^Visited by: (.*)\. Neighbors who visited someone: ([^.]*)\.?$/.exec(
      given,
    );
  if (!found) return [words(given)];
  return [
    namesAnswer(g, found[1], labels ? 'Visited by' : undefined),
    answerPart(found[2], labels ? 'Neighbors who visited someone' : undefined),
  ];
}
// The Astronaut and Insomniac learn something without visiting anyone.
function resolveNightReport(
  g: Game,
  t: Task,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { r, p, hits, fine, send } = context;
  const suggested = suggestions(g, t, {
    id: '',
    target: hits[0] ?? '',
    target2: '',
  });
  const given = settledAnswer(g, p, fine, c, {
    truth: suggested,
    differs: DIFFERS,
  });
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
  context.came?.({
    answer:
      r === 'astronaut'
        ? given === 'none'
          ? 'No Evil player'
          : `${given} seat${given === '1' ? '' : 's'} away`
        : minimal.replace('\n', ' · neighbors out: '),
    untrue: given !== suggested,
  });
  const seatsAway = `${given} seat${given === '1' ? '' : 's'} away`;
  send(
    text,
    r === 'astronaut'
      ? [
          answerPart(
            given === 'none' ? 'None near you' : seatsAway,
            'The nearest Evil player',
          ),
        ]
      : visitReport(g, given, true),
    [
      minimal,
      r === 'astronaut' ? [answerPart(given)] : visitReport(g, given, false),
    ],
  );
  return text;
}
/** Whether a Medium's visit to this player reaches them: a dead Villager. */
export const mediumLands = (g: Game, target: Player) =>
  hms(g).nightStartDead.includes(target.id) &&
  team(target.role) === 'townsfolk';
/** Whether this Medium has already reached somebody tonight. */
export const reachedTonight = (g: Game, medium: Player) =>
  g.hms?.channel?.night === g.night && g.hms.channel.a === medium.id;
/**
 * The Medium reaches a dead Villager: a private chat until dawn, and tonight
 * their night ability, which resolves in its own slot. A Fractured player is
 * told tonight's role with it. `deadline` is when a choice of theirs closes,
 * for one that still opens.
 */
export function reach(
  g: Game,
  medium: Player,
  target: Player,
  now: number,
  deadline?: number,
) {
  const s = hms(g);
  const fractured = target.curse === 'fractured' && !!target.fractured;
  // A Fractured Villager's roles both count.
  const roles = fractured ? [target.role, target.fractured!] : [actsAs(target)];
  const can = roles.some((r) => grantableTonight(g, target, r));
  delete s.medium;
  if (can) s.medium = { medium: medium.id, target: target.id, night: g.night };
  if (medium.id !== ST)
    s.channel = { id: uuid(), a: medium.id, b: target.id, night: g.night };
  const reached = `${can ? 'You may use your night ability tonight.' : 'Your ability cannot be used tonight.'} You can talk privately with them until dawn.`;
  tell(
    g,
    target.id,
    `The Medium has reached you. ${reached}`,
    messageCard('The Medium has reached you', [words(reached)]),
    now,
  );
  if (!can) return;
  giveNextRole(g, target, now);
  const r = hofActs(target);
  if (r) openRoleChoice(g, target, r, now, deadline);
}
// Once per game, a dead Villager. The use is spent on submission; anything
// else (a Haunt, the Horror, a Nightmare redirect onto the living) reaches
// nobody.
function resolveMedium(
  g: Game,
  c: Command,
  now: number,
  context: ResolveAbilityContext,
): string {
  const { s, p, fine, send, H, told, pass, once } = context;
  if (pass) {
    sendWords(context, 'You save your ability for another night.');
    return 'Medium passed.';
  }
  const target = H[0];
  enforce(
    s.nightStartDead.includes(told[0].id),
    'The Medium must choose a player who was dead at the start of the night.',
    c,
  );
  once();
  const landed = mediumLands(g, target);
  // Whoever the choice reached was told when it was sent. Another player here
  // is the Storyteller's correction, and is reached instead.
  const early = reachedTonight(g, p) && s.channel!.b === target.id;
  if (!early && reachedTonight(g, p)) {
    delete s.channel;
    delete s.medium;
  }
  if (early || (fine && landed)) {
    if (!early) reach(g, p, target, now);
    const can = s.medium?.target === target.id;
    send(
      `You have reached ${target.name}. You can talk privately until dawn.`,
      [
        playersPart([target], 'You have reached'),
        words('You can talk privately until dawn.'),
      ],
      [target.name, [playersPart([target])]],
    );
    return `Medium reaches ${target.name}${can ? ', who may use their night ability tonight' : ', whose ability can’t be used tonight'}.`;
  }
  sendPick(context, 'You reach out to', '…');
  return `Medium chose ${target.name}: ${!fine ? 'impaired, so' : landed ? '' : s.nightStartDead.includes(target.id) ? 'not a Villager, so' : 'the Nightmare sent the visit to a living player, so'} no channel or ability. The use is spent.`;
}
// The Gravedigger, Priest and Necromancer each choose a dead player.
function resolveDeadVisit(c: Command, context: ResolveAbilityContext): string {
  const { r, s, p, fine, H, told, pass, once } = context;
  if (pass) {
    sendWords(context, 'You did not use your ability tonight.');
    return `${role(r)?.name} passed.`;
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
  let summary: string;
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
  sendPick(context, 'You chose');
  return summary;
}
function resolveMiasma(g: Game, context: ResolveAbilityContext): string {
  const { s, p, fine, send, H, told } = context;
  if (fine) s.infected = { target: H[0].id, by: p.id, night: g.night };
  send(`You infect ${told[0].name}.`, [playersPart([told[0]], 'You infect')]);
  return `Miasma infects ${H[0].name}.${fine ? '' : ' Impaired: no plague.'}`;
}
// At most 3 marks; tonight's mark takes effect at dawn.
function resolveGrimReaper(g: Game, context: ResolveAbilityContext): string {
  const { s, fine, send, H, told } = context;
  requireThat(heldMarks(g) < 3, 'The Grim Reaper already holds 3 marks.');
  if (fine) (s.pendingMarks ??= []).push(H[0].id);
  send(`You mark ${told[0].name}.`, [playersPart([told[0]], 'You mark')]);
  return `Grim Reaper marks ${H[0].name} from dawn.${fine ? '' : ' Impaired: no mark.'}`;
}
// One kill a night from Night 2; a second kill once per game, spent on
// submission even when feared.
function resolveSupernova(g: Game, context: ResolveAbilityContext): string {
  const { p, fine, send, H, told } = context;
  requireThat(
    H.length < 2 || !p.used,
    'The Supernova’s second kill is already spent.',
  );
  if (H.length > 1) p.used = true;
  H.forEach((q) => enqueueDeath(g, q.id, 'Supernova', { impaired: !fine }));
  send(`You choose ${told.map((q) => q.name).join(', ')}.`, [
    playersPart(told, 'You choose'),
  ]);
  return `Supernova chooses ${H.map((q) => q.name).join(', ')}${H.length > 1 ? ' (the once-per-game second kill)' : ''}. Deaths resolve after the Insomniac.`;
}
function resolveWerewolf(g: Game, context: ResolveAbilityContext): string {
  const { fine, send, H, told, count } = context;
  if (!count) {
    const step = g.night % 3;
    context.came?.({ answer: `Prepares (${step}/2)` });
    send(`You prepare for the full moon (${step}/2).`, [
      answerPart(`${step}/2`, 'You prepare for the full moon'),
    ]);
    return `Werewolf prepares (${step}/2).`;
  }
  H.forEach((q) => enqueueDeath(g, q.id, 'Werewolf', { impaired: !fine }));
  send(`You choose ${told.map((q) => q.name).join(', ')}.`, [
    playersPart(told, 'You choose'),
  ]);
  return `Werewolf chooses ${H.map((q) => q.name).join(', ')}. Deaths resolve after the Insomniac.`;
}
// One guess per night, actual role only; misses count only when the ability
// works and the third one kills the Dreameater.
function resolveDreameater(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, fine, send, isST } = context;
  const pl = clean(c.g1player);
  const ro = clean(c.g1role);
  requireThat(
    (!pl && !ro) ||
      (Boolean(pl && ro) &&
        g.players.some((q) => q.id === pl) &&
        Boolean(role(ro))),
    'Each guess needs a player and a character.',
  );
  context.came?.(
    pl && ro ? { to: [pl], answer: roleName(ro) } : { answer: 'No guess' },
  );
  if (!pl || !ro) {
    send('You make no guess tonight.', [words('You make no guess tonight.')]);
    return 'Dreameater made no guess.';
  }
  const right = person(g, pl).role === ro;
  // The guess is a visit, impaired or not, like every visiting role's:
  // the Insomniac and the Stargazer see it.
  visit(g, p.id, pl, 'dreameater');
  let summary: string;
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
  send('Your guess is recorded.', [words('Your guess is recorded.')]);
  return summary;
}
// The executed Nightmare's own slot.
function resolveNightmare(
  g: Game,
  c: Command,
  now: number,
  context: ResolveAbilityContext,
): string {
  const { s, send, H, pass } = context;
  const n = s.nightmare!;
  if (n.bound) {
    if (pass) {
      sendWords(context, 'You keep your redirect for a later night.');
      return 'Nightmare keeps the redirect.';
    }
    n.used = true;
    s.nightmareRedirectTarget = H[0].id;
    s.nightmareRedirectNight = g.night;
    // Which of a Werewolf's visits moves (1-based).
    const slot = Number(clean(c.pick)) || 1;
    if (slot > 1) s.nightmareRedirectSlot = slot;
    else delete s.nightmareRedirectSlot;
    const which = slot > 1 ? ['', '', 'second ', 'third '][slot] : '';
    send(
      `Tonight ${nameOf(g, n.bound)}’s ${which}visit goes to ${H[0].name}.`,
      [
        playersPart(seated(g, n.bound), `Tonight’s ${which}visit by`),
        playersPart([H[0]], 'Goes to'),
      ],
      [H[0].name, [playersPart([H[0]])]],
    );
    return `Nightmare sends ${nameOf(g, n.bound)}’s visit to ${H[0].name} tonight.`;
  }
  const target = H[0];
  // The Nightmare acts from Night 2, when the Stargazer only learns.
  const picks = actsAs(target);
  if (!TARGETING.includes(picks) || picks === 'stargazer') {
    context.came?.({ answer: 'Doesn’t pick players' });
    send(
      `${target.name} has no night ability that picks players. Pick again next night.`,
      [
        playersPart([target]),
        words(
          'They have no night ability that picks players. Pick again next night.',
        ),
      ],
      ['No', [answerPart('No')]],
    );
    return `Nightmare visits ${target.name}, who doesn’t pick players at night.`;
  }
  n.bound = target.id;
  n.night = g.night;
  context.came?.({ answer: `Haunts the ${roleName(actsAs(target))}` });
  send(
    `${target.name} is the ${roleName(actsAs(target))}. Once, on a later night, you may send their visit to a player you choose.`,
    [
      playersPart([target]),
      roleAnswer(picks, 'They are the'),
      words(
        'Once, on a later night, you may send their visit to a player you choose.',
      ),
    ],
    [roleName(picks), [roleAnswer(picks)]],
  );
  for (const q of g.players.filter(
    (x) => x.alive && !x.departed && team(x.role) === 'demon',
  ))
    tell(
      g,
      q.id,
      `The Nightmare haunts ${target.name}, the ${roleName(picks)}.`,
      messageCard('The Nightmare haunts', [
        playersPart([target]),
        roleAnswer(picks, 'They are the'),
      ]),
      now,
    );
  return `Nightmare haunts ${target.name} (${roleName(actsAs(target))}).`;
}
// Resolves one Divine Celestials night ability: each role, or group of roles
// that share a rule, has its own function above. Returns the Storyteller
// summary; information for the player goes through context.send.
export function resolveAbility(
  g: Game,
  t: Task,
  c: Command,
  now: number,
  context: ResolveAbilityContext,
): string {
  const { p, send } = context;
  switch (context.r) {
    case 'fractured':
      context.came?.({ answer: roleName(clean(c.role)) });
      return resolveFractured(g, p, c, now, send);
    case 'stargazer':
      return resolveStargazer(g, t, c, context);
    case 'astrologist':
      return resolveAstrologist(g, c, context);
    case 'sunspot':
      return resolveSunspot(g, c, context);
    case 'blackhole':
      return resolveBlackHole(g, context);
    case 'illomen':
      return resolveIllOmen(g, c, context);
    case 'guardianangel':
      return resolveGuardianAngel(g, c, context);
    case 'eclipse':
      return resolveEclipse(g, context);
    case 'quasar':
    case 'oracle':
    case 'halo':
    case 'comet':
      return resolveReading(g, t, c, context);
    case 'prophet':
      return resolveProphet(g, t, c, context);
    case 'asterism':
      return resolveAsterism(g, c, context);
    case 'nova':
      return resolveNova(g, c, context);
    case 'astronaut':
    case 'insomniac':
      return resolveNightReport(g, t, c, context);
    case 'medium':
      return resolveMedium(g, c, now, context);
    case 'gravedigger':
    case 'priest':
    case 'necromancer':
      return resolveDeadVisit(c, context);
    case 'miasma':
      return resolveMiasma(g, context);
    case 'grimreaper':
      return resolveGrimReaper(g, context);
    case 'supernova':
      return resolveSupernova(g, context);
    case 'werewolf':
      return resolveWerewolf(g, context);
    case 'dreameater':
      return resolveDreameater(g, c, context);
    case 'nightmare':
      return resolveNightmare(g, c, now, context);
    default: {
      const summary = clean(c.info, 2000) || 'Recorded.';
      if (clean(c.info, 2000)) send(summary);
      return summary;
    }
  }
}
