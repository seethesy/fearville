import { HMS_ROLES } from '../types.ts';
import { celestialFields } from '../hms-view/night.ts';
import { celestialDeathFields } from '../hms-view/death.ts';
import { curseNotes } from '../rules/fields.ts';
import type { ScriptRules } from '../engine/script.ts';
import { hofSetupChecks, hofStartState } from '../rules/setup.ts';
import { automaticWinner } from '../rules/winner.ts';
import { declare } from '../rules/vengeful.ts';
import { hmsTasks } from './tasks.ts';
import { choiceSpec } from './choices.ts';
import { resolveAbility } from './abilities.ts';
import {
  prevent,
  celestialShield,
  validateTriggers,
  afterKill,
} from './death.ts';
import { hmsControls } from '../hms-view/controls.ts';

export const celestials: ScriptRules = {
  setupChecks: hofSetupChecks,
  start: hofStartState,
  tasks: hmsTasks,
  choice: choiceSpec,
  resolve: resolveAbility,
  prevent,
  shield: celestialShield,
  validateDeath: validateTriggers,
  afterKill,
  action(g, a, c, now) {
    return c.action === 'hagDeclare' ? declare(g, a, c, now) : null;
  },
  roles: HMS_ROLES,
  deathMarks: true,
  hiddenRoles: true,
  poisonedFear: true,
  adjacentOnly: true,
  nightFields: celestialFields,
  deathFields: celestialDeathFields,
  curseNotes,
  winner: automaticWinner,
  controls: hmsControls,
  editSeat(_g, p, c) {
    p.drunk = !!c.drunk;
    p.poisoned = !!c.poisoned;
  },
};
