import { rulesFor } from './script.ts';
import { UserError } from '../../http/response.ts';
import {
  curseDef,
  role,
  scriptRoles,
  minPlayers,
  maxPlayers,
  sizeText,
  type Game,
  type Actor,
  type Command,
  type Player,
} from '../types.ts';

import { applyStartState } from '../rules/start.ts';
import {
  characterParts,
  checkHofRetired,
  hofAnnounceCharges,
  hofApplyCurses,
  hofCharacterText,
  hofCheckPicks,
  missingSetupPicks,
  missingPicksText,
} from '../rules/setup.ts';
import { CHARGED } from '../rules/identity.ts';
import { tellTarget } from '../rules/target.ts';
import { messageCard } from '../message-card.ts';
import { riteSetupCheck } from '../../rite/engine.ts';
import { unseatedText } from '../seat-order.ts';
import {
  requireThat,
  person,
  clean,
  log,
  tell,
  alignment,
  enforce,
} from './shared.ts';
import { death, setupIssues, beginNight } from './lifecycle.ts';
/** What a player reads of their own character. */
const characterText = (g: Game, p: Player) =>
  hofCharacterText(g, p) ??
  `Your character is ${role(p.shown)?.name}. Your alignment is ${alignment(p)}.`;
/** The curse a correction gives this seat, whose character is to be `next`. */
function correctCurse(p: Player, c: Command, next: string) {
  const curse = clean(c.curse);
  requireThat(!curse || curseDef(curse), 'Choose a curse.');
  requireThat(
    !curse || curse === p.curse || role(next)?.team === 'townsfolk',
    'Only a Villager can carry a curse.',
  );
  if (curse) p.curse = curse as Player['curse'];
  else delete p.curse;
  if (curse !== 'fractured') {
    delete p.fractured;
    delete p.fracturedTonight;
    return;
  }
  const second = clean(c.fractured);
  requireThat(
    second !== next && role(second)?.team === 'townsfolk',
    'Choose the Fractured player’s second Villager role.',
  );
  if (second !== p.fractured) delete p.fracturedTonight;
  p.fractured = second;
}
/**
 * Tells a corrected player what is new for them, and says so. A corrected
 * life, state, curse or note tells them nothing, and neither does a character
 * they are not to know of (the Drunk's own).
 */
