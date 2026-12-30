import { hexable, placeCurse } from '../rules/curses.ts';
import { characterParts, hofCharacterText } from '../rules/setup.ts';
import { cometLine, type CometNews } from '../comet.ts';
import { messageCard, playersPart, words } from '../message-card.ts';
import {
  role,
  type Copy,
  type DawnChange,
  type Game,
  type MessageCard,
  type Player,
} from '../types.ts';
import {
  person,
  nameOf,
  log,
  message,
  tell,
  alignment,
} from '../engine/shared.ts';
import { hms, renewClaim, roleName, team } from '../rules/shared.ts';
import { closeBlackHoles } from './black-hole.ts';
import { tellEvilOfCelestial } from './celestial.ts';
import { isisAtDawn, isisNews } from './isis.ts';
import { lokiAtDawn, lokiWaits } from './loki.ts';
import { openQuestions } from './oracle.ts';
import { askAtDawn, lapseTulips } from './red-tulip.ts';
import { forgetEclipsed } from './solar-eclipse.ts';
import { lossesAtDawn } from './star-crossed.ts';
import { vayuAtDawn } from './vayu.ts';
import {
  dropMarks,
  stateOf,
  wukongAtDawn,
  wukongAtNightfall,
} from './wukong.ts';
import { enqueueDeath } from '../rules/night.ts';

export function celestialNight(g: Game, now: number) {
  const s = hms(g);
  openQuestions(g);
  wukongAtNightfall(g);
  tellEvilOfCelestial(g, now);
  lokiWaits(g, now);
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
  // Nothing comes to a player who left before the dawn.
  s.dawnChanges = s.dawnChanges.filter((c) => !person(g, c.player).departed);
  closeBlackHoles(g);
  lapseTulips(g, now);
  forgetEclipsed(g);
  wukongAtDawn(g);
  for (const { kind, player, by } of s.dawnChanges)
    if (kind === 'revive') (s.revived ??= []).push({ player, by });
  const returned = isisAtDawn(g);
  // Whoever has died bears no mark, before anybody returns.
  for (const p of g.players) if (!p.alive) dropMarks(g, p.id);
  for (const ch of s.dawnChanges) {
    const p = person(g, ch.player);
    // A Gravedigger, or a Star-crossed player who lost their lover, takes on
    // the ability and keeps their own role, alignment and curse. Its uses stay
    // the source player's.
    if (ch.kind === 'copy') {
      // Wukong holds it like any other they gained, spent if it is.
      if (p.role === 'wukong')
        stateOf(g, p).held.push({
          role: ch.role,
          night: g.night,
          ...usesOf(g.players.find((q) => q.id === ch.from)),
        });
      else p.copy = copied(g, ch);
      renewClaim(g, p.id, ch.role);
      tell(g, p.id, copyText(p, ch.role), copyCard(p, ch.role), now);
      log(
        g,
        `${p.name} (${roleName(p.role)}) ${
          ch.hollow
            ? `believes they have the ${roleName(ch.role)} ability. It never works`
            : `adopts the ${roleName(ch.role)} ability of ${nameOf(g, ch.from ?? '')}`
        }.`,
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
    if (ch.role !== old) p.misses = 0;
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
    const revived = ch.kind === 'revive';
    tell(
      g,
      p.id,
      `${ch.kind === 'revive' ? 'You have returned to life. ' : ''}${masked ?? `Your character is now ${roleName(ch.role)}. Your alignment is ${alignment(p)}.\n${role(ch.role)?.description}`}${evilTeam}`,
      messageCard(revived ? 'You have returned to life' : 'Your new role', [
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
  isisNews(g, returned, now);
  lossesAtDawn(g, now);
  // The Shinigami's marks take effect at dawn; marks on the dead fall away.
  for (const id of s.pendingMarks ?? []) {
    const q = g.players.find((x) => x.id === id);
    if (q?.alive) q.marked = true;
  }
  delete s.pendingMarks;
  s.freeMarks = s.freeMarks?.filter(
    (id) => g.players.find((p) => p.id === id)?.marked,
  );
  if (!s.freeMarks?.length) delete s.freeMarks;
  const news = cometNews(g, now);
  lokiAtDawn(g, now);
  vayuAtDawn(g, now);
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
  askAtDawn(g, now);
  return news.length ? { comets: news } : undefined;
}
/**
 * What each Comet found out, told to everyone, even if the Comet or the player
 * they visited died tonight. Nobody is told who the Comet is.
 */
function cometNews(g: Game, now: number): CometNews[] {
  const s = hms(g);
  const news = (s.comet ?? []).map((read) => {
    const q = person(g, read.player);
    return {
      player: q.id,
      name: q.name,
      // A table saved before the alignment was kept says only Evil or not.
      alignment:
        read.alignment ??
        (read.evil
          ? 'evil'
          : alignment(q) === 'neutral'
            ? 'neutral'
            : ('good' as const)),
    };
  });
  delete s.comet;
  for (const found of news) {
    message(g, 'all', cometLine(found), now);
    log(g, cometLine(found), now, true);
  }
  return news;
}
/** The ability somebody takes on. One that never works keeps its own count, and
 * is as spent as it would be. */
function copied(g: Game, { role, from = '', hollow }: DawnChange): Copy {
  const source = g.players.find((q) => q.id === from);
  return {
    role,
    from,
    ...(hollow && { hollow, ...(source?.role === role && usesOf(source)) }),
  };
}
/** Whether a player has used up their own ability. */
const usesOf = (p: Player | undefined) => ({
  ...(p?.used && { used: true }),
  ...(p?.uses && { uses: p.uses }),
});
/** The same as a card, which hides as much. */
function copyCard(p: Player, adopted: string): MessageCard {
  const title = 'You gain an ability';
  if (p.curse === 'amnesiac')
    return messageCard(title, [words(copyText(p, adopted))]);
  return messageCard(title, [
    ...(inherits(p) ? [words('Your lover has died.')] : []),
    { kind: 'role', role: adopted },
    words('You have this ability for the rest of the game.'),
  ]);
}
/** Their own Star-crossed ability brings them another's. */
const inherits = (p: Player) => p.role === 'starcrossed';
// The private message on gaining an ability. It never names their own role,
// which a Fractured player isn't told, and an Amnesiac hears no role's name.
function copyText(p: Player, adopted: string) {
  if (p.curse === 'amnesiac')
    return 'You have another player’s ability for the rest of the game.';
  return `${inherits(p) ? 'Your lover has died. ' : ''}You have the ${roleName(adopted)} ability for the rest of the game.\n${role(adopted)?.description}`;
}
