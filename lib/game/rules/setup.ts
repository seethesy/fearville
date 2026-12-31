import { rulesFor } from '../engine/script.ts';
import {
  setupCounts,
  cursedCount,
  TEAM_ORDER,
  TEAM_NAMES,
  CURSE_PICKS,
  curseHolders,
  curseKey,
  curseSetIssue,
  ownCurses,
  SECOND_ROLES,
  FIRST_NIGHTS,
  SCRIPTS,
  sizeText,
  scriptRoles,
  teamsIn,
  dealShortage,
  isPlusScript,
  plusScript,
  fitsTable,
  keptApart,
  role,
  curseDef,
  type CardPart,
  type Game,
  type Player,
  type Command,
  type Team,
  type SetupCheck,
  type SetupStep,
} from '../types.ts';
import { nameOf, tell, requireThat, alignment } from '../engine/shared.ts';
import { messageCard, playersPart, seated, words } from '../message-card.ts';
import { hms, team } from './shared.ts';
import { isScriptRole, clean, detectiveInPlay, nextRole } from './identity.ts';
import { CHARGED, chargeKind, chargeName, needsVillager } from './charges.ts';
import { checkPick } from '../eligibility.ts';
import { tellTarget } from './target.ts';
import {
  curseVerdict,
  sinfulVerdict,
  chargeVerdict,
  fracturedRoleVerdict,
  pickConflict,
} from './picks.ts';
// ---------------------------------------------------------------- setup

// Saved seats may keep their retired character. A correction or setup
// override must never introduce one into play, even as a shown role or mask.
export function checkHofRetired(g: Game, ids: string[]) {
  const retired = rulesFor(g).retiredRoles;
  if (retired)
    requireThat(
      !retired.some((r) => ids.includes(r.id)),
      'Choose an active character. A retired character is for saved games only.',
    );
}

// Horror masks (g.bluffs): three distinct out-of-play good characters, or as many as remain
// at very large tables.
const bluffUsed = (g: Game, id: string) =>
  g.players.some(
    (p) =>
      p.role === id || p.shown === id || p.acts === id || p.fractured === id,
  );