function tellCorrection(
  g: Game,
  p: Player,
  known: string,
  target: string | undefined,
  now: number,
) {
  if (g.phase === 'lobby') return '';
  let retold = '';
  const told = characterText(g, p);
  if (told !== known) {
    tell(g, p.id, told, messageCard('Your role', characterParts(p)), now);
    retold += ' Send their current character privately.';
  }
  if (p.role === 'executioner' && p.charge && p.charge !== target) {
    tellTarget(g, p, now, target ? 'Your new target' : 'Your target');
    retold += ' Tell them their new target privately.';
  }
  return retold;
}
export function statusCommand(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string | undefined {
  switch (c.action) {
    case 'setPlayerStatus': {
      requireThat(g.phase === 'night', 'Change these states during the night.');
      if (c.night !== undefined)
        requireThat(
          c.night === g.night,
          'The night changed. Review this player state again.',
        );
      const p = person(g, c.player);
      const status = clean(c.status);
      requireThat(
        typeof c.active === 'boolean',
        'Choose whether the state is active.',
      );
      const active = c.active;
      switch (status) {
        case 'feared':
          // Divine Celestials keeps its fear in the poisoned flag.
          if (rulesFor(g).poisonedFear) {
            p.poisoned = active;
            if (!active) delete p.poisonUntil;
          } else {
            p.feared = active;
            p.poisoned = false;
          }
          break;
        case 'drunk':
          requireThat(
            p.role !== 'drunk',
            'Change the Drunk’s character to remove their drunkenness.',
          );
          p.drunk = active;
          break;
        case 'protected':
          p.protected = active;
          break;
        case 'marked':
          requireThat(
            rulesFor(g).deathMarks,
            'Death marks belong to Divine Celestials.',
          );
          p.marked = active;
          break;
        case 'haunted': {
          const nightmare = g.hms?.nightmare;
          requireThat(
            rulesFor(g).deathMarks && nightmare,
            'There is no active Nightmare to bind.',
          );
          if (active) {
            nightmare.bound = p.id;
            nightmare.used = false;
            delete g.hms!.nightmareRedirectTarget;
          } else if (nightmare.bound === p.id) {
            nightmare.bound = '';
            nightmare.used = false;
            delete g.hms!.nightmareRedirectTarget;
          }
          break;
        }
        case 'redirected': {
          const nightmare = g.hms?.nightmare;
          requireThat(
            rulesFor(g).deathMarks && nightmare?.bound === p.id,
            'This player is not haunted.',
          );
          if (active) {
            const target = person(g, c.target);
            requireThat(
              target.id !== p.id,
              'Choose another player as the redirect target.',
            );
            g.hms!.nightmareRedirectTarget = target.id;
            g.hms!.nightmareRedirectNight = g.night;
            nightmare.used = true;
          } else {
            delete g.hms!.nightmareRedirectTarget;
            nightmare.used = false;
          }
          break;
        }
        default:
          throw new UserError('Choose a valid player state.');
      }
      log(g, `${p.name} is ${active ? 'now' : 'no longer'} ${status}.`, now);
      return `${p.name} is ${active ? 'now' : 'no longer'} ${status}.`;
    }

    case 'edit': {
      const p = person(g, c.player);
      const name = clean(c.name, 32);
      requireThat(name, 'Enter a seat name.');
      requireThat(
        c.seat === undefined || Number(c.seat) === p.seat,
        'Players choose their own seats.',
      );
      const next = clean(c.role);
      requireThat(role(next), 'Choose a character.');
      const shown = clean(c.shown);
      if (c.curse !== undefined) correctCurse(p, c, next);
      // The curse first, so what follows says whether the character changed.
      const known = characterText(g, p);
      const target = p.charge;
      // The lobby can stage a Drunk with a shown Villager. Start checks
      // every actual seat against the active script before dealing.
      if (next !== p.role && !(g.phase === 'lobby' && next === 'drunk'))
        checkHofRetired(g, [next]);
      if (shown !== p.shown) checkHofRetired(g, [shown]);
      p.name = name;
      p.role = next;
      p.shown =
        p.role === 'lostsoul'
          ? shown || 'lostsoul'
          : shown && role(shown)?.team === 'townsfolk'
            ? shown
            : p.role;
      if (p.role === 'lostsoul') p.acts = clean(c.acts);
      else delete p.acts;
      rulesFor(g).editSeat(g, p, c);
      p.marked = !!c.marked;
      const lives = Number(c.extraLife ?? 0);
      requireThat(
        Number.isInteger(lives) && lives >= 0 && lives <= 3,
        'Extra lives must be 0–3.',
      );
      p.extraLife = lives;
      requireThat(
        p.role !== 'drunk' || role(p.shown)?.team === 'townsfolk',
        'The Drunk must be shown a Villager.',
      );

      if (c.protected !== undefined) p.protected = !!c.protected;
      p.ghost = c.ghost !== false;
      p.used = !!c.used;
      p.notes = clean(c.notes, 1000);
      if (c.alive === false && p.alive)
        death(g, p, now, 'Storyteller correction');
      if (c.alive === true) {
        p.alive = true;
        p.nightDeath = 0;
      }
      if (g.phase !== 'night') p.publicAlive = p.alive;
      const retold = tellCorrection(g, p, known, target, now);
      log(
        g,
        `Updated seat ${p.seat}: ${p.name}, actual character ${role(p.role)?.name}.`,
        now,
      );
      return `Update ${p.name} at seat ${p.seat}. Actual: ${role(p.role)?.name}; shown: ${role(p.shown)?.name}.${retold}`;
    }

    case 'setRanked': {
      requireThat(actor.host, 'Only the Storyteller can choose ranked mode.');
      requireThat(
        g.phase === 'lobby',
        'Choose ranked mode before the game starts.',
      );
      requireThat(typeof c.ranked === 'boolean', 'Choose casual or ranked.');
      requireThat(!g.sandbox || !c.ranked, 'Sandbox games cannot be ranked.');
      g.ranked = c.ranked;
      return g.ranked ? 'Set this game to ranked.' : 'Set this game to casual.';
    }

    case 'start': {
      riteSetupCheck(g);
      requireThat(
        g.players.every((p) => p.seat > 0),
        unseatedText(g.players),
      );
      requireThat(g.phase === 'lobby', 'The game has already started.');
      requireThat(
        g.players.length >= minPlayers(g.script) &&
          g.players.length <= maxPlayers(g.script),
        sizeText(g),
      );
      requireThat(
        g.players.every((p) => role(p.role)),
        'Assign all characters first.',
      );
      requireThat(
        g.players.every((p) =>
          scriptRoles(g.script).some((r) => r.id === p.role),
        ),
        'Assign characters from this script.',
      );
      // A pick the setup picks form greys out is refused with the
      // same reason, before anything is applied.
      hofCheckPicks(g, c);
      const goodRoles = scriptRoles(g.script).filter((r) =>
        ['townsfolk', 'outsider'].includes(r.team),
      );
      const suppliedBluffs = [c.bluff1, c.bluff2, c.bluff3]
        .map((value) => clean(value))
        .filter(Boolean);
      const masks = suppliedBluffs.length ? suppliedBluffs : g.bluffs;
      checkHofRetired(g, [...masks, ...g.players.map((p) => p.shown)]);
      g.bluffs = masks;
      if (c.redHerring) g.redHerring = clean(c.redHerring);
      for (const p of g.players) {
        const shown = clean(c['shown_' + p.id]);
        const acts = clean(c['acts_' + p.id]);
        if (shown) {
          requireThat(
            goodRoles.some((r) => r.id === shown),
            'Choose a valid shown character.',
          );
          p.shown = shown;
        }
        if (acts) {
          requireThat(
            goodRoles.some((r) => r.id === acts && r.team === 'townsfolk'),
            'Choose a valid hidden Villager.',
          );
          p.acts = acts;
        }
      }
      requireThat(
        !g.players.some(
          (p) => p.role === 'drunk' && role(p.shown)?.team !== 'townsfolk',
        ),
        'Choose the Drunk’s shown Villager.',
      );
      for (const p of g.players)
        if (CHARGED.includes(p.role) && c['charge_' + p.id])
          p.charge = clean(c['charge_' + p.id]);
      hofApplyCurses(g, c);
      enforce(setupIssues(g).length === 0, setupIssues(g).join(' '), c);
      // The override never skips a required pick.
      const missing = missingSetupPicks(g);
      requireThat(!missing.length, missingPicksText(missing));
      applyStartState(g, c);
      g.gameStartedAt = now;
      delete g.gameEndedAt;
      g.mvpVotes = {};
      g.notebooks = {};
      g.players
        .sort((a, b) => a.seat - b.seat)
        .forEach((p, i) => {
          p.seat = i + 1;
        });
      g.decisions = [];
      g.players.forEach((p) =>
        tell(
          g,
          p.id,
          hofCharacterText(g, p) ??
            `Your character is ${role(p.shown || p.role)?.name}. Your alignment is ${alignment(p)}.\n${role(p.shown || p.role)?.description}`,
          messageCard('Your role', characterParts(p)),
          now,
        ),
      );
      hofAnnounceCharges(g, now);
      beginNight(g, now);
      return 'Deal every player their private character and begin the first night.';
    }
  }
}
