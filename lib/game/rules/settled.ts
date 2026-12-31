import { rulesFor } from '../engine/script.ts';
import type { Game, Player } from '../types.ts';
import { choiceSpec } from './choices.ts';
import { hexable } from './curses.ts';
import { sinfulDecides } from './identity.ts';
import { chosenTargets } from './night-fields.ts';
import { NO_QUESTION } from '../oracle.ts';
import {
  astrologistOptions,
  carpenterGap,
  hms,
  ST,
  targetCount,
  works,
  type Task,
} from './shared.ts';
// What a night task comes to when nobody has anything left to decide about it:
// the player's own choice, and whatever the engine works out from the game.
// The server's turn at a table it runs and the app's own at a Storyteller's
// table both read it here.

/** What a night step is sent with, beside its task. */
export type NightFields = Record<string, string | boolean>;

/**
 * Abilities whose whole effect is the player's choice or the state of the
 * game. A fear or a curse makes them fail, and their player is told the same.
 */
const EFFECTS = [
  'plague',
  // Horrors of Fearville
  'doctor',
  'basilisk',
  'bodydouble',
  'hofmedium',
  'monster',
  'wraith',
  'ghoul',
  'succubus',
  'hexer',
  // Divine Celestials
  'vayu',
  'sunspot',
  'blackhole',
  'phobos',
  'illomen',
  'eclipse',
  'nova',
  'medium',
  'gravedigger',
  'priest',
  'necromancer',
  'loki',
  'wukong',
  'miasma',
  'grimreaper',
  'solareclipse',
  'supernova',
  'werewolf',
  'dreameater',
  'nightmare',
];
/** Abilities that tell their player something the game knows. */
const ANSWERS = [
  // Horrors of Fearville
  'detective',
  'judge',
  'watchman',
  'tracker',
  'mortician',
  'apothecary',
  'exorcist',
  'carpenter',
  // Divine Celestials
  'stargazer',
  'astrologist',
  'guardianangel',
  'starcrossed',
  'astronaut',
  'insomniac',
  'quasar',
  'oracle',
  'halo',
  'comet',
  'prophet',
];

/** The field a role's pick from a list is sent in: which visit a Nightmare
 * moves, an Oracle's question. Any other names a curse. */
const PICKED: Record<string, string> = {
  nightmare: 'pick',
  oracle: 'question',
};

/** A player's submitted choice, field for field, as the engine reads it. */
export function choiceFields(g: Game, t: Task): NightFields {
  const c = g.nightChoices?.[t.key];
  if (!c) return {};
  const p = g.players.find((q) => q.id === t.player);
  const [target = '', target2 = '', target3 = ''] = chosenTargets(g, t);
  return {
    choiceId: c.id,
    // An ability that picks nobody reads its answer from the choice itself.
    ...(!targetCount(t.role, g, p)
      ? {}
      : c.pass
        ? { pass: true }
        : { target, target2, ...(target3 && { target3 }) }),
    ...(c.flag !== undefined && { hidden: c.flag }),
    ...(c.use && { use: c.use.role }),
    ...(c.pick !== undefined && { [PICKED[t.role] ?? 'curse']: c.pick }),
    ...Object.fromEntries((c.also ?? []).map((id) => ['also_' + id, true])),
    ...Object.fromEntries(
      (c.guesses ?? []).flatMap((x, i) => [
        ...(x.player ? [[`g${i + 1}player`, x.player]] : []),
        [`g${i + 1}role`, x.role],
      ]),
    ),
    ...Object.fromEntries(
      (c.sends ?? []).map((x) => ['send_' + x.visitor, x.to]),
    ),
  };
}

/** The players a choice's visits reach, after a redirect. */
const landed = (g: Game, t: Task, p: Player) =>
  chosenTargets(g, t).flatMap((id) => {
    const q =
      rulesFor(g).redirect?.(g, p, t.role, id) ??
      g.players.find((x) => x.id === id);
    return q ? [q] : [];
  });

/**
 * The fields that finish a night task without a decision of the
 * Storyteller's, or null when something about it is theirs: what a player
 * whose ability fails is told, a clue or a role only they pick, a choice the
 * player did not make, or an answer the rules leave open.
 */
export function settledFields(g: Game, t: Task): NightFields | null {
  if (!t.player) return EFFECTS.includes(t.role) ? {} : null;
  const p = g.players.find((q) => q.id === t.player);
  if (!p || t.player === ST) return null;
  const answers = ANSWERS.includes(t.role);
  if (!answers && !EFFECTS.includes(t.role)) return null;
  const choice = g.nightChoices?.[t.key];
  const count = targetCount(t.role, g, p);
  // An Oracle who submits nothing learns nothing. Wukong is never asked: the
  // Storyteller picks the question.
  if (t.role === 'oracle' && t.from) return null;
  if (t.role === 'oracle' && !choice) return { question: NO_QUESTION };
  // Whoever Vayu says nothing about comes.
  if (!choice && t.role !== 'vayu' && (count || choiceSpec(g, t))) return null;
  const fields = choiceFields(g, t);
  if (choice?.pass) return fields;
  const target = g.players.find((q) => q.id === fields.target);
  // The Lost Wanderer's neighbors may be visited instead, as the Storyteller
  // likes.
  const wanderer = hms(g).wanderer;
  if (
    wanderer &&
    wanderer.player !== p.id &&
    [fields.target, fields.target2].includes(wanderer.target)
  )
    return null;
  const well = works(g, t, p);
  const own = rulesFor(g).settled?.(g, t, p, fields);
  if (own !== undefined) return own ? fields : null;
  switch (t.role) {
    // Picking whom to watch tells them nothing yet.
    case 'stargazer':
      return count || !hms(g).stargazer[p.id] || well ? fields : null;
    case 'starcrossed':
      return well ? fields : null;
    case 'guardianangel':
      return well || !g.players.some((q) => q.id === p.charge) ? fields : null;
    // With several roles left, which one they see tonight is a decision.
    case 'astrologist': {
      const options = astrologistOptions(g, p);
      return well && options.length < 2
        ? { ...fields, reveal1: options[0] ?? 'none' }
        : null;
    }
    // With fewer than two Evil players no number is the true one.
    case 'carpenter':
      return well && carpenterGap(g) !== null ? fields : null;
    // With a Sinful curse in the pair and no Horror, Yes or No is theirs to
    // decide. A table the server runs always says Yes.
    case 'detective':
      return well && (g.director || !sinfulDecides(g, landed(g, t, p)))
        ? fields
        : null;
    // A new Fractured player's second role is the Storyteller's.
    case 'hexer':
    case 'illomen': {
      const lands =
        (target && rulesFor(g).redirect?.(g, p, t.role, target.id)) ?? target;
      return well && fields.curse === 'fractured' && lands && hexable(g, lands)
        ? null
        : fields;
    }
  }
  return !answers || well ? fields : null;
}
