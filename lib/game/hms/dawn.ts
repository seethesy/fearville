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
import { role, type Game, type Player } from '../types.ts';
import {
  isHof,
  hofDawn,
  hofWinHints,
  hexable,
  placeCurse,
  hofCharacterText,
} from '../hof.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  message,
  alignment,
} from '../engine.ts';
import { hms, roleName, team, fearedToDawn } from './shared.ts';
// ---------------------------------------------------------------- dawn & day

export function hmsDawn(g: Game, now: number) {
  const s = hms(g);
  requireThat(!s.deathQueue.length, 'Resolve every queued death before dawn.');
  for (const ch of s.dawnChanges) {
    const p = person(g, ch.player);
    // The Gravedigger adopts the ability, keeping their own role,
    // alignment and curse. Its uses stay the source player's.
    if (ch.kind === 'copy') {
      p.copy = { role: ch.role, from: ch.from ?? '' };
      message(g, p.id, copyText(p, ch.role), now);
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
    const evilTeam = converted
      ? `\nThe Evil team: ${
          g.players
            .filter(
              (q) =>
                q.id !== p.id &&
                q.alive &&
                !q.departed &&
                ['minion', 'demon'].includes(team(q.role)),
            )
            .map((q) => `${q.name} (${roleName(q.role)})`)
            .join(', ') || 'nobody else'
        }.`
      : '';
    // A curse that hides the role (Amnesiac, Fractured) keeps hiding it, with
    // the same text as the character message at setup.
    const masked =
      p.curse === 'amnesiac' || p.curse === 'fractured'
        ? hofCharacterText(g, p)
        : null;
    message(
      g,
      p.id,
      `${ch.kind === 'revive' ? 'You have returned to life. ' : ''}${masked ?? `Your character is now ${roleName(ch.role)}. Your alignment is ${alignment(p)}.\n${role(ch.role)?.description}`}${evilTeam}`,
      now,
    );
    log(
      g,
      `${p.name}: ${roleName(old)} → ${roleName(ch.role)} (${ch.kind === 'revive' ? 'revived' : 'Gravedigger'}).`,
      now,
    );
  }
  s.dawnChanges = [];
  // Fear that lasts until this dawn ends now.
  const ending = (s.fearUntilDawn ?? []).filter((e) => e.night <= g.night);
  s.fearUntilDawn = (s.fearUntilDawn ?? []).filter((e) => e.night > g.night);
  if (!s.fearUntilDawn.length) delete s.fearUntilDawn;
  for (const e of ending) {
    const q = g.players.find((x) => x.id === e.player);
    if (q)
      q.poisoned =
        (!!q.poisonUntil && q.poisonUntil > g.night) ||
        fearedToDawn(g, q, g.night + 1);
  }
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
  // A Fractured player's role for tonight ends at dawn (both scripts).
  for (const p of g.players) delete p.fracturedTonight;
  if (isHof(g)) hofDawn(g, now);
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
export function hmsWinHints(g: Game) {
  const alive = g.players.filter((p) => p.alive);
  const travelers = isHof(g) ? hofWinHints(g) : [];
  const horror = alive.some((p) => team(p.role) === 'demon');
  const hints: string[] = [];
  if (!horror) hints.push('No living Horror: good wins.');
  if (alive.length <= 2 && horror)
    hints.push('Two or fewer living players with a living Horror: evil wins.');
  return [...hints, ...travelers];
}