// How many Horror bluffs the table needs: none below 7 players, else three,
// or as many out-of-play good characters as remain.
export function bluffsNeeded(g: Game, good: string[]) {
  if (g.players.length < 7) return 0;
  return Math.min(3, good.filter((id) => !bluffUsed(g, id)).length);
}
export function bluffIssue(g: Game, good: string[]) {
  if (g.players.length < 7) return '';
  const used = (id: string) => bluffUsed(g, id);
  const need = bluffsNeeded(g, good);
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
// Horrors of Fearville has no Fools team.
export const HOF_TEAMS = TEAM_ORDER.filter((t) => t !== 'outsider');
export const countText = (
  expected: Record<Team, number>,
  cursed = 0,
  teams: readonly Team[] = HOF_TEAMS,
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
/**
 * Every unmet setup requirement of either script, each with the setup step
 * where the Storyteller fixes it.
 */
export function hofSetupChecks(g: Game): SetupCheck[] {
  const checks: SetupCheck[] = [];
  const add = (step: SetupStep, text: string) => checks.push({ step, text });
  const expected = setupCounts(g);
  if (!expected)
    return [
      {
        step: 'roles',
        // An oversized Standard table is told to switch to Plus.
        text: sizeText(g),
      },
    ];
  const shortage = dealShortage(g);
  if (shortage) add('roles', shortage);
  const ids = g.players.map((p) => p.role);
  if (g.players.some((p) => !isScriptRole(g, p.role)))
    add(
      'seats',
      `Assign a ${SCRIPTS[g.script ?? 'horrors']} character to every seat.`,
    );
  // Standard tables use only Standard roles.
  if (!isPlusScript(g.script))
    for (const p of g.players)
      if (role(p.role)?.plus)
        add(
          'seats',
          `${p.name}’s ${role(p.role)!.name} is a ${SCRIPTS[plusScript(g.script)]} role. Choose a Standard character or switch to Plus.`,
        );
  const set = g.roleSet?.roles ?? [];
  const gone = set.filter(
    (id) => !scriptRoles(g.script).some((r) => r.id === id),
  );
  if (gone.length)
    add(
      'roles',
      `${SCRIPTS[g.script ?? 'horrors']} has no ${gone.map((id) => role(id)?.name ?? id).join(', ')}. Choose other roles for the role set.`,
    );
  if (!g.roleSet?.together)
    for (const text of keptApart(g.roleSet ? set : ids)) add('roles', text);
  const fits = !gone.length && roleSetFits(g, expected);
  if (
    (g.roleSet && !fits) ||
    TEAM_ORDER.some(
      (t) => ids.filter((id) => team(id) === t).length !== expected[t],
    )
  )
    add(
      // A role set with the right counts only needs placing on seats.
      fits ? 'seats' : 'roles',
      countText(expected, cursedCount(g), teamsIn(g.script)),
    );
  if (new Set(ids).size !== ids.length)
    add('seats', 'Characters must be unique at setup.');
  // Restricted roles need a minimum player count.
  for (const p of g.players) {
    const min = role(p.role)?.minPlayers;
    if (min && g.players.length < min)
      add(
        'seats',
        `The ${role(p.role)!.name} needs ${min} or more players. Choose another character for ${p.name}.`,
      );
  }
  for (const p of g.players) {
    if (p.shown && p.shown !== p.role)
      add('seats', `${p.name} should be shown their own character.`);
    // The Storyteller always chooses these; nothing fills them in.
    if (CHARGED.includes(p.role)) {
      const kind = chargeKind(p.role);
      const who = `${p.name} (${role(p.role)!.name})`;
      const charge = g.players.find((q) => q.id === p.charge);
      if (!charge) add('setup', `Choose a ${kind} for ${who}.`);
      else if (needsVillager(p.role)) {
        if (charge.id === p.id || team(charge.role) !== 'townsfolk')
          add('setup', `${who} needs another Villager as their ${kind}.`);
      } else if (chargeVerdict(p, charge))
        add(
          'setup',
          `${who} needs a ${kind} who is not the Horror${p.role === 'executioner' ? ', the Jester' : ''} or themself.`,
        );
    }
  }
  // The role set names the curses to place, as many as the Cursed count.
  // Without a role set, only curses already on seats count as chosen, so a
  // table with none starts at Roles.
  const chosen =
    g.roleSet?.curses.length ?? g.players.filter((p) => p.curse).length;
  const cursed = cursedCount(g);
  if (chosen !== cursed)
    add(
      'roles',
      cursed
        ? `Choose ${cursed} curse${cursed === 1 ? '' : 's'} for the role set (${chosen} chosen).`
        : 'This setup has no cursed Villagers: take the curses out of the role set.',
    );
  const mixed = curseSetIssue(g.roleSet?.curses ?? [], ownCurses(g), cursed);
  if (mixed) add('roles', `${mixed} Change the curses of the role set.`);
  for (const check of curseChecks(g)) checks.push(check);
  const issue = bluffIssue(
    g,
    scriptRoles(g.script)
      .filter(
        (r) =>
          ['townsfolk', 'outsider'].includes(r.team) &&
          fitsTable(r, g.players.length),
      )
      .map((r) => r.id),
  );
  if (issue) add('setup', issue);
  for (const sheet of rulesFor(g).questionSheets?.(g) ?? [])
    if (!sheet.approved)
      add('setup', `Approve ${nameOf(g, sheet.player)}’s three questions.`);
  return checks;
}
export const hofSetupIssues = (g: Game) => hofSetupChecks(g).map((c) => c.text);
// A role set whose teams have the table's counts.
function roleSetFits(g: Game, expected: Record<Team, number>) {
  const set = g.roleSet?.roles;
  return (
    !!set &&
    TEAM_ORDER.every(
      (t) => set.filter((id) => team(id) === t).length === expected[t],
    )
  );
}
// Curses: exactly the Cursed column's number, each on a different
// Villager, placed in the Seats step; the Fractured player's second role and
// the Detective's Sinful Villager are Setup step picks. The Storyteller
// places and picks every one; nothing is placed at random.
export function curseChecks(g: Game): SetupCheck[] {
  const checks: SetupCheck[] = [];
  const add = (step: SetupStep, text: string) => checks.push({ step, text });
  const want = cursedCount(g);
  const cursed = g.players.filter((p) => p.curse);
  for (const p of cursed)
    if (!curseDef(p.curse) || team(p.role) !== 'townsfolk')
      add('seats', `Only Villagers can be cursed: remove ${p.name}’s curse.`);
  if (cursed.length !== want)
    add(
      'seats',
      want
        ? `Place exactly ${want} curse${want === 1 ? '' : 's'} on different Villagers (${cursed.length} placed).`
        : 'This setup has no cursed Villagers: remove the curses.',
    );
  const mixed = curseSetIssue(
    cursed.map((p) => p.curse!),
    ownCurses(g),
    want,
  );
  if (mixed) add('seats', mixed);
  const fractured = curseHolders(g.players, 'fractured');
  for (const p of fractured) {
    const second = p.fractured ?? '';
    if (
      team(second) !== 'townsfolk' ||
      !scriptRoles(g.script).some(
        (r) => r.id === second && fitsTable(r, g.players.length),
      ) ||
      g.players.some((q) => q.role === second) ||
      fractured.some(
        (q) => q !== p && q.seat < p.seat && q.fractured === second,
      )
    )
      add(
        'setup',
        `Choose an out-of-play Villager role as ${p.name}’s second role (Fractured).`,
      );
    else if (!nextRole(p))
      add(
        'setup',
        `Choose which of ${p.name}’s two roles they have on the first night (Fractured).`,
      );
  }
  if (detectiveInPlay(g)) {
    const sinful = g.players.find((p) => p.id === g.redHerring);
    if (!sinful || team(sinful.role) !== 'townsfolk' || sinful.curse)
      add(
        'setup',
        'Choose an uncursed Villager as the Detective’s Sinful Villager.',
      );
  }
  return checks;
}
// The start form names the Villager who carries each curse (curse_<id>) and
// the Fractured player's second role (fracturedRole) and which of their two
// roles they have on the first night (fracturedNext). A curse used twice has a
// second key of each, ending in _2. The start command then
// refuses to deal roles while curseChecks (part of hofSetupIssues) remain,
// unless the Storyteller uses a rules override, as for every setup issue.
const namesCurses = (c: Command) => CURSE_PICKS.some(({ key }) => key in c);
/** The Fractured players this command's second roles are for: the first and,
 * where the curse is used twice, the second. */
export const fracturedHolders = (g: Game, c: Command) =>
  namesCurses(c)
    ? SECOND_ROLES.map((_, copy) =>
        g.players.find((p) => p.id === clean(c[curseKey('fractured', copy)])),
      )
    : curseHolders(g.players, 'fractured');
export function hofApplyCurses(g: Game, c: Command) {
  if (namesCurses(c)) {
    for (const p of g.players) {
      delete p.curse;
      delete p.fractured;
    }
    for (const { key, curse } of CURSE_PICKS) {
      const id = clean(c[key]);
      if (!id) continue;
      const p = g.players.find((q) => q.id === id);
      requireThat(p, 'Choose a player for each curse.');
      requireThat(
        !p.curse,
        `${p.name} already carries a curse. Each Villager carries at most one.`,
      );
      p.curse = curse.id;
    }
  }
  for (const [copy, fractured] of fracturedHolders(g, c).entries()) {
    if (!fractured) continue;
    const second = clean(c[SECOND_ROLES[copy]]);
    if (second) fractured.fractured = second;
    const first = clean(c[FIRST_NIGHTS[copy]]);
    if (!first) continue;
    requireThat(
      [fractured.role, fractured.fractured].includes(first),
      'Choose one of the Fractured player’s two roles.',
    );
    fractured.fracturedNext = first;
  }
}
// A Fractured player's two roles, in name order so the order reveals nothing.
export const fracturedRoles = (p: Player) =>
  [p.role, p.fractured ?? '']
    .map((id) => role(id))
    .filter((r) => !!r)
    .sort((a, b) => a.name.localeCompare(b.name));
// The private character message for a player with a shown curse, or null
// for everyone else. An Amnesiac never sees their role's name. Both scripts
// use curses.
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
/**
 * The same character as a card, for every player: a role with its side and
 * ability, and a shown curse. It never says more than the text, so an
 * Amnesiac's names no role and a Fractured player's names both.
 */
export function characterParts(p: Player): CardPart[] {
  const side = alignment(p);
  if (p.curse === 'amnesiac') return [{ kind: 'curse', curse: p.curse, side }];
  if (p.curse === 'fractured' && p.fractured)
    return [
      { kind: 'curse', curse: p.curse, side },
      ...fracturedRoles(p).map((r): CardPart => ({ kind: 'role', role: r.id })),
    ];
  return [
    { kind: 'role', role: p.shown || p.role, side },
    ...(p.curse === 'vengeful'
      ? [{ kind: 'curse', curse: p.curse } as CardPart]
      : []),
  ];
}
export function hofStartState(g: Game, c: Command) {
  for (const p of g.players) {
    delete p.acts;
    // Limited uses and a copied ability belong to one game.
    delete p.uses;
    delete p.copy;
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
  s.startPlayers = g.players.filter((p) => !p.departed).length;
  s.history = [];
  s.saves = [];
  s.hag = {};
  s.executed = [];
  s.travelerWins = [];
}
export function hofAnnounceCharges(g: Game, now: number) {
  for (const p of g.players) {
    if (p.role === 'executioner' && p.charge)
      tellTarget(g, p, now, 'Your target');
    if (p.role === 'guardian' && p.charge)
      tell(
        g,
        p.id,
        `Your ward is ${nameOf(g, p.charge)}. Whenever your ward would die, you die in their place. You win if your ward is alive at the end of the game.`,
        messageCard('Your ward', [
          playersPart(seated(g, p.charge)),
          words(
            'Whenever your ward would die, you die in their place. You win if your ward is alive at the end of the game.',
          ),
        ]),
        now,
      );
    // The Guardian Angel and the Star-crossed learn theirs in their own slot of
    // the first night.
  }
}
// ---------------------------------------------------------------- picks

/**
 * The curse and Sinful picks a start command makes, over the saved ones: any
 * curse_<id> key replaces every saved curse, as hofApplyCurses does.
 */
export function startPickValues(g: Game, c: Command) {
  const values: Record<string, string> = {};
  const replace = namesCurses(c);
  for (const { key, copy, curse } of CURSE_PICKS)
    values[key] = replace
      ? clean(c[key])
      : (curseHolders(g.players, curse.id)[copy]?.id ?? '');
  values.redHerring = clean(c.redHerring) || g.redHerring;
  return values;
}

/**
 * Reject a start command's picks that break a rule, with the reason the
 * greyed-out option shows. Soft rules pass with the Storyteller override.
 */
export function hofCheckPicks(g: Game, c: Command) {
  const values = startPickValues(g, c);
  const named = (id: string) => {
    const p = g.players.find((q) => q.id === id);
    requireThat(p, 'Choose a player at this table.');
    return p;
  };
  // Two curses on one player: the later curse is the refused pick, so the
  // reason names the earlier one, as the dialog shows once one is chosen.
  const earlier: Record<string, string> = {};
  for (const { key } of CURSE_PICKS) {
    const id = clean(c[key]);
    if (!id) continue;
    const p = named(id);
    checkPick(curseVerdict(p) ?? pickConflict(key, id, p.name, earlier), c);
    earlier[key] = id;
  }
  const sinful = clean(c.redHerring);
  if (sinful) {
    const p = named(sinful);
    checkPick(
      sinfulVerdict(p) ?? pickConflict('redHerring', sinful, p.name, values),
      c,
    );
  }
  for (const key of SECOND_ROLES) {
    const second = clean(c[key]);
    if (second) checkPick(fracturedRoleVerdict(g, second), c);
  }
  for (const holder of g.players.filter((p) => CHARGED.includes(p.role))) {
    const id = clean(c['charge_' + holder.id]);
    if (id) checkPick(chargeVerdict(holder, named(id)), c);
  }
}

/**
 * Required setup picks still empty after the start command's picks are
 * applied. The override never skips these: dealing needs every one.
 */
export function missingSetupPicks(g: Game) {
  const missing: string[] = [];
  // Curses and charged roles are in both scripts.
  {
    for (const p of g.players) {
      const charge = g.players.find((q) => q.id === p.charge);
      const verdict = charge && chargeVerdict(p, charge);
      // A pick that no override allows is no pick.
      if (CHARGED.includes(p.role) && (!charge || (verdict && !verdict.soft)))
        missing.push(`${p.name}’s ${chargeName(p.role)}`);
      if (p.curse === 'fractured' && !p.fractured)
        missing.push(`${p.name}’s second role (Fractured)`);
      else if (p.curse === 'fractured' && !nextRole(p))
        missing.push(`${p.name}’s role for the first night (Fractured)`);
    }
    if (detectiveInPlay(g) && !g.players.some((p) => p.id === g.redHerring))
      missing.push('the Detective’s Sinful Villager');
    for (const sheet of rulesFor(g).questionSheets?.(g) ?? [])
      if (!sheet.approved)
        missing.push(
          `${nameOf(g, sheet.player)}’s questions for the first night`,
        );
  }
  if (!g.players.some((p) => p.role === 'atheist')) {
    const need = bluffsNeeded(
      g,
      scriptRoles(g.script)
        .filter(
          (r) =>
            ['townsfolk', 'outsider'].includes(r.team) && r.id !== 'atheist',
        )
        .map((r) => r.id),
    );
    const short = need - new Set(g.bluffs.filter(Boolean)).size;
    if (short > 0)
      missing.push(short === 1 ? 'a Horror mask' : `${short} Horror masks`);
  }
  return missing;
}

/** The start command's error while a required pick is empty. */
export const missingPicksText = (missing: string[]) =>
  `Choose every required pick before dealing roles: ${missing.join(', ')}.`;
