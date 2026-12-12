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
import {
  setupCounts,
  cursedCount,
  TEAM_ORDER,
  TEAM_NAMES,
  CURSES,
  SCRIPTS,
  playerRange,
  scriptRoles,
  dealShortage,
  isPlusScript,
  role,
  curseDef,
  type Game,
  type Player,
  type Command,
  type Team,
} from '../types.ts';
import { nameOf, message, requireThat, alignment } from '../engine.ts';
import { hms, team } from '../hms.ts';
import { isScriptRole, clean, detectiveInPlay, CHARGED } from './shared.ts';
// ---------------------------------------------------------------- setup

// Horror masks (g.bluffs): three distinct out-of-play good characters, or as many as remain
// at very large tables.
export function bluffIssue(g: Game, good: string[]) {
  if (g.players.length < 7) return '';
  const used = (id: string) =>
    g.players.some(
      (p) =>
        p.role === id || p.shown === id || p.acts === id || p.fractured === id,
    );
  const available = good.filter((id) => !used(id)).length;
  const need = Math.min(3, available);
  const ok =
    g.bluffs.length >= need &&
    g.bluffs.length <= 3 &&
    new Set(g.bluffs).size === g.bluffs.length &&
    g.bluffs.every((id) => good.includes(id) && !used(id));
  if (ok) return '';
  return need === 3
    ? 'Choose three distinct, out-of-play good characters as Horror masks.'
    : `Choose ${need} distinct, out-of-play good character${need === 1 ? '' : 's'} as Horror masks (only ${need} remain).`;
}
// Horrors of Fearville has no Fools team (FEAR-33).
export const HOF_TEAMS = TEAM_ORDER.filter((t) => t !== 'outsider');
export const countText = (
  expected: Record<Team, number>,
  cursed = 0,
  teams = HOF_TEAMS,
) =>
  'Expected ' +
  teams
    .map(
      (t) =>
        `${expected[t]} ${expected[t] === 1 ? TEAM_NAMES[t].replace(/s$/, '') : TEAM_NAMES[t]}${t === 'townsfolk' && cursed ? ` (${cursed} Cursed)` : ''}`,
    )
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1') +
  '.';
export function hofSetupIssues(g: Game) {
  const issues: string[] = [];
  const expected = setupCounts(g);
  if (!expected)
    return [
      `${SCRIPTS[g.script ?? 'horrors']} requires ${playerRange(g.script)} players.`,
    ];
  const shortage = dealShortage(g);
  if (shortage) issues.push(shortage);
  const ids = g.players.map((p) => p.role);
  if (g.players.some((p) => !isScriptRole(g, p.role)))
    issues.push(
      `Assign a ${SCRIPTS[g.script ?? 'horrors']} character to every seat.`,
    );
  // Standard tables use only Standard roles (FEAR-35).
  if (!isPlusScript(g.script))
    for (const p of g.players)
      if (role(p.role)?.plus)
        issues.push(
          `${p.name}’s ${role(p.role)!.name} is a Horrors of Fearville Plus role. Choose a Standard character or switch to Plus.`,
        );
  if (
    TEAM_ORDER.some(
      (t) => ids.filter((id) => team(id) === t).length !== expected[t],
    )
  )
    issues.push(
      countText(
        expected,
        cursedCount(g),
        // Divine Celestials has no Travelers (FEAR-88).
        HOF_TEAMS.filter((t) =>
          scriptRoles(g.script).some((r) => r.team === t),
        ),
      ),
    );
  if (new Set(ids).size !== ids.length)
    issues.push('Characters must be unique at setup.');
  // The Comet needs 8 or more players (FEAR-91).
  for (const p of g.players) {
    const min = role(p.role)?.minPlayers;
    if (min && g.players.length < min)
      issues.push(
        `The ${role(p.role)!.name} needs ${min} or more players. Choose another character for ${p.name}.`,
      );
  }
  for (const p of g.players) {
    if (p.shown && p.shown !== p.role)
      issues.push(`${p.name} should be shown their own character.`);
    // The Storyteller always chooses these; nothing fills them in.
    if (CHARGED.includes(p.role)) {
      const kind = p.role === 'executioner' ? 'target' : 'ward';
      const who = `${p.name} (${role(p.role)!.name})`;
      const charge = g.players.find((q) => q.id === p.charge);
      if (!charge) issues.push(`Choose a ${kind} for ${who}.`);
      else if (p.role === 'guardianangel') {
        if (charge.id === p.id || team(charge.role) !== 'townsfolk')
          issues.push(`${who} needs another Villager as their ward.`);
      } else if (charge.id === p.id || team(charge.role) === 'demon')
        issues.push(
          `${who} needs a ${kind} who is not the Horror or themself.`,
        );
    }
  }
  issues.push(...curseIssues(g));
  const issue = bluffIssue(
    g,
    scriptRoles(g.script)
      .filter((r) => ['townsfolk', 'outsider'].includes(r.team))
      .map((r) => r.id),
  );
  if (issue) issues.push(issue);
  return issues;
}
// Curses (FEAR-33): exactly the Cursed column's number, each on a different
// Villager, plus the Detective's Sinful Villager when a Detective is in play.
// The Storyteller places every one; nothing is placed at random.
export function curseIssues(g: Game) {
  const issues: string[] = [];
  const want = cursedCount(g);
  const cursed = g.players.filter((p) => p.curse);
  for (const p of cursed)
    if (!curseDef(p.curse) || team(p.role) !== 'townsfolk')
      issues.push(`Only Villagers can be cursed: remove ${p.name}’s curse.`);
  if (cursed.length !== want)
    issues.push(
      want
        ? `Place exactly ${want} curse${want === 1 ? '' : 's'} on different Villagers (${cursed.length} placed).`
        : 'This setup has no cursed Villagers: remove the curses.',
    );
  if (new Set(cursed.map((p) => p.curse)).size !== cursed.length)
    issues.push('Each curse can be placed only once.');
  for (const p of cursed.filter((p) => p.curse === 'fractured')) {
    const second = p.fractured ?? '';
    if (
      team(second) !== 'townsfolk' ||
      !isScriptRole(g, second) ||
      g.players.some((q) => q.role === second)
    )
      issues.push(
        `Choose an out-of-play Villager role as ${p.name}’s second role (Fractured).`,
      );
  }
  if (detectiveInPlay(g)) {
    const sinful = g.players.find((p) => p.id === g.redHerring);
    if (!sinful || team(sinful.role) !== 'townsfolk' || sinful.curse)
      issues.push(
        'Choose an uncursed Villager as the Detective’s Sinful Villager.',
      );
  }
  return issues;
}
// The start form names the Villager who carries each curse (curse_<id>) and
// the Fractured player's second role (fracturedRole). The start command then
// refuses to deal roles while curseIssues (part of hofSetupIssues) remain,
// unless the Storyteller uses a rules override, as for every setup issue.
export function hofApplyCurses(g: Game, c: Command) {
  if (CURSES.some((k) => 'curse_' + k.id in c)) {
    for (const p of g.players) {
      delete p.curse;
      delete p.fractured;
    }
    for (const k of CURSES) {
      const id = clean(c['curse_' + k.id]);
      if (!id) continue;
      const p = g.players.find((q) => q.id === id);
      requireThat(p, 'Choose a player for each curse.');
      requireThat(
        !p.curse,
        `${p.name} already carries a curse. Each Villager carries at most one.`,
      );
      p.curse = k.id;
    }
  }
  const fractured = g.players.find((p) => p.curse === 'fractured');
  const second = clean(c.fracturedRole);
  if (fractured && second) fractured.fractured = second;
}
// A Fractured player's two roles, in name order so the order reveals nothing.
export const fracturedRoles = (p: Player) =>
  [p.role, p.fractured ?? '']
    .map((id) => role(id))
    .filter((r) => !!r)
    .sort((a, b) => a.name.localeCompare(b.name));
