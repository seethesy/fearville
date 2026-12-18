import { parseTimer, TIMER_MAX, TIMER_MIN } from '../timer-format.ts';
import { assignAvatars } from '../avatars.ts';
import {
  role,
  scriptRoles,
  uuid,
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
  type Team,
  type Game,
  type Actor,
  type Command,
  type Player,
} from '../types.ts';
import { assignRandomRoles, shuffleRoleSet } from '../assignment.ts';
import { presetById, presetsFor } from '../hof/presets.ts';
import {
  CHARGED,
  checkHofRetired,
  hofApplyCurses,
  hofCheckPicks,
  isHof,
} from '../hof.ts';
import { isMoon } from '../hms.ts';
import { renumberSeats } from '../seat-order.ts';
import { requireThat, clean, log, person } from './shared.ts';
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
        // Teams the script does not use (Fools in every script, Divine
        // Celestials Travelers) stay at zero.
        const count = scriptRoles(g.script).some((r) => r.team === team)
          ? Number(c[team])
          : 0;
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

    case 'randomAssign': {
      requireThat(
        g.phase === 'lobby',
        'Random assignment is only available in the lobby.',
      );
      const summary = assignRandomRoles(g, c.roles);
      g.assignmentSeed = uuid();
      log(g, 'Randomly assigned characters and setup reminders.', now);
      return summary;
    }

    // Horrors of Fearville role presets and the role set. A preset
    // or an edited role set names roles and curses only; the Storyteller
    // places each role on a seat (assignRole) or presses Shuffle onto seats.
    case 'choosePreset': {
      requireThat(g.phase === 'lobby', 'Choose a preset in the lobby.');
      requireThat(
        g.script !== 'holyMoonStars',
        'Holy Moon and Stars has no role presets.',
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
      const cleared = clearSeatsOutside(g, g.roleSet.roles);
      log(g, `Chose the ${preset.name} role preset.`, now);
      return (
        `Role set: ${preset.name}. Place each role on a seat, or press Shuffle onto seats.` +
        (cleared
          ? ` Cleared ${cleared} seat${cleared === 1 ? '' : 's'} not in the set.`
          : '')
      );
    }

    case 'setRoleSet': {
      requireThat(g.phase === 'lobby', 'Edit the role set in the lobby.');
      requireThat(
        g.script !== 'holyMoonStars',
        'Holy Moon and Stars has no role set: assign roles in Seats.',
      );
      const roles = Array.isArray(c.roles) ? c.roles : [];
      requireThat(
        roles.length > 0 &&
          roles.length <= g.players.length &&
          roles.every(
            (id) =>
              typeof id === 'string' &&
              scriptRoles(g.script).some((r) => r.id === id),
          ) &&
          new Set(roles).size === roles.length,
        `Choose up to ${g.players.length} different characters from this script.`,
      );
      const curses = Array.isArray(c.curses) ? c.curses : [];
      requireThat(
        curses.every(
          (id) => typeof id === 'string' && CURSES.some((k) => k.id === id),
        ) && new Set(curses).size === curses.length,
        'Choose different curses.',
      );
      const preset = presetById(g.roleSet?.preset ?? '');
      const same = (a: readonly string[], b: readonly string[]) =>
        a.length === b.length && a.every((id) => b.includes(id));
      g.roleSet = {
        ...(preset &&
        same(preset.roles, roles as string[]) &&
        same(preset.curses, curses as string[])
          ? { preset: preset.id }
          : {}),
        roles: roles as string[],
        curses: curses as string[],
      };
      const cleared = clearSeatsOutside(g, g.roleSet.roles);
      log(g, 'Updated the role set.', now);
      return (
        `Saved a role set of ${roles.length} character${roles.length === 1 ? '' : 's'}.` +
        (cleared
          ? ` Cleared ${cleared} seat${cleared === 1 ? '' : 's'} not in the set.`
          : '')
      );
    }

    case 'shuffleRoles': {
      requireThat(g.phase === 'lobby', 'Shuffle roles in the lobby.');
      requireThat(
        g.script !== 'holyMoonStars',
        'Holy Moon and Stars deals with Randomly assign roles.',
      );
      const summary = shuffleRoleSet(g);
      g.assignmentSeed = uuid();
      log(g, 'Shuffled the role set onto seats.', now);
      return summary;
    }

    case 'assignRole': {
      requireThat(g.phase === 'lobby', 'Assign characters in the lobby.');
      const p = person(g, c.player);
      const nextRole = clean(c.role);
      requireThat(
        scriptRoles(g.script).some((r) => r.id === nextRole),
        'Choose a character from this script.',
      );
      const previousRole = p.role;
      if (previousRole === nextRole)
        return `${p.name} already has that character.`;
      const previousOwner = g.players.find(
        (q) => q.id !== p.id && q.role === nextRole,
      );
      const assign = (target: Player, id: string) => {
        target.role = id;
        target.shown = id;
        delete target.acts;
        delete target.charge;
        delete target.curse;
        delete target.fractured;
        target.drunk = false;
        target.feared = false;
      };
      if (previousOwner) assign(previousOwner, previousRole);
      assign(p, nextRole);
      // A seat changed to a role outside the role set swaps that
      // role into the set in place of the seat's old one.
      const set = g.roleSet;
      if (
        set &&
        !previousOwner &&
        !set.roles.includes(nextRole) &&
        set.roles.includes(previousRole)
      ) {
        set.roles = set.roles.map((id) =>
          id === previousRole ? nextRole : id,
        );
        delete set.preset;
      }
      log(g, `Assigned ${role(nextRole)?.name} to ${p.name}.`, now);
      return previousOwner
        ? `Assigned ${role(nextRole)?.name} to ${p.name} and ${previousRole ? 'swapped' : 'cleared'} ${previousOwner.name}'s character.`
        : `Assigned ${role(nextRole)?.name} to ${p.name}.`;
    }

    // The setup picks the start form also carries (Horror masks, curses,
    // the Fractured second role, the Sinful Villager, targets and wards),
    // saved in the lobby without starting. Each named pick is checked as the
    // start command checks it; a pick sent empty is cleared. Picks still
    // missing stay listed in the setup checks.
    case 'saveSetup': {
      requireThat(g.phase === 'lobby', 'Make setup picks in the lobby.');
      if (isHof(g) || isMoon(g)) hofCheckPicks(g, c);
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
      if ('fracturedRole' in c && !clean(c.fracturedRole))
        for (const p of g.players) delete p.fractured;
      log(g, 'Saved the setup picks.', now);
      return 'Setup picks saved.';
    }

    case 'configure': {
      const bluffs = [c.bluff1, c.bluff2, c.bluff3]
        .map((v) => clean(v))
        .filter(Boolean);
      checkHofRetired(g, bluffs);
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
      g.bluffs = bluffs;
      g.redHerring = clean(c.redHerring);
      log(g, 'Updated timers and setup reminders.', now);
      return g.sandbox
        ? 'Save Horror masks and the Sinful Villager. Sandbox timers stay disabled.'
        : 'Save timers, Horror masks, and the Sinful Villager. Active timers keep their current time.';
    }
  }
}

// Seats whose role is not in a newly chosen role set are cleared
// (with their curse and target), so every assigned seat is from the set.
function clearSeatsOutside(g: Game, roles: string[]) {
  let cleared = 0;
  for (const p of g.players)
    if (p.role && !roles.includes(p.role)) {
      p.role = '';
      p.shown = '';
      delete p.acts;
      delete p.charge;
      delete p.curse;
      delete p.fractured;
      p.drunk = false;
      p.feared = false;
      cleared++;
    }
  return cleared;
}
