import { rulesFor } from './script.ts';
import { UserError } from '../../http/response.ts';
import { parseTimer, TIMER_MAX, TIMER_MIN } from '../timer-format.ts';
import { assignAvatars } from '../avatars.ts';
import {
  keptApart,
  role,
  scriptRoles,
  teamsIn,
  newPlayer,
  maxPlayers,
  playerRange,
  tableFull,
  tableFullText,
  SCRIPTS,
  type RoleScript,
  TEAM_ORDER,
  TEAM_NAMES,
  standardCounts,
  CURSES,
  curseDef,
  cursesWith,
  curseRepeats,
  repeatsIn,
  ownCurses,
  setupCounts,
  SECOND_ROLES,
  type Team,
  type Game,
  type Actor,
  type Command,
  type Player,
} from '../types.ts';
import { presetById, presetsFor } from '../rules/presets.ts';
import { CHARGED } from '../rules/identity.ts';
import {
  checkHofRetired,
  fracturedHolders,
  hofApplyCurses,
  hofCheckPicks,
} from '../rules/setup.ts';
import { renumberSeats } from '../seat-order.ts';
import { requireThat, clean, log, person } from './shared.ts';
/** The Storyteller's override for roles that are kept apart. It lasts until
 * one of the two is taken out. */
function playedTogether(g: Game, c: Command, roles: string[]) {
  const wanted =
    typeof c.together === 'boolean' ? c.together : g.roleSet?.together;
  return wanted && keptApart(roles).length ? { together: true as const } : {};
}
export function setupCommand(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string | undefined {
  switch (c.action) {
    case 'addDummy': {
      requireThat(g.sandbox, 'Dummy players are only available in Sandbox.');
      requireThat(!tableFull(g), tableFullText(g));
      const name = clean(c.name, 32);
      requireThat(name, 'Enter a dummy player name.');
      assignAvatars(g.players);
      // The new seat follows the last seated player.
      const player = newPlayer(
        name,
        Math.max(0, ...g.players.map((p) => p.seat)) + 1,
      );
      player.dummy = true;
      g.players.push(player);
      assignAvatars(g.players);
      log(g, `${name} was added as a dummy player.`, now, true);
      return `Add ${name} to the Sandbox.`;
    }

    case 'removeDummy': {
      requireThat(g.sandbox, 'Dummy players are only available in Sandbox.');
      const player = person(g, c.player);
      requireThat(player.dummy, 'Only dummy players can be removed here.');
      requireThat(g.phase === 'lobby', 'Remove dummy players from the lobby.');
      g.players = g.players.filter((p) => p.id !== player.id);
      // The others keep their order; players without a seat stay unseated.
      renumberSeats(g.players);
      return `Remove ${player.name} from the Sandbox.`;
    }

    case 'setScript': {
      requireThat(
        g.phase === 'lobby',
        'Change the role script before starting the game.',
      );
      requireThat(
        typeof c.script === 'string' && Object.hasOwn(SCRIPTS, c.script),
        'Choose a valid role script.',
      );
      const next = c.script as RoleScript;
      requireThat(
        g.players.length <= maxPlayers(next),
        `${SCRIPTS[next]} seats at most ${maxPlayers(next)} players, and ${g.players.length} are at the table. Remove players or choose another script.`,
      );
      if (g.script !== c.script) {
        delete g.roleDistribution;
        delete g.cursed;
        delete g.roleSet;
        // The other script's roles and curses come off the seats too.
        clearSeatsOutside(g, [], []);
      }
      g.script = next;
      log(g, 'Updated role script.', now, true);
      return 'Role script updated.';
    }

    case 'setRoleDistribution': {
      requireThat(
        g.phase === 'lobby',
        'Change the distribution before starting the game.',
      );
      requireThat(
        !!standardCounts(g.script, g.players.length),
        `Join ${playerRange(g.script)} players before setting the distribution.`,
      );
      const distribution = {} as Record<Team, number>;
      for (const team of TEAM_ORDER) {
        // Teams the script does not use stay at zero.
        const count = teamsIn(g.script).includes(team) ? Number(c[team]) : 0;
        requireThat(
          Number.isInteger(count) && count >= 0 && count <= g.players.length,
          `Choose a valid ${TEAM_NAMES[team]} count.`,
        );
        const available = scriptRoles(g.script).filter(
          (r) => r.team === team,
        ).length;
        requireThat(
          count <= available,
          `This script has only ${available} ${TEAM_NAMES[team]}.`,
        );
        distribution[team] = count;
      }
      requireThat(
        TEAM_ORDER.reduce((total, team) => total + distribution[team], 0) ===
          g.players.length,
        'Role counts must add up to the number of players.',
      );
      if (c.cursed !== undefined) {
        const cursed = Number(c.cursed);
        requireThat(
          Number.isInteger(cursed) &&
            cursed >= 0 &&
            cursed <= Math.min(distribution.townsfolk, CURSES.length),
          'Choose a valid number of cursed Villagers.',
        );
        g.cursed = cursed;
      }
      g.roleDistribution = distribution;
      log(g, 'Updated the public role distribution.', now, true);
      return 'Role distribution updated for everyone.';
    }

    case 'resetRoleDistribution': {
      requireThat(
        g.phase === 'lobby',
        'Change the distribution before starting the game.',
      );
      delete g.roleDistribution;
      delete g.cursed;
      log(g, 'Restored the standard role distribution.', now, true);
      return 'Standard role distribution restored for everyone.';
    }

    // Role presets (Horrors of Fearville only) and the role set (both
    // scripts). A preset or an edited role set names roles and curses
    // only; the Storyteller places each role on a seat (assignRole) and
    // each curse on a Villager (saveSetup).
    case 'choosePreset': {
      requireThat(g.phase === 'lobby', 'Choose a preset in the lobby.');
      requireThat(
        rulesFor(g).presets,
        'Divine Celestials has no role presets.',
      );
      const preset = presetById(clean(c.preset));
      requireThat(
        preset &&
          presetsFor(g.script, g.players.length).some(
            (p) => p.id === preset.id,
          ),
        `Choose a preset for ${g.players.length} players in ${SCRIPTS[g.script ?? 'horrors']}.`,
      );
      requireThat(
        !g.roleDistribution,
        'Presets use the standard role distribution. Restore it first.',
      );
      g.roleSet = {
        preset: preset.id,
        roles: [...preset.roles],
        curses: [...preset.curses],
      };
      const cleared = clearSeatsOutside(g, g.roleSet.roles, g.roleSet.curses);
      log(g, `Chose the ${preset.name} role preset.`, now);
      return (
        `Role set: ${preset.name}. Place each role on a seat in the Seats step.` +
        (cleared
          ? ` Cleared ${cleared} seat${cleared === 1 ? '' : 's'} not in the set.`
          : '')
      );
    }

    case 'setRoleSet': {
      requireThat(g.phase === 'lobby', 'Edit the role set in the lobby.');
      // Saved at every tap, so it may hold too few characters or too many
      // for now: the setup checks say so until it fits the table.
      const roles = Array.isArray(c.roles) ? c.roles : [];
      requireThat(
        roles.every(
          (id) =>
            typeof id === 'string' &&
            scriptRoles(g.script).some((r) => r.id === id),
        ) && new Set(roles).size === roles.length,
        'Choose different characters from this script.',
      );
      const curses = setCurses(g, c, roles as string[]);
      const preset = presetById(g.roleSet?.preset ?? '');
      const same = (a: readonly string[], b: readonly string[]) =>
        a.length === b.length && a.every((id) => b.includes(id));
      g.roleSet = {
        ...(preset &&
        same(preset.roles, roles as string[]) &&
        same(preset.curses, curses)
          ? { preset: preset.id }
          : {}),
        roles: roles as string[],
        curses,
        ...playedTogether(g, c, roles as string[]),
      };
      const cleared = clearSeatsOutside(g, g.roleSet.roles, g.roleSet.curses);
      if (!roles.length && !curses.length) delete g.roleSet;
      // A run of taps is one line of the log.
      if (g.log.at(-1)?.text !== 'Updated the role set.')
        log(g, 'Updated the role set.', now);
      return (
        `Saved a role set of ${roles.length} character${roles.length === 1 ? '' : 's'}.` +
        (cleared
          ? ` Cleared ${cleared} seat${cleared === 1 ? '' : 's'} not in the set.`
          : '')
      );
    }

    // Roles never go on seats at random, in any script: the Storyteller
    // places each one.
    case 'randomAssign':
    case 'shuffleRoles':
      throw new UserError(
        'Roles are never placed at random. Place each role on a seat in the Seats step.',
      );

    // An empty role takes the seat's role back: the seat stands open again.
    case 'assignRole': {
      requireThat(g.phase === 'lobby', 'Assign characters in the lobby.');
      const p = person(g, c.player);
      const nextRole = clean(c.role);
      requireThat(
        !nextRole || scriptRoles(g.script).some((r) => r.id === nextRole),
        'Choose a character from this script.',
      );
      const previousRole = p.role;
      if (previousRole === nextRole)
        return nextRole
          ? `${p.name} already has that character.`
          : `${p.name} has no character to take back.`;
      const previousOwner = nextRole
        ? g.players.find((q) => q.id !== p.id && q.role === nextRole)
        : undefined;
      const returned = [
        previousOwner ? seatRole(previousOwner, previousRole) : '',
        seatRole(p, nextRole),
      ].join('');
      // A seat changed to a role outside the role set swaps that
      // role into the set in place of the seat's old one.
      const set = g.roleSet;
      if (
        set &&
        nextRole &&
        !previousOwner &&
        !set.roles.includes(nextRole) &&
        set.roles.includes(previousRole)
      ) {
        set.roles = set.roles.map((id) =>
          id === previousRole ? nextRole : id,
        );
        delete set.preset;
      }
      if (!nextRole) {
        log(g, `Took ${role(previousRole)?.name} back from ${p.name}.`, now);
        return `Took ${role(previousRole)?.name} back from ${p.name}.${returned}`;
      }
      log(g, `Assigned ${role(nextRole)?.name} to ${p.name}.`, now);
      return (
        (previousOwner
          ? `Assigned ${role(nextRole)?.name} to ${p.name} and ${previousRole ? 'swapped' : 'cleared'} ${previousOwner.name}'s character.`
          : `Assigned ${role(nextRole)?.name} to ${p.name}.`) + returned
      );
    }

    // The setup picks the start form also carries (Horror masks, curses,
    // the Fractured second role, the Sinful Villager, targets and wards),
    // saved in the lobby without starting. Each named pick is checked as the
    // start command checks it; a pick sent empty is cleared. Picks still
    // missing stay listed in the setup checks.
    case 'saveSetup': {
      requireThat(g.phase === 'lobby', 'Make setup picks in the lobby.');
      hofCheckPicks(g, c);
      const maskKeys = ['bluff1', 'bluff2', 'bluff3'];
      if (maskKeys.some((key) => key in c)) {
        const masks = maskKeys.map((key) => clean(c[key])).filter(Boolean);
        checkHofRetired(g, masks);
        g.bluffs = masks;
      }
      if ('redHerring' in c) g.redHerring = clean(c.redHerring);
      for (const p of g.players)
        if (CHARGED.includes(p.role) && 'charge_' + p.id in c) {
          const id = clean(c['charge_' + p.id]);
          if (id) p.charge = id;
          else delete p.charge;
        }
      hofApplyCurses(g, c);
      for (const [copy, p] of fracturedHolders(g, c).entries())
        if (p && SECOND_ROLES[copy] in c && !clean(c[SECOND_ROLES[copy]]))
          delete p.fractured;
      log(g, 'Saved the setup picks.', now);
      return 'Setup picks saved.';
    }

    case 'configure': {
      // Masks and the Sinful Villager change only when they are sent: the
      // Timers dialog sends the timers alone.
      const setsMasks = ['bluff1', 'bluff2', 'bluff3'].some((k) => k in c);
      const bluffs = [c.bluff1, c.bluff2, c.bluff3]
        .map((v) => clean(v))
        .filter(Boolean);
      if (setsMasks) checkHofRetired(g, bluffs);
      if (!g.sandbox)
        for (const key of Object.keys({ nightChoice: 60, ...g.timers })) {
          const n = parseTimer(
            c[key] ??
              (key === 'nightChoice'
                ? (g.timers.nightChoice ?? 60)
                : undefined),
          );
          requireThat(
            Number.isInteger(n) && n >= TIMER_MIN && n <= TIMER_MAX,
            `Each timer must be ${TIMER_MIN}–${TIMER_MAX} seconds.`,
          );
          g.timers[key] = n;
        }
      if (setsMasks) g.bluffs = bluffs;
      if ('redHerring' in c) g.redHerring = clean(c.redHerring);
      log(g, 'Updated timers and setup reminders.', now);
      return g.sandbox
        ? 'Save Horror masks and the Sinful Villager. Sandbox timers stay disabled.'
        : 'Save timers, Horror masks, and the Sinful Villager. Active timers keep their current time.';
    }
  }
}

// The curses sent for a role set with these roles. One is used twice only where
// the table asks for more than there are; a set saved with such a curse keeps
// it when the Celestial that asked for it leaves, and the setup checks say to
// change it.
function setCurses(g: Game, c: Command, roles: string[]): string[] {
  const curses: unknown[] = Array.isArray(c.curses) ? c.curses : [];
  const known = curses.filter(
    (id): id is string =>
      typeof id === 'string' && CURSES.some((k) => k.id === id),
  );
  const total = cursesWith(ownCurses(g), roles, setupCounts(g)?.townsfolk ?? 0);
  const repeats = Math.max(
    curseRepeats(ownCurses(g), total),
    repeatsIn(g.roleSet?.curses ?? []),
  );
  requireThat(
    known.length === curses.length && repeatsIn(known) <= repeats,
    'Choose different curses.',
  );
  return known;
}

// Puts a role on a seat, or none. The player keeps their curse while the new
// role is a Villager; otherwise the curse is to place again. Returns the
// sentence that says so.
function seatRole(p: Player, id: string) {
  p.role = id;
  p.shown = id;
  delete p.acts;
  delete p.charge;
  p.drunk = false;
  p.feared = false;
  // A second role is an out-of-play Villager, so never the new role.
  if (p.fractured === id) delete p.fractured;
  const curse = curseDef(p.curse);
  if (!curse || role(id)?.team === 'townsfolk') return '';
  delete p.curse;
  delete p.fractured;
  return ` The ${curse.name} curse is to place again: ${id ? `${p.name} is not a Villager` : `${p.name} has no character`}.`;
}

// Seats whose role is not in a newly chosen role set are cleared (with
// their curse and target), and a curse the set no longer names comes off
// its Villager, so every role and curse at the table is from the set.
function clearSeatsOutside(g: Game, roles: string[], curses: string[]) {
  let cleared = 0;
  for (const p of g.players) {
    if (p.curse && !curses.includes(p.curse)) {
      delete p.curse;
      delete p.fractured;
      p.drunk = false;
    }
    if (p.role && !roles.includes(p.role)) {
      seatRole(p, '');
      cleared++;
    }
  }
  return cleared;
}