// The private character message for a player with a shown curse, or null
// for everyone else. An Amnesiac never sees their role's name. Both scripts
// use curses (Divine Celestials since FEAR-88).
export function hofCharacterText(_g: Game, p: Player): string | null {
  const side = `Your alignment is ${alignment(p)}.`;
  if (p.curse === 'amnesiac')
    return `You are Amnesiac: you never learn your role’s name. ${side}\n${curseDef('amnesiac')!.description}`;
  if (p.curse === 'fractured' && p.fractured) {
    const [a, b] = fracturedRoles(p);
    return (
      `You are Fractured. Your two roles are the ${a.name} and the ${b.name}; only one of them is truly yours. Each night, the Storyteller tells you which one you have. ${side}\n` +
      `${a.name}: ${a.description}\n${b.name}: ${b.description}`
    );
  }
  if (p.curse === 'vengeful') {
    const r = role(p.shown || p.role);
    return `Your character is ${r?.name}. ${side}\n${r?.description}\nYou are Vengeful: ${curseDef('vengeful')!.description}`;
  }
  return null;
}
export function hofStartState(g: Game, c: Command) {
  for (const p of g.players) {
    delete p.acts;
    p.drunk = false;
    p.feared = false;
    delete p.fearNight;
    delete p.fracturedTonight;
    if (p.curse !== 'fractured') delete p.fractured;
    if (CHARGED.includes(p.role))
      p.charge = clean(c['charge_' + p.id]) || p.charge;
    else delete p.charge;
  }
  if (!detectiveInPlay(g)) g.redHerring = '';
  g.hms = undefined;
  const s = hms(g);
  s.history = [];
  s.saves = [];
  s.hag = {};
  s.executed = [];
  s.travelerWins = [];
}
export function hofAnnounceCharges(g: Game, now: number) {
  for (const p of g.players) {
    if (p.role === 'executioner' && p.charge)
      message(
        g,
        p.id,
        `Your execution target is ${nameOf(g, p.charge)}. You win if they are executed.`,
        now,
      );
    if (p.role === 'guardian' && p.charge)
      message(
        g,
        p.id,
        `Your ward is ${nameOf(g, p.charge)}. If they are meant to die, you die in their place. You win if they live to the end of the game.`,
        now,
      );
    // FEAR-92: the Guardian Angel learns their ward's role.
    const ward = g.players.find((q) => q.id === p.charge);
    if (p.role === 'guardianangel' && ward)
      message(
        g,
        p.id,
        `Your ward is ${ward.name}, the ${role(ward.role)?.name}. The first time they die while you are alive, they return the next day.`,
        now,
      );
  }
}
