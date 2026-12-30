import { hexable, placeCurse } from '../rules/curses.ts';
import { characterParts, hofCharacterText } from '../rules/setup.ts';
import { messageCard, playersPart, words } from '../message-card.ts';
import { role, type Game, type MessageCard, type Player } from '../types.ts';
import {
  person,
  nameOf,
  log,
  message,
  tell,
  alignment,
} from '../engine/shared.ts';
import { hms, roleName, team } from '../rules/shared.ts';
import { openQuestions } from './oracle.ts';
import { enqueueDeath } from '../rules/night.ts';

export function celestialNight(g: Game) {
  const s = hms(g);
  openQuestions(g);
  // An infection on a player who has since died expires.
  if (
    s.infected &&
    !g.players.some((p) => p.id === s.infected!.target && p.alive)
  )
    delete s.infected;
  // An invoked Prophet and their neighbor face death tonight. Each
  // is a night death attempt, resolved with the night's other deaths.
  if (s.prophecy && s.prophecy.night <= g.night) {
    for (const id of s.prophecy.players)
      if (g.players.some((p) => p.id === id && p.alive))
        enqueueDeath(g, id, 'the prophecy', { night: true, ready: false });
    delete s.prophecy;
  }
}

export function celestialDawn(g: Game, now: number) {
  const s = hms(g);
  for (const ch of s.dawnChanges) {
    const p = person(g, ch.player);
    // The Gravedigger adopts the ability, keeping their own role,
    // alignment and curse. Its uses stay the source player's.
    if (ch.kind === 'copy') {
      p.copy = { role: ch.role, from: ch.from ?? '' };
      tell(g, p.id, copyText(p, ch.role), copyCard(p, ch.role), now);
      log(
        g,
        `${p.name} (${roleName(p.role)}) adopts the ${roleName(ch.role)} ability of ${nameOf(g, ch.from ?? '')}.`,
        now,
      );
      continue;
    }
    const old = p.role;
    // A spent once-per-game ability stays spent. The Gravedigger
    // inherits the dead player's; a Villager returning as themselves keeps
    // theirs (and their curse).
    const used =
      ch.kind === 'become'
        ? !!g.players.find((q) => q.id === ch.from)?.used
        : ch.role === old
          ? !!p.used
          : false;
    p.role = ch.role;
    p.shown = ch.role;
    delete p.acts;
    p.drunk = false;
    p.used = used;
    p.misses = 0;
    if (ch.kind === 'revive') {
      p.alive = true;
      p.ghost = true;
      p.nightDeath = 0;
      p.marked = false;
      p.executed = false;
    }
    // A Gravedigger who takes an Evil role, and a Good
    // player the Necromancer brings back, lose any curse and learn the Evil
    // team.
    const converted =
      ['minion', 'demon'].includes(team(ch.role)) &&
      !['minion', 'demon'].includes(team(old));
    if (converted) delete p.curse;
    const others = converted
      ? g.players.filter(
          (q) =>
            q.id !== p.id &&
            q.alive &&
            !q.departed &&
            ['minion', 'demon'].includes(team(q.role)),
        )
      : [];
    const evilTeam = converted
      ? `\nThe Evil team: ${
          others.map((q) => `${q.name} (${roleName(q.role)})`).join(', ') ||
          'nobody else'
        }.`
      : '';
    // A curse that hides the role (Amnesiac, Fractured) keeps hiding it, with
    // the same text as the character message at setup.
    const masked =
      p.curse === 'amnesiac' || p.curse === 'fractured'
        ? hofCharacterText(g, p)
        : null;
    const returned = ch.kind === 'revive';
    tell(
      g,
      p.id,
      `${ch.kind === 'revive' ? 'You have returned to life. ' : ''}${masked ?? `Your character is now ${roleName(ch.role)}. Your alignment is ${alignment(p)}.\n${role(ch.role)?.description}`}${evilTeam}`,
      messageCard(returned ? 'You have returned to life' : 'Your new role', [
        ...characterParts(p),
        ...(others.length ? [playersPart(others, 'The Evil team', true)] : []),
        ...(converted && !others.length
          ? [words('The Evil team: nobody else.')]
          : []),
      ]),
      now,
    );
    log(
      g,
      `${p.name}: ${roleName(old)} → ${roleName(ch.role)} (${ch.kind === 'revive' ? 'revived' : 'Gravedigger'}).`,
      now,
    );
  }
  s.dawnChanges = [];
  // Grim Reaper marks take effect at dawn; marks on the dead fall away.
  for (const id of s.pendingMarks ?? []) {
    const q = g.players.find((x) => x.id === id);
    if (q?.alive) q.marked = true;
  }
  delete s.pendingMarks;
  // The Comet's reading is public, even if the Comet died tonight.
  for (const read of s.comet ?? []) {
    const text = `The Comet’s light falls on ${nameOf(g, read.player)}: ${read.evil ? 'Evil' : 'not Evil'}.`;
    message(g, 'all', text, now);
    log(g, text, now, true);
  }
  delete s.comet;
  // An Ill Omen's curse takes hold at dawn, if the Villager is
  // still uncursed.
  for (const omen of s.omens ?? []) {
    const q = g.players.find((x) => x.id === omen.player);
    if (q && hexable(g, q)) placeCurse(g, q, omen.curse, omen.second, now);
  }
  delete s.omens;
  if (s.channel) {
    const id = 'channel:' + s.channel.id;
    const lines = g.messages
      .filter((m) => m.to === id)
      .map((m) => `${nameOf(g, m.from)}: ${m.text}`);
    log(
      g,
      `Medium channel (${nameOf(g, s.channel.a)} ↔ ${nameOf(g, s.channel.b)}) closed.${lines.length ? '\n' + lines.join('\n') : ' No messages.'}`,
      now,
    );
    delete s.channel;
  }
}
/** The same as a card, which hides as much. */
function copyCard(p: Player, adopted: string): MessageCard {
  const title = 'You adopt an ability';
  if (p.curse === 'amnesiac')
    return messageCard(title, [words(copyText(p, adopted))]);
  return messageCard(title, [
    { kind: 'role', role: adopted },
    words('You have this ability for the rest of the game.'),
    ...(p.curse === 'fractured'
      ? []
      : [words(`You are still the ${roleName(p.role)}.`)]),
  ]);
}
// The Gravedigger's private message on adopting an ability. An Amnesiac
// never learns a role's name, so neither the adopted ability nor their own is
// named; a Fractured player is never told which of their two roles is theirs.
function copyText(p: Player, adopted: string) {
  if (p.curse === 'amnesiac')
    return 'You adopt another player’s ability for the rest of the game. You keep your own character, alignment and curse.';
  const ability = `You adopt the ${roleName(adopted)} ability for the rest of the game.`;
  const own =
    p.curse === 'fractured' ? '' : ` You are still the ${roleName(p.role)}.`;
  return `${ability}${own}\n${role(adopted)?.description}`;
}
